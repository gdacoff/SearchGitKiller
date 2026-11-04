package main

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

type GitSearchResponse struct {
	Items []struct {
		Name        string `json:"name"`
		FullName    string `json:"full_name"`
		HTMLURL     string `json:"html_url"`
		Description string `json:"description"`
	} `json:"items"`
}

type OllamaRequest struct {
	Model  string `json:"model"`
	Prompt string `json:"prompt"`
	Stream bool   `json:"stream"`
}

type OllamaResponse struct {
	Response string `json:"response"`
}

type AIProjectData struct {
	DescRu   string `json:"desc_ru"`
	DescEn   string `json:"desc_en"`
	TagsRu   string `json:"tags_ru"`
	TagsEn   string `json:"tags_en"`
	Category string `json:"category"`
}

var CategorySEO = map[string]string{
	"Proxy Clients":       "впн, vpn, прокся, обход блокировок, антизапрет, туннель",
	"Security":            "безопасность, хакинг, защита, шифрование, пентест, впн, vpn", // Qwen часто использует просто Security
	"Security Tools":      "безопасность, хакинг, защита, шифрование, пентест",
	"Image Editors":       "фотошоп, редактор фото, картинки, рисовалка, photoshop",
	"Graphics and Design": "фотошоп, редактор фото, картинки, рисовалка, photoshop", // Еще одна частая категория
	"Adblockers":          "адблок, блокировка рекламы, без рекламы, adblock, ublock",
}

