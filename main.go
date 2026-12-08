package main

import (
	"bytes"
	"container/list"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/joho/godotenv"
	_ "modernc.org/sqlite"
)

var (
	githubClientID     string
	githubClientSecret string
	tgBotToken         string
	tgChatID           string
)

var db *sql.DB

var (
	githubAPIBaseURL = "https://api.github.com"
	httpClient       = &http.Client{Timeout: 10 * time.Second}
	githubPathRegex  = regexp.MustCompile(`^repos/([A-Za-z0-9][A-Za-z0-9._-]{0,99})/([A-Za-z0-9._-]{1,100})(/(languages|issues|releases))?$`)
)

type cacheEntry struct {
	key    string
	data   []byte
	expiry time.Time
}

type githubCache struct {
	mu           sync.Mutex
	maxEntries   int
	ttl          time.Duration
	maxBodyBytes int
	items        map[string]*list.Element
	order        *list.List
}

func newGitHubCache(maxEntries int, ttl time.Duration, maxBodyBytes int) *githubCache {
	return &githubCache{
		maxEntries:   maxEntries,
		ttl:          ttl,
		maxBodyBytes: maxBodyBytes,
		items:        make(map[string]*list.Element),
		order:        list.New(),
	}
}

func (c *githubCache) Get(key string) ([]byte, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()

	elem, ok := c.items[key]
	if !ok {
		return nil, false
	}
	entry := elem.Value.(*cacheEntry)
	if time.Now().After(entry.expiry) {
		c.order.Remove(elem)
		delete(c.items, key)
		return nil, false
	}
	c.order.MoveToFront(elem)
	return entry.data, true
}

