package main

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strings"
	"sync" // ДЛЯ РАБОТЫ С ПАМЯТЬЮ
	"time" // ДЛЯ ТАЙМЕРОВ КЭША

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

// === НОВАЯ СТРУКТУРА ДЛЯ КЭША ===
type CacheItem struct {
	Data   []byte
	Expiry time.Time
}

var (
	ghCache      = make(map[string]CacheItem)
	ghCacheMutex sync.RWMutex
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
	Desc     string `json:"description"` // Оставляем как RU
	DescEn   string `json:"desc_en"`     // НОВОЕ: Английское описание
	Tags     string `json:"tags"`        // Оставляем как RU
	TagsEn   string `json:"tags_en"`     // НОВОЕ: Английские теги
	Category string `json:"category"`
	Link     string `json:"link"`
	Slang    string
}

func initDB() {
	var err error
	db, err = sql.Open("sqlite", "projects.db?_pragma=journal_mode(WAL)")
	if err != nil {
		panic(err)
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

	_, err = db.Exec(createTableQuery)
	if err != nil {
		panic("Ошибка создания таблицы: " + err.Error())
	}
	// 2. Мягкая миграция для старой базы
	// Так как у тебя в файле projects.db УЖЕ есть таблица с Амнезией и Запретом,
	// верхний запрос IF NOT EXISTS её просто проигнорирует и не добавит новую колонку.
	// Поэтому мы принудительно прокидываем ALTER TABLE.
	// Ошибку сознательно игнорируем — она будет появляться в фоне, если колонка уже существует.
	// Мягкая миграция для старой базы
	db.Exec(`ALTER TABLE projects ADD COLUMN vector TEXT;`)
	db.Exec(`ALTER TABLE projects ADD COLUMN desc_en TEXT;`) // НОВОЕ
	db.Exec(`ALTER TABLE projects ADD COLUMN tags_en TEXT;`) // НОВОЕ

	fmt.Println("📦 База данных SQLite создана с нуля (RU + EN + AI Векторы)")
}

func main() {
	if err := godotenv.Load(); err != nil {
		fmt.Println("⚠️ Файл .env не найден! Создай его.")
	}

	githubClientID = os.Getenv("GITHUB_CLIENT_ID")
	githubClientSecret = os.Getenv("GITHUB_CLIENT_SECRET")
	tgBotToken = os.Getenv("TG_BOT_TOKEN")
	tgChatID = os.Getenv("TG_CHAT_ID")

	// Подключаем базу и накатываем миграции
	initDB()

	// Запускаем синхронизацию векторов
	syncMissingVectors()

	fs := http.FileServer(http.Dir("./frontend"))
	http.Handle("/", fs)

	http.HandleFunc("/api/auth/github", githubAuthHandler)
	http.HandleFunc("/api/projects/submit", submitProjectHandler)
	http.HandleFunc("/api/search", searchHandler)

	// НОВЫЙ МАРШРУТ: КЭШИРУЮЩИЙ ПРОКСИ ДО ГИТХАБА
	http.HandleFunc("/api/github", githubProxyHandler)

	fmt.Println("🚀 Сервер запущен! Открой в браузере: http://localhost:8080/index.html")
	err := http.ListenAndServe(":8080", nil)
	if err != nil {
		fmt.Println("Ошибка запуска сервера:", err)
	}
}

// === ТОТ САМЫЙ ЩИТ ОТ 1000 ЮЗЕРОВ ===
func githubProxyHandler(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Query().Get("path")
	if path == "" {
		http.Error(w, `{"error": "empty path"}`, http.StatusBadRequest)
		return
	}

	// 1. Проверяем кэш в оперативной памяти (Если кто-то уже искал это за последний час)
	ghCacheMutex.RLock()
	item, found := ghCache[path]
	ghCacheMutex.RUnlock()

	if found && time.Now().Before(item.Expiry) {
		w.Header().Set("Content-Type", "application/json")
		w.Write(item.Data)
		return // Отдаем из памяти за 1 миллисекунду, Гитхаб даже не узнает
	}

	// 2. Если в кэше нет - делаем ОДИН запрос к Гитхабу
	reqURL := "https://api.github.com/" + path
	req, _ := http.NewRequest("GET", reqURL, nil)

	// Юзаем личный токен для лимита 5000/час
	token := os.Getenv("GITHUB_TOKEN")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		http.Error(w, `{"error": "network error"}`, http.StatusInternalServerError)
		return
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)

	// Отдаем ответ фронтенду с правильным статусом
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(resp.StatusCode)
	w.Write(body)

	// 3. Сохраняем успешный ответ в кэш на 1 ЧАС
	if resp.StatusCode == 200 {
		ghCacheMutex.Lock()
		ghCache[path] = CacheItem{
			Data:   body,
			Expiry: time.Now().Add(1 * time.Hour), // Данные хранятся ровно час
		}
		ghCacheMutex.Unlock()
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

	client := &http.Client{}
	tokenResp, err := client.Do(tokenReq)
	if err != nil || tokenResp.StatusCode != 200 {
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

	userResp, err := client.Do(userReq)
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
		fmt.Println("❌ Ошибка сети при отправке в TG:", err)
		http.Error(w, `{"error": "Сетевая ошибка при отправке модератору"}`, http.StatusInternalServerError)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		bodyBytes, _ := io.ReadAll(resp.Body)
		fmt.Printf("❌ Ошибка от Telegram API (Код %d): %s\n", resp.StatusCode, string(bodyBytes))
		http.Error(w, `{"error": "Telegram отклонил заявку"}`, http.StatusInternalServerError)
		return
	}

	w.Write([]byte(`{"success": true}`))
}

// Математическая функция: вычисляет угол между двумя векторами смыслов
// Чем ближе результат к 1.0, тем точнее совпадение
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

// Новый ИИ-поиск
func searchHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	query := r.URL.Query().Get("q")

	if query == "" {
		w.Write([]byte(`[]`))
		return
	}

	// 1. Превращаем запрос пользователя ("обход блокировок ркн бесплатно") в вектор
	queryVector, err := getEmbedding(query)
	if err != nil || len(queryVector) == 0 {
		fmt.Println("❌ Ошибка нейросети:", err)
		http.Error(w, `{"error": "AI offline"}`, http.StatusInternalServerError)
		return
	}

	// 2. Достаем из базы ТОЛЬКО одобренные проекты, ВЛЮЧАЯ СЛЕНГ
	rows, err := db.Query(`SELECT id, name, description, COALESCE(desc_en, ''), tags, COALESCE(tags_en, ''), category, link, COALESCE(slang, ''), vector FROM projects WHERE status = 'active' AND vector IS NOT NULL`)
	if err != nil {
		fmt.Println("Ошибка БД:", err)
		http.Error(w, `{"error": "Ошибка БД"}`, http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	// Структура для хранения проекта и его оценки совпадения
	type ScoredProject struct {
		Proj  Project
		Score float64
	}
	var results []ScoredProject

	// 3. Сравниваем запрос с каждым проектом
	for rows.Next() {
		var p Project
		var vectorJSON string
		// Теперь сканируем 10 полей, включая сленг!
		rows.Scan(&p.ID, &p.Name, &p.Desc, &p.DescEn, &p.Tags, &p.TagsEn, &p.Category, &p.Link, &p.Slang, &vectorJSON)

		var projVector []float32
		json.Unmarshal([]byte(vectorJSON), &projVector)

		if len(projVector) > 0 {
			// Высчитываем процент совпадения смыслов
			score := cosineSimilarity(queryVector, projVector)

			// === ГИБРИДНЫЙ БУСТ ===
			lowerQuery := strings.ToLower(strings.TrimSpace(query))
			if lowerQuery != "" && (strings.Contains(strings.ToLower(p.Name), lowerQuery) || strings.Contains(strings.ToLower(p.Slang), lowerQuery)) {
				// Было 0.15, ставим 0.50! Теперь прямое совпадение гарантированно пробивает порог 0.43
				score += 0.50
			}

			// ДЕБАГ: Выводим все оценки в консоль
			fmt.Printf("👀 %s — Итоговый балл: %.3f\n", p.Name, score)

			// Отсекаем мусор (порог 0.43)
			if score > 0.43 {
				results = append(results, ScoredProject{Proj: p, Score: score})
			}
		}
	}

	// 4. Сортируем результаты от самых подходящих к наименее подходящим
	sort.Slice(results, func(i, j int) bool {
		return results[i].Score > results[j].Score
	})

	// 5. Формируем финальный список для отправки на фронтенд
	var finalProjects []Project
	for _, r := range results {
		finalProjects = append(finalProjects, r.Proj)
	}

	// 6. Если даже ИИ ничего не нашел — стучим в Телеграм
	if len(finalProjects) == 0 {
		msgText := fmt.Sprintf("🕵️‍♂️ <b>Слепой ИИ-поиск!</b>\n\nЮзер искал: <code>%s</code>\n\nНейросеть не нашла похожих смыслов.", query)
		tgURL := fmt.Sprintf("https://api.telegram.org/bot%s/sendMessage", tgBotToken)
		params := url.Values{}
		params.Add("chat_id", tgChatID)
		params.Add("text", msgText)
		params.Add("parse_mode", "HTML")
		go http.PostForm(tgURL, params) // go = асинхронно, чтобы не тормозить ответ
	}

	json.NewEncoder(w).Encode(finalProjects)
}

// Структура для парсинга ответа от нашего ИИ-сервера
type AIResponse struct {
	Vector []float32 `json:"embedding"`
}

// Функция перевода любого текста в вектор смыслов
func getEmbedding(text string) ([]float32, error) {
	// Упаковываем текст в JSON
	reqBody, _ := json.Marshal(map[string]string{"text": text})

	// Стучимся в наш локальный Питон-сервер
	resp, err := http.Post("http://127.0.0.1:8001/vectorize", "application/json", bytes.NewBuffer(reqBody))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	// Декодируем полученные 384 числа в массив Go
	var aiResp AIResponse
	if err := json.NewDecoder(resp.Body).Decode(&aiResp); err != nil {
		return nil, err
	}
	return aiResp.Vector, nil
}

// Автоматический воркер для векторизации старых или поврежденных записей
func syncMissingVectors() {
	// ШАГ 1: Быстро читаем данные из БД
	rows, err := db.Query(`SELECT id, name, description, tags, category FROM projects WHERE vector IS NULL OR vector = ''`)
	if err != nil {
		fmt.Println("⚠️ Ошибка при проверке пустых векторов:", err)
		return
	}

	// Структура для удержания данных в памяти, пока база блокирована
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
	// ВАЖНО: Закрываем чтение, чтобы снять блокировку (lock) с базы
	rows.Close()

	if len(tasks) == 0 {
		return // Обновлять нечего, выходим
	}

	// ШАГ 2: Спокойно стучимся к ИИ и записываем векторы (база уже свободна)
	var updatedCount int
	for _, task := range tasks {
		// Стучимся в наш ИИ-микросервис
		vector, err := getEmbedding(task.text)
		if err != nil {
			fmt.Printf("❌ Ошибка векторизации проекта ID %d: %v\n", task.id, err)
			continue
		}

		// Превращаем массив float32 в строку JSON
		vectorJSON, _ := json.Marshal(vector)

		// Обновляем запись
		_, err = db.Exec(`UPDATE projects SET vector = ? WHERE id = ?`, string(vectorJSON), task.id)
		if err != nil {
			fmt.Printf("❌ Ошибка сохранения вектора для проекта ID %d: %v\n", task.id, err)
			continue
		}
		updatedCount++
	}

	if updatedCount > 0 {
		fmt.Printf("🧠 Синхронизация завершена: векторизовано старых проектов — %d шт.\n", updatedCount)
	}
}
