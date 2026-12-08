package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"
)

func TestValidateGitHubPath(t *testing.T) {
	valid := []struct {
		in   string
		want string
	}{
		{"repos/torvalds/linux", "repos/torvalds/linux"},
		{"repos/v2fly/v2ray-core/languages", "repos/v2fly/v2ray-core/languages"},
		{"repos/owner.name/repo_1/issues?state=open&sort=comments&direction=desc&per_page=3", "repos/owner.name/repo_1/issues?direction=desc&per_page=3&sort=comments&state=open"},
		{"repos/owner/repo/releases?per_page=10", "repos/owner/repo/releases?per_page=10"},
	}

	for _, tc := range valid {
		got, err := validateGitHubPath(tc.in)
		if err != nil {
			t.Errorf("validateGitHubPath(%q) unexpected error: %v", tc.in, err)
			continue
		}
		if got != tc.want {
			t.Errorf("validateGitHubPath(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}

	invalid := []string{
		"",
		"/user",
		"user",
		"user/repos",
		"users/torvalds",
		"../user",
		"repos/a/b/contents",
		"repos/a/b?foo=bar",
		"repos/a/b/languages?foo=1",
		"repos/a/b/issues?state=hack",
		"repos/a/b/issues?per_page=100",
		"repos/a/b/releases?state=open",
		"https://evil.com/repos/a/b",
		"repos/a/b#frag",
		`repos\a\b`,
	}

	for _, in := range invalid {
		if got, err := validateGitHubPath(in); err == nil {
			t.Errorf("validateGitHubPath(%q) expected error, got %q", in, got)
		}
	}
}

func TestGitHubCache(t *testing.T) {
	cache := newGitHubCache(2, 50*time.Millisecond, 10)

	cache.Set("a", []byte("1"))
	cache.Set("b", []byte("2"))

	// Access "a" so "b" becomes least recently used
	if data, ok := cache.Get("a"); !ok || string(data) != "1" {
		t.Fatalf("expected cache hit for 'a', got (%q, %v)", data, ok)
	}

	// Inserting "c" should evict "b"
	cache.Set("c", []byte("3"))
	if _, ok := cache.Get("b"); ok {
		t.Fatalf("expected 'b' to be evicted by LRU")
	}
	if _, ok := cache.Get("a"); !ok {
		t.Fatalf("expected 'a' to remain in cache")
	}

	// Oversized entry should be skipped
	cache.Set("big", []byte("0123456789abcdef"))
	if _, ok := cache.Get("big"); ok {
		t.Fatalf("expected oversized body to be skipped")
	}

	// Wait for TTL expiration
	time.Sleep(70 * time.Millisecond)
	if _, ok := cache.Get("a"); ok {
		t.Fatalf("expected 'a' to expire after TTL")
	}
}

func TestIPRateLimiter(t *testing.T) {
	limiter := newIPRateLimiter(20, 2) // burst 2, refills quickly

	if !limiter.Allow("1.2.3.4") || !limiter.Allow("1.2.3.4") {
		t.Fatalf("expected initial burst of 2 to be allowed")
	}
	if limiter.Allow("1.2.3.4") {
		t.Fatalf("expected 3rd immediate request to be rate-limited")
	}
	// Different IP should have its own bucket
	if !limiter.Allow("5.6.7.8") {
		t.Fatalf("expected separate IP to be allowed")
	}

	time.Sleep(60 * time.Millisecond) // > 1 token refilled at 20/s
	if !limiter.Allow("1.2.3.4") {
		t.Fatalf("expected token to refill after wait")
	}
}

func TestGitHubProxyHandler(t *testing.T) {
	var upstreamHits int32
	mockGH := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		atomic.AddInt32(&upstreamHits, 1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"name":"demo"}`))
	}))
	defer mockGH.Close()

	origBase := githubAPIBaseURL
	origCache := ghCache
	origLimiter := ghLimiter
	defer func() {
		githubAPIBaseURL = origBase
		ghCache = origCache
		ghLimiter = origLimiter
	}()

	githubAPIBaseURL = mockGH.URL
	ghCache = newGitHubCache(10, time.Minute, 1<<20)
	ghLimiter = newIPRateLimiter(0.5, 2)

	// 1. POST rejected with 405
	req := httptest.NewRequest(http.MethodPost, "/api/github?path=repos/a/b", nil)
	rec := httptest.NewRecorder()
	githubProxyHandler(rec, req)
	if rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405, got %d", rec.Code)
	}

	// 2. Disallowed path rejected with 403
	req = httptest.NewRequest(http.MethodGet, "/api/github?path=user", nil)
	rec = httptest.NewRecorder()
	githubProxyHandler(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d", rec.Code)
	}

	// 3. Valid request hits upstream once, second request hits cache
	for i := 0; i < 2; i++ {
		req = httptest.NewRequest(http.MethodGet, "/api/github?path=repos/a/b", nil)
		req.RemoteAddr = "10.0.0.1:12345"
		rec = httptest.NewRecorder()
		githubProxyHandler(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("call %d: expected 200, got %d", i, rec.Code)
		}
	}
	if hits := atomic.LoadInt32(&upstreamHits); hits != 1 {
		t.Fatalf("expected 1 upstream hit (cached second call), got %d", hits)
	}

	// 4. Exhausting rate limit returns 429
	req = httptest.NewRequest(http.MethodGet, "/api/github?path=repos/a/b", nil)
	req.RemoteAddr = "10.0.0.1:12345"
	rec = httptest.NewRecorder()
	githubProxyHandler(rec, req)
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 when rate limit exhausted, got %d", rec.Code)
	}
}

func TestInitDBMigrations(t *testing.T) {
	tmpDir := t.TempDir()
	dbPath := filepath.Join(tmpDir, "legacy.db")

	legacyDB, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatalf("open legacy db: %v", err)
	}
	_, err = legacyDB.Exec(`CREATE TABLE projects (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, description TEXT, tags TEXT, category TEXT, link TEXT, sender TEXT, status TEXT DEFAULT 'pending');`)
	if err != nil {
		t.Fatalf("create legacy table: %v", err)
	}
	legacyDB.Close()

	origDB := db
	defer func() {
		if db != nil {
			db.Close()
		}
		db = origDB
	}()

	if err := initDB(dbPath); err != nil {
		t.Fatalf("first initDB failed: %v", err)
	}
	db.Close()

	// Running initDB a second time must be idempotent
	if err := initDB(dbPath); err != nil {
		t.Fatalf("second initDB failed: %v", err)
	}

	rows, err := db.Query(`PRAGMA table_info(projects)`)
	if err != nil {
		t.Fatalf("pragma table_info: %v", err)
	}
	defer rows.Close()

	cols := make(map[string]bool)
	for rows.Next() {
		var cid int
		var name, colType string
		var notNull int
		var dflt sql.NullString
		var pk int
		if err := rows.Scan(&cid, &name, &colType, &notNull, &dflt, &pk); err != nil {
			t.Fatalf("scan pragma: %v", err)
		}
		cols[name] = true
	}

	for _, required := range []string{"vector", "desc_en", "tags_en", "slang"} {
		if !cols[required] {
			t.Errorf("expected migrated column %q to exist", required)
		}
	}
}

func TestCosineSimilarity(t *testing.T) {
	if sim := cosineSimilarity([]float32{1, 0}, []float32{1, 0}); sim < 0.9999 {
		t.Errorf("identical vectors: got %v, want ~1.0", sim)
	}
	if sim := cosineSimilarity([]float32{1, 0}, []float32{0, 1}); sim != 0 {
		t.Errorf("orthogonal vectors: got %v, want 0", sim)
	}
	if sim := cosineSimilarity([]float32{0, 0}, []float32{1, 2}); sim != 0 {
		t.Errorf("zero vector: got %v, want 0", sim)
	}
}

func TestCheckTelegramAuth(t *testing.T) {
	botToken := "123456:test-bot-token"
	dataCheck := "auth_date=1700000000\nid=42\nusername=tester"
	secret := sha256.Sum256([]byte(botToken))
	mac := hmac.New(sha256.New, secret[:])
	mac.Write([]byte(dataCheck))
	validHash := hex.EncodeToString(mac.Sum(nil))

	payload := map[string]string{
		"id":        "42",
		"username":  "tester",
		"auth_date": "1700000000",
		"hash":      validHash,
	}
	if !CheckTelegramAuth(payload, botToken) {
		t.Fatalf("expected valid Telegram signature to pass")
	}

	badPayload := map[string]string{
		"id":        "42",
		"username":  "tester",
		"auth_date": "1700000000",
		"hash":      "deadbeef",
	}
	if CheckTelegramAuth(badPayload, botToken) {
		t.Fatalf("expected invalid Telegram signature to fail")
	}
}

func TestOTPFlow(t *testing.T) {
	code := Generate6DigitCode()
	if len(code) != 6 {
		t.Fatalf("expected 6-digit code, got %q", code)
	}

	email := fmt.Sprintf("user-%d@example.com", time.Now().UnixNano())
	SaveOTP(email, code)

	if VerifyOTP(email, "000000") && code != "000000" {
		t.Fatalf("expected wrong OTP to fail")
	}
	if !VerifyOTP(email, code) {
		t.Fatalf("expected valid OTP to succeed")
	}
	if VerifyOTP(email, code) {
		t.Fatalf("expected OTP to be single-use")
	}
}