func (c *githubCache) Set(key string, data []byte) {
	if c.maxBodyBytes > 0 && len(data) > c.maxBodyBytes {
		return
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	expiry := time.Now().Add(c.ttl)
	if elem, ok := c.items[key]; ok {
		entry := elem.Value.(*cacheEntry)
		entry.data = data
		entry.expiry = expiry
		c.order.MoveToFront(elem)
		return
	}

	entry := &cacheEntry{
		key:    key,
		data:   data,
		expiry: expiry,
	}
	elem := c.order.PushFront(entry)
	c.items[key] = elem

	for c.order.Len() > c.maxEntries {
		oldest := c.order.Back()
		if oldest == nil {
			break
		}
		c.order.Remove(oldest)
		delete(c.items, oldest.Value.(*cacheEntry).key)
	}
}

type ipBucket struct {
	tokens   float64
	lastSeen time.Time
}

type ipRateLimiter struct {
	mu       sync.Mutex
	rate     float64
	burst    float64
	buckets  map[string]*ipBucket
	calls    int
	idleTTL  time.Duration
}

func newIPRateLimiter(reqPerSec, burst float64) *ipRateLimiter {
	return &ipRateLimiter{
		rate:    reqPerSec,
		burst:   burst,
		buckets: make(map[string]*ipBucket),
		idleTTL: 10 * time.Minute,
	}
}

func (l *ipRateLimiter) Allow(ip string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := time.Now()
	l.calls++
	if l.calls%256 == 0 || len(l.buckets) > 1000 {
		for k, b := range l.buckets {
			if now.Sub(b.lastSeen) > l.idleTTL {
				delete(l.buckets, k)
			}
		}
	}

	b, ok := l.buckets[ip]
	if !ok {
		b = &ipBucket{
			tokens:   l.burst,
			lastSeen: now,
		}
		l.buckets[ip] = b
	} else {
		elapsed := now.Sub(b.lastSeen).Seconds()
		b.tokens += elapsed * l.rate
		if b.tokens > l.burst {
			b.tokens = l.burst
		}
		b.lastSeen = now
	}

	if b.tokens < 1.0 {
		return false
	}
	b.tokens -= 1.0
	return true
}

var (
	ghCache   = newGitHubCache(500, 1*time.Hour, 2<<20)
	ghLimiter = newIPRateLimiter(0.5, 10)
)

type AuthRequest struct {
	Code string `json:"code"`
}

type ProjectSubmit struct {
	Name     string `json:"name"`
	Desc     string `json:"desc"`
	Tags     string `json:"tags"`
	Category string `json:"category"`
	Link     string `json:"link"`
	User     string `json:"user"`
}

type Project struct {
	ID       int    `json:"id"`
	Name     string `json:"name"`
	Desc     string `json:"description"`
	DescEn   string `json:"desc_en"`
	Tags     string `json:"tags"`
	TagsEn   string `json:"tags_en"`
	Category string `json:"category"`
	Link     string `json:"link"`
	Slang    string `json:"-"`
}

func initDB(dbPath string) error {
	dsn := dbPath
	if dbPath != ":memory:" && !strings.Contains(dbPath, "?") {
		dsn = dbPath + "?_pragma=journal_mode(WAL)"
	}

	var err error
	db, err = sql.Open("sqlite", dsn)
	if err != nil {
		return fmt.Errorf("open sqlite: %w", err)
	}

	createTableQuery := `
	CREATE TABLE IF NOT EXISTS projects (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		name TEXT,
		description TEXT,
		desc_en TEXT,
		tags TEXT,
		tags_en TEXT,
		category TEXT,
		link TEXT,
		sender TEXT,
		status TEXT DEFAULT 'pending',
		vector TEXT,
		slang TEXT
	);`

	if _, err = db.Exec(createTableQuery); err != nil {
		return fmt.Errorf("create projects table: %w", err)
	}

	rows, err := db.Query(`PRAGMA table_info(projects)`)
	if err != nil {
		return fmt.Errorf("inspect projects schema: %w", err)
	}
	existingCols := make(map[string]bool)
	for rows.Next() {
		var cid int
		var name, colType string
		var notNull int
		var dfltValue sql.NullString
		var pk int
		if err := rows.Scan(&cid, &name, &colType, &notNull, &dfltValue, &pk); err != nil {
			rows.Close()
			return fmt.Errorf("scan table_info: %w", err)
		}
		existingCols[name] = true
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return fmt.Errorf("iterate table_info: %w", err)
	}
	rows.Close()

	requiredCols := []string{"vector", "desc_en", "tags_en", "slang"}
	for _, col := range requiredCols {
		if !existingCols[col] {
			if _, err := db.Exec(fmt.Sprintf(`ALTER TABLE projects ADD COLUMN %s TEXT;`, col)); err != nil {
				return fmt.Errorf("migrate column %s: %w", col, err)
			}
		}
	}

	return nil
}

func main() {
	if err := godotenv.Load(); err != nil {
		log.Println("⚠️ Файл .env не найден, используются переменные окружения.")
	}

	githubClientID = os.Getenv("GITHUB_CLIENT_ID")
	githubClientSecret = os.Getenv("GITHUB_CLIENT_SECRET")
	tgBotToken = os.Getenv("TG_BOT_TOKEN")
	tgChatID = os.Getenv("TG_CHAT_ID")

	if err := initDB("projects.db"); err != nil {
		log.Fatalf("Ошибка инициализации БД: %v", err)
	}
	defer db.Close()

	syncMissingVectors()

	fs := http.FileServer(http.Dir("./frontend"))
	http.Handle("/", fs)

	http.HandleFunc("/api/auth/github", githubAuthHandler)
	http.HandleFunc("/api/projects/submit", submitProjectHandler)
	http.HandleFunc("/api/search", searchHandler)
	http.HandleFunc("/api/github", githubProxyHandler)

	fmt.Println("🚀 Сервер запущен: http://localhost:8080/index.html")
	if err := http.ListenAndServe(":8080", nil); err != nil {
		log.Fatalf("Ошибка запуска сервера: %v", err)
	}
}

func validateGitHubPath(rawPath string) (string, error) {
	if rawPath == "" || strings.HasPrefix(rawPath, "/") || strings.Contains(rawPath, "..") || strings.Contains(rawPath, "\\") || strings.Contains(rawPath, "#") {
		return "", errors.New("invalid path")
	}

	u, err := url.Parse(rawPath)
	if err != nil {
		return "", errors.New("malformed path")
	}
	if u.Scheme != "" || u.Host != "" || u.Opaque != "" || u.Fragment != "" || u.User != nil {
		return "", errors.New("unexpected URL components")
	}

	matches := githubPathRegex.FindStringSubmatch(u.Path)
	if matches == nil {
		return "", errors.New("path not in allowlist")
	}
	owner, repo, subresource := matches[1], matches[2], matches[4]
	if owner == "." || owner == ".." || repo == "." || repo == ".." {
		return "", errors.New("invalid owner or repo")
	}

	query := u.Query()
	switch subresource {
	case "", "languages":
		if u.RawQuery != "" {
			return "", errors.New("query parameters not allowed")
		}
		return u.Path, nil
	case "issues":
		allowed := url.Values{}
		for k, vals := range query {
			if len(vals) != 1 {
				return "", errors.New("duplicate query parameter")
			}
			v := vals[0]
			switch k {
			case "state":
				if v != "open" && v != "closed" && v != "all" {
					return "", errors.New("invalid state")
				}
			case "sort":
				if v != "created" && v != "updated" && v != "comments" {
					return "", errors.New("invalid sort")
				}
			case "direction":
				if v != "asc" && v != "desc" {
					return "", errors.New("invalid direction")
				}
			case "per_page":
				n, err := strconv.Atoi(v)
				if err != nil || n < 1 || n > 30 {
					return "", errors.New("invalid per_page")
				}
			default:
				return "", errors.New("unsupported query parameter")
			}
			allowed.Set(k, v)
		}
		if encoded := allowed.Encode(); encoded != "" {
			return u.Path + "?" + encoded, nil
		}
		return u.Path, nil
	case "releases":
		allowed := url.Values{}
		for k, vals := range query {
			if len(vals) != 1 || k != "per_page" {
				return "", errors.New("unsupported query parameter")
			}
			n, err := strconv.Atoi(vals[0])
			if err != nil || n < 1 || n > 30 {
				return "", errors.New("invalid per_page")
			}
			allowed.Set(k, vals[0])
		}
		if encoded := allowed.Encode(); encoded != "" {
			return u.Path + "?" + encoded, nil
		}
		return u.Path, nil
	default:
		return "", errors.New("path not in allowlist")
	}
}

func clientIPFromRequest(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil && host != "" {
		return host
	}
	return r.RemoteAddr
}

func githubProxyHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, `{"error": "method not allowed"}`, http.StatusMethodNotAllowed)
		return
	}

	rawPath := r.URL.Query().Get("path")
	if rawPath == "" {
		http.Error(w, `{"error": "empty path"}`, http.StatusBadRequest)
		return
	}

	safePath, err := validateGitHubPath(rawPath)
	if err != nil {
		http.Error(w, `{"error": "path not allowed"}`, http.StatusForbidden)
		return
	}

	if !ghLimiter.Allow(clientIPFromRequest(r)) {
		w.Header().Set("Retry-After", "2")
		http.Error(w, `{"error": "rate limit exceeded"}`, http.StatusTooManyRequests)
		return
	}

	if cached, found := ghCache.Get(safePath); found {
		w.Header().Set("Content-Type", "application/json")
		w.Write(cached)
		return
	}

	reqURL := strings.TrimRight(githubAPIBaseURL, "/") + "/" + safePath
	req, err := http.NewRequest(http.MethodGet, reqURL, nil)
	if err != nil {
		http.Error(w, `{"error": "invalid upstream request"}`, http.StatusBadRequest)
		return
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "SearchGitKiller")

	if token := os.Getenv("GITHUB_TOKEN"); token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}

	resp, err := httpClient.Do(req)
	if err != nil {
		http.Error(w, `{"error": "network error"}`, http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		http.Error(w, `{"error": "upstream read error"}`, http.StatusBadGateway)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(resp.StatusCode)
	w.Write(body)

	if resp.StatusCode == http.StatusOK {
		ghCache.Set(safePath, body)
	}
}

func githubAuthHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	if r.Method != http.MethodPost {
		http.Error(w, `{"error": "Только POST запросы"}`, http.StatusMethodNotAllowed)
		return
	}

	var req AuthRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error": "Кривой запрос"}`, http.StatusBadRequest)
		return
	}

	tokenURL := "https://github.com/login/oauth/access_token"
	body, _ := json.Marshal(map[string]string{
		"client_id":     githubClientID,
		"client_secret": githubClientSecret,
		"code":          req.Code,
	})

	tokenReq, _ := http.NewRequest("POST", tokenURL, bytes.NewBuffer(body))
	tokenReq.Header.Set("Content-Type", "application/json")
	tokenReq.Header.Set("Accept", "application/json")

	tokenResp, err := httpClient.Do(tokenReq)
	if err != nil || tokenResp.StatusCode != 200 {
		if tokenResp != nil {
			tokenResp.Body.Close()
		}
		http.Error(w, `{"error": "Ошибка связи с GitHub"}`, http.StatusInternalServerError)
		return
	}
	defer tokenResp.Body.Close()

	var tokenResult map[string]interface{}
	json.NewDecoder(tokenResp.Body).Decode(&tokenResult)

	accessToken, ok := tokenResult["access_token"].(string)
	if !ok {
		http.Error(w, `{"error": "Код устарел или неверный"}`, http.StatusUnauthorized)
		return
	}

	userReq, _ := http.NewRequest("GET", "https://api.github.com/user", nil)
	userReq.Header.Set("Authorization", "Bearer "+accessToken)
	userReq.Header.Set("Accept", "application/json")

	userResp, err := httpClient.Do(userReq)
	if err != nil {
		http.Error(w, `{"error": "Не смогли получить профиль"}`, http.StatusInternalServerError)
		return
	}
	defer userResp.Body.Close()

	userData, _ := io.ReadAll(userResp.Body)
	w.Write(userData)
}

func submitProjectHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	if r.Method != http.MethodPost {
		http.Error(w, `{"error": "Только POST запросы"}`, http.StatusMethodNotAllowed)
		return
	}

	var proj ProjectSubmit
	if err := json.NewDecoder(r.Body).Decode(&proj); err != nil {
		http.Error(w, `{"error": "Кривой запрос"}`, http.StatusBadRequest)
		return
	}

	msgText := fmt.Sprintf("🔥 <b>Новая заявка на проект! (Предложка)</b>\n\n"+
		"<b>Название:</b> %s\n"+
		"<b>Категория:</b> %s\n"+
		"<b>Теги:</b> %s\n"+
		"<b>Ссылка:</b> %s\n\n"+
		"<b>Описание:</b>\n%s\n\n"+
		"👤 <i>Отправитель: %s</i>",
		proj.Name, proj.Category, proj.Tags, proj.Link, proj.Desc, proj.User)

	tgURL := fmt.Sprintf("https://api.telegram.org/bot%s/sendMessage", tgBotToken)
	params := url.Values{}
	params.Add("chat_id", tgChatID)
	params.Add("text", msgText)
	params.Add("parse_mode", "HTML")

	resp, err := http.PostForm(tgURL, params)
	if err != nil {
		log.Println("❌ Ошибка сети при отправке в TG:", err)
		http.Error(w, `{"error": "Сетевая ошибка при отправке модератору"}`, http.StatusInternalServerError)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		bodyBytes, _ := io.ReadAll(resp.Body)
		log.Printf("❌ Ошибка от Telegram API (Код %d): %s\n", resp.StatusCode, string(bodyBytes))
		http.Error(w, `{"error": "Telegram отклонил заявку"}`, http.StatusInternalServerError)
		return
	}

	w.Write([]byte(`{"success": true}`))
}