func main() {
	// Токен из переменной окружения
	githubToken := os.Getenv("GITHUB_TOKEN")

	db, err := sql.Open("sqlite", "./projects.db?_pragma=journal_mode(WAL)")
	if err != nil {
		fmt.Println("❌ Ошибка БД:", err)
		return
	}
	defer db.Close()

	db.Exec(`CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, description TEXT, desc_en TEXT, tags TEXT, tags_en TEXT, category TEXT, link TEXT, sender TEXT, status TEXT DEFAULT 'pending', vector TEXT, slang TEXT);`)

	searchQueries := []string{
		"vpn stars:>200",
		"image editor stars:>200",
		"adblock stars:>200",
		"dpi bypass OR zapret stars:>200",
		"video editor stars:>200",
	}

	fmt.Println("🕷️ Паук запущен. Генерация сленга отключена.")

	client := &http.Client{Timeout: 10 * time.Second}

	for _, query := range searchQueries {
		fmt.Printf("\n🔎 Ищу по запросу: %s\n", query)

		gitURL := fmt.Sprintf("https://api.github.com/search/repositories?q=%s&sort=stars&order=desc&per_page=10", url.QueryEscape(query))
		req, _ := http.NewRequest("GET", gitURL, nil)
		req.Header.Set("Accept", "application/vnd.github.v3+json")
		req.Header.Set("Authorization", "Bearer "+githubToken)

		resp, err := client.Do(req)
		if err != nil {
			fmt.Println("   ❌ Ошибка сети:", err)
			continue
		}

		if resp.StatusCode != 200 {
			bodyBytes, _ := io.ReadAll(resp.Body)
			fmt.Printf("   ❌ Ошибка Гитхаба (Код %d): %s\n", resp.StatusCode, string(bodyBytes))
			resp.Body.Close()
			continue
		}

		var gitData GitSearchResponse
		json.NewDecoder(resp.Body).Decode(&gitData)
		resp.Body.Close()

		for _, repo := range gitData.Items {
			if repo.Description == "" {
				continue
			}

			lowerDesc := strings.ToLower(repo.Description)
			lowerName := strings.ToLower(repo.Name)
			if strings.Contains(lowerName, "awesome") || strings.Contains(lowerDesc, "awesome list") ||
				strings.Contains(lowerDesc, "tutorial") || strings.Contains(lowerDesc, "book") ||
				strings.Contains(lowerName, "config") || strings.Contains(lowerDesc, "list of") {
				fmt.Printf("   🗑️ Пропуск (мусор/список): %s\n", repo.Name)
				continue
			}

			releaseURL := fmt.Sprintf("https://api.github.com/repos/%s/releases/latest", repo.FullName)
			relReq, _ := http.NewRequest("GET", releaseURL, nil)
			relReq.Header.Set("Authorization", "Bearer "+githubToken)

			relResp, err := client.Do(relReq)
			if err != nil || relResp.StatusCode == 404 {
				if relResp != nil {
					relResp.Body.Close()
				}
				fmt.Printf("   🗑️ Пропуск (нет релиза): %s\n", repo.Name)
				continue
			}
			relResp.Body.Close()

			fmt.Printf("   🤖 Перевожу: %s...\n", repo.Name)

			prompt := fmt.Sprintf(`You are an expert SEO specialist and content moderator for a software directory. 
Analyze the following GitHub repository description: "%s".

Perform the following tasks:
1. Write a short summary (1-2 sentences) of the software's main purpose in Russian ("desc_ru").
2. Write the exact same summary in English ("desc_en").
3. Extract 3-5 relevant official tags in Russian. MUST BE A SINGLE COMMA-SEPARATED STRING. Put in "tags_ru".
4. Extract 3-5 relevant official tags in English. MUST BE A SINGLE COMMA-SEPARATED STRING. Put in "tags_en".
5. Determine the software category. The category MUST be strictly in English (e.g., "Proxy Clients", "Image Editors", "Security"). Put this in "category".

Return ONLY a valid JSON object EXACTLY matching this format:
{
  "desc_ru": "string",
  "desc_en": "string",
  "tags_ru": "string, string",
  "tags_en": "string, string",
  "category": "string"
}
Do not use JSON arrays [] anywhere. Do not include markdown code blocks.`, repo.Description)

			ollamaReqBody, _ := json.Marshal(OllamaRequest{
				Model:  "qwen2.5:3b",
				Prompt: prompt,
				Stream: false,
			})

			qwenResp, err := http.Post("http://127.0.0.1:11434/api/generate", "application/json", bytes.NewBuffer(ollamaReqBody))
			if err != nil {
				fmt.Println("   ❌ Ошибка Qwen:", err)
				continue
			}

			var qwenData OllamaResponse
			json.NewDecoder(qwenResp.Body).Decode(&qwenData)
			qwenResp.Body.Close()

			cleanJSON := strings.TrimSpace(qwenData.Response)
			cleanJSON = strings.TrimPrefix(cleanJSON, "```json")
			cleanJSON = strings.TrimPrefix(cleanJSON, "```")
			cleanJSON = strings.TrimSuffix(cleanJSON, "```")

			var projectData AIProjectData
			if err := json.Unmarshal([]byte(cleanJSON), &projectData); err != nil {
				fmt.Println("   ❌ Qwen выдал кривой JSON:", cleanJSON)
				continue
			}

			// Ищем ключи для этой категории в нашей мапе. Если нет — берем пустую строку.
			categorySlang := CategorySEO[projectData.Category]

			// Векторизатор съест название, описания и наши ЖЕСТКИЕ категорийные ключи.
			fullText := fmt.Sprintf("%s. %s %s. Теги: %s %s. Ключевые слова: %s. Категория: %s",
				repo.Name, projectData.DescRu, projectData.DescEn, projectData.TagsRu, projectData.TagsEn, categorySlang, projectData.Category)

			vector, err := getEmbeddingHarvester(fullText)
			if err != nil {
				fmt.Println("   ❌ Ошибка Питона:", err)
				continue
			}
			vectorJSON, _ := json.Marshal(vector)

			// Пишем projectData.Category в колонку category, и categorySlang в колонку slang
			_, err = db.Exec(`INSERT INTO projects (name, description, desc_en, tags, tags_en, category, link, vector, slang, status) 
							  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
				repo.Name, projectData.DescRu, projectData.DescEn, projectData.TagsRu, projectData.TagsEn, projectData.Category, repo.HTMLURL, string(vectorJSON), categorySlang)

			if err != nil {
				fmt.Println("   ❌ Ошибка записи в БД:", err)
			} else {
				fmt.Printf("   ✅ В карантине: %s\n", repo.Name)
			}
		}
	}
	fmt.Println("\n🎉 Сбор данных завершен!")
}

func getEmbeddingHarvester(text string) ([]float32, error) {
	reqBody, _ := json.Marshal(map[string]string{"text": text})
	resp, err := http.Post("http://localhost:8001/vectorize", "application/json", bytes.NewBuffer(reqBody))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	var result struct {
		Embedding []float32 `json:"embedding"`
	}
	body, _ := io.ReadAll(resp.Body)
	if err := json.Unmarshal(body, &result); err != nil {
		return nil, fmt.Errorf("ошибка парсинга вектора: %v", err)
	}
	return result.Embedding, nil
}