func cosineSimilarity(a, b []float32) float64 {
	var dotProduct, normA, normB float64
	for i := 0; i < len(a) && i < len(b); i++ {
		dotProduct += float64(a[i] * b[i])
		normA += float64(a[i] * a[i])
		normB += float64(b[i] * b[i])
	}
	if normA == 0 || normB == 0 {
		return 0
	}
	return dotProduct / (math.Sqrt(normA) * math.Sqrt(normB))
}

func searchHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	query := r.URL.Query().Get("q")

	if query == "" {
		w.Write([]byte(`[]`))
		return
	}

	queryVector, err := getEmbedding(query)
	if err != nil || len(queryVector) == 0 {
		log.Println("❌ Ошибка нейросети:", err)
		http.Error(w, `{"error": "AI offline"}`, http.StatusInternalServerError)
		return
	}

	rows, err := db.Query(`SELECT id, name, description, COALESCE(desc_en, ''), tags, COALESCE(tags_en, ''), category, link, COALESCE(slang, ''), vector FROM projects WHERE status = 'active' AND vector IS NOT NULL`)
	if err != nil {
		log.Println("Ошибка БД:", err)
		http.Error(w, `{"error": "Ошибка БД"}`, http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	type ScoredProject struct {
		Proj  Project
		Score float64
	}
	var results []ScoredProject

	for rows.Next() {
		var p Project
		var vectorJSON string
		if err := rows.Scan(&p.ID, &p.Name, &p.Desc, &p.DescEn, &p.Tags, &p.TagsEn, &p.Category, &p.Link, &p.Slang, &vectorJSON); err != nil {
			continue
		}

		var projVector []float32
		if err := json.Unmarshal([]byte(vectorJSON), &projVector); err != nil || len(projVector) == 0 {
			continue
		}

		score := cosineSimilarity(queryVector, projVector)

		lowerQuery := strings.ToLower(strings.TrimSpace(query))
		if lowerQuery != "" && (strings.Contains(strings.ToLower(p.Name), lowerQuery) || strings.Contains(strings.ToLower(p.Slang), lowerQuery)) {
			score += 0.50
		}

		if score > 0.43 {
			results = append(results, ScoredProject{Proj: p, Score: score})
		}
	}

	sort.Slice(results, func(i, j int) bool {
		return results[i].Score > results[j].Score
	})

	finalProjects := make([]Project, 0, len(results))
	for _, r := range results {
		finalProjects = append(finalProjects, r.Proj)
	}

	if len(finalProjects) == 0 && tgBotToken != "" && tgChatID != "" {
		msgText := fmt.Sprintf("🕵️‍♂️ <b>Слепой ИИ-поиск!</b>\n\nЮзер искал: <code>%s</code>\n\nНейросеть не нашла похожих смыслов.", query)
		tgURL := fmt.Sprintf("https://api.telegram.org/bot%s/sendMessage", tgBotToken)
		params := url.Values{}
		params.Add("chat_id", tgChatID)
		params.Add("text", msgText)
		params.Add("parse_mode", "HTML")
		go http.PostForm(tgURL, params)
	}

	json.NewEncoder(w).Encode(finalProjects)
}

type AIResponse struct {
	Vector []float32 `json:"embedding"`
}

func getEmbedding(text string) ([]float32, error) {
	reqBody, _ := json.Marshal(map[string]string{"text": text})

	resp, err := httpClient.Post("http://127.0.0.1:8001/vectorize", "application/json", bytes.NewBuffer(reqBody))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	var aiResp AIResponse
	if err := json.NewDecoder(resp.Body).Decode(&aiResp); err != nil {
		return nil, err
	}
	return aiResp.Vector, nil
}

func syncMissingVectors() {
	rows, err := db.Query(`SELECT id, name, description, tags, category FROM projects WHERE vector IS NULL OR vector = ''`)
	if err != nil {
		log.Println("⚠️ Ошибка при проверке пустых векторов:", err)
		return
	}

	type syncTask struct {
		id   int
		text string
	}
	var tasks []syncTask

	for rows.Next() {
		var id int
		var name, desc, tags, category string

		if err := rows.Scan(&id, &name, &desc, &tags, &category); err == nil {
			fullText := fmt.Sprintf("%s. %s. Теги: %s. Категория: %s", name, desc, tags, category)
			tasks = append(tasks, syncTask{id: id, text: fullText})
		}
	}
	rows.Close()

	if len(tasks) == 0 {
		return
	}

	var updatedCount int
	for _, task := range tasks {
		vector, err := getEmbedding(task.text)
		if err != nil {
			log.Printf("❌ Ошибка векторизации проекта ID %d: %v\n", task.id, err)
			continue
		}

		vectorJSON, _ := json.Marshal(vector)

		if _, err = db.Exec(`UPDATE projects SET vector = ? WHERE id = ?`, string(vectorJSON), task.id); err != nil {
			log.Printf("❌ Ошибка сохранения вектора для проекта ID %d: %v\n", task.id, err)
			continue
		}
		updatedCount++
	}

	if updatedCount > 0 {
		fmt.Printf("🧠 Синхронизация завершена: векторизовано проектов — %d шт.\n", updatedCount)
	}
}
