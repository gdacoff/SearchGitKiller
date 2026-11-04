package main

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net/http"

	_ "modernc.org/sqlite"
)

type PendingProject struct {
	ID          int    `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	DescEn      string `json:"desc_en"`
	Tags        string `json:"tags"`
	TagsEn      string `json:"tags_en"`
	Category    string `json:"category"`
	Link        string `json:"link"`
	Slang       string `json:"slang"`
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
	db, err := sql.Open("sqlite", "./projects.db?_pragma=journal_mode(WAL)")
	if err != nil {
		fmt.Println("❌ Ошибка БД:", err)
		return
	}
	defer db.Close()

	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write([]byte(adminHTML))
	})

	http.HandleFunc("/api/pending", func(w http.ResponseWriter, r *http.Request) {
		rows, err := db.Query("SELECT rowid, name, description, COALESCE(desc_en, ''), tags, COALESCE(tags_en, ''), category, link, COALESCE(slang, '') FROM projects WHERE status = 'pending'")
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		defer rows.Close()

		var projects []PendingProject
		for rows.Next() {
			var p PendingProject
			rows.Scan(&p.ID, &p.Name, &p.Description, &p.DescEn, &p.Tags, &p.TagsEn, &p.Category, &p.Link, &p.Slang)
			projects = append(projects, p)
		}
		json.NewEncoder(w).Encode(projects)
	})

	http.HandleFunc("/api/moderate", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ID          int    `json:"id"`
			Action      string `json:"action"`
			Name        string `json:"name"`
			Description string `json:"description"`
			DescEn      string `json:"desc_en"`
			Tags        string `json:"tags"`
			TagsEn      string `json:"tags_en"`
			Category    string `json:"category"`
		}
		json.NewDecoder(r.Body).Decode(&req)

		if req.Action == "approve" {
			categorySlang := CategorySEO[req.Category]
			fullText := fmt.Sprintf("%s. %s %s. Теги: %s %s. Ключевые слова: %s. Категория: %s", req.Name, req.Description, req.DescEn, req.Tags, req.TagsEn, categorySlang, req.Category)
			vector, err := getEmbeddingAdmin(fullText)
			if err != nil {
				fmt.Println("❌ Ошибка векторизатора:", err)
				http.Error(w, "Ошибка векторизатора", 500)
				return
			}
			vectorJSON, _ := json.Marshal(vector)

			db.Exec(`UPDATE projects SET status = 'active', name = ?, description = ?, desc_en = ?, tags = ?, tags_en = ?, category = ?, slang = ?, vector = ? WHERE rowid = ?`,
				req.Name, req.Description, req.DescEn, req.Tags, req.TagsEn, req.Category, categorySlang, string(vectorJSON), req.ID)
			fmt.Printf("✅ Одобрен: %s\n", req.Name)

		} else if req.Action == "delete" {
			db.Exec("DELETE FROM projects WHERE rowid = ?", req.ID)
			fmt.Printf("🗑 Удален мусор ID %d\n", req.ID)
		}
		w.WriteHeader(200)
	})

	fmt.Println("🛡️ PRO Админка (Neon UI) запущена! http://localhost:8082")
	http.ListenAndServe(":8082", nil)
}

func getEmbeddingAdmin(text string) ([]float32, error) {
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
	json.Unmarshal(body, &result)
	return result.Embedding, nil
}

// === ВШИТЫЙ КРАСИВЫЙ ИНТЕРФЕЙС ===
const adminHTML = `
<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <title>PRO Модерация | SearchGitKiller</title>
    <style>
        /* Глобальный фон и шрифт как на сайте */
        body {
            background: radial-gradient(circle at 50% -20%, #0d2847 0%, #09121c 50%, #02040a 100%);
            background-attachment: fixed;
            color: #00d0ff;
            font-family: 'Courier New', Courier, monospace;
            margin: 0;
            min-height: 100vh;
            padding-bottom: 50px;
            box-sizing: border-box;
        }

        /* Заголовок с неоном */
        h1 {
            text-align: center;
            color: #00a6ff;
            -webkit-text-stroke: 1px #00d0ff;
            text-shadow: 0 0 10px #00d0ff;
            font-size: 2.5em;
            margin: 40px 0;
            letter-spacing: 2px;
        }

        /* Сетка карточек */
        .grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(420px, 1fr));
            gap: 30px;
            padding: 0 50px;
            align-items: start;
        }

        /* Стиль самой карточки */
        .card {
            background: rgba(30, 30, 30, 0.7);
            border-top: 3px solid #00a6ff;
            border-radius: 8px;
            padding: 30px 25px;
            display: flex;
            flex-direction: column;
            gap: 12px;
            transition: 0.2s ease;
            box-sizing: border-box;
        }
        .card:hover {
            background: rgba(0, 208, 255, 0.05);
            border-top-color: #ffffff;
            box-shadow: 0 4px 15px rgba(0, 208, 255, 0.15);
            transform: translateY(-3px);
        }

        /* Подписи полей */
        label {
            font-size: 13px;
            font-weight: bold;
            margin-bottom: -6px;
            margin-top: 5px;
        }
        .label-ru { color: #88c0d0; }
        .label-en { color: #ffb86c; }
        
        /* Инпуты и текстареа (как в модалке сайта) */
        input, textarea {
            width: 100%;
            background: rgba(18, 18, 18, 0.8);
            border: 1px solid rgba(0, 208, 255, 0.4);
            color: #ffffff;
            padding: 12px 15px;
            border-radius: 6px;
            font-family: 'Courier New', Courier, monospace;
            font-size: 14px;
            outline: none;
            transition: 0.2s;
            box-sizing: border-box;
        }
        input:focus, textarea:focus {
            border-color: #00d0ff;
            box-shadow: 0 0 10px rgba(0, 208, 255, 0.2);
            background: rgba(30, 30, 30, 0.9);
        }
        textarea {
            resize: vertical;
            min-height: 80px;
            line-height: 1.4;
        }

        /* Особое поле для сленга (если понадобится вернуть) */
        .input-slang { border-color: rgba(249, 226, 175, 0.5); }
        .input-slang:focus { border-color: #f9e2af; box-shadow: 0 0 10px rgba(249, 226, 175, 0.3); }

        /* Ссылка на ГитХаб */
        .github-link {
            color: #00d0ff;
            text-decoration: none;
            border-bottom: 1px dashed rgba(0, 208, 255, 0.5);
            transition: 0.2s ease;
            display: inline-block;
            margin-top: 5px;
            font-weight: bold;
            align-self: flex-start;
        }
        .github-link:hover {
            color: #ffffff;
            border-bottom: 1px solid #ffffff;
            text-shadow: 0 0 10px rgba(0, 208, 255, 0.8);
        }

        /* Кнопки */
        .actions {
            display: flex;
            gap: 15px;
            margin-top: auto;
            padding-top: 15px;
        }
        button {
            flex: 1;
            padding: 12px;
            border-radius: 6px;
            font-family: 'Courier New', Courier, monospace;
            font-weight: bold;
            font-size: 14px;
            cursor: pointer;
            transition: 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
            border: none;
        }
        
        /* Зеленая кнопка */
        .btn-approve {
            background: rgba(46, 204, 113, 0.15);
            border: 1px solid rgba(46, 204, 113, 0.5);
            color: #2ecc71;
        }
        .btn-approve:hover {
            background: #2ecc71;
            color: #121212;
            box-shadow: 0 0 15px rgba(46, 204, 113, 0.6);
            transform: scale(1.02);
        }

        /* Красная кнопка */
        .btn-delete {
            background: rgba(234, 67, 53, 0.15);
            border: 1px solid rgba(234, 67, 53, 0.5);
            color: #ea4335;
        }
        .btn-delete:hover {
            background: #ea4335;
            color: #ffffff;
            box-shadow: 0 0 15px rgba(234, 67, 53, 0.6);
            transform: scale(1.02);
        }
    </style>
</head>
<body>
    <h1>🛡️ SearchGitKiller | Модерация</h1>
    <div class="grid" id="projects-container">
        <h2 style="text-align: center; color: #88c0d0; width: 100%; grid-column: 1 / -1;">Загрузка проектов...</h2>
    </div>

    <script>
        async function loadProjects() {
            const res = await fetch('/api/pending');
            const projects = await res.json();
            const container = document.getElementById('projects-container');
            container.innerHTML = '';
            if (!projects || projects.length === 0) return container.innerHTML = '<h2 style="text-align: center; color: #88c0d0; width: 100%; grid-column: 1 / -1;">🎉 На модерации ничего нет! Вы всё проверили.</h2>';

            projects.forEach(p => {
                const card = document.createElement('div');
                card.className = 'card';
                card.innerHTML = ` + "`" + `
                    <label style="color: #00d0ff;">Название и Категория</label>
                    <input type="text" id="name-${p.id}" value="${p.name.replace(/"/g, '&quot;')}">
                    <input type="text" id="cat-${p.id}" value="${p.category.replace(/"/g, '&quot;')}">
                    
                    <label class="label-ru">RU Описание и Теги</label>
                    <textarea id="desc-${p.id}">${p.description}</textarea>
                    <input type="text" id="tags-${p.id}" value="${p.tags.replace(/"/g, '&quot;')}">
                    
                    <label class="label-en">EN Описание и Теги</label>
                    <textarea id="desc-en-${p.id}">${p.desc_en}</textarea>
                    <input type="text" id="tags-en-${p.id}" value="${p.tags_en.replace(/"/g, '&quot;')}">
                    
                    <a href="${p.link}" target="_blank" class="github-link">🔗 Открыть на GitHub ➔</a>
                    
                    <div class="actions">
                        <button class="btn-approve" onclick="moderate(${p.id}, 'approve')">✅ В базу</button>
                        <button class="btn-delete" onclick="moderate(${p.id}, 'delete')">🗑 В мусор</button>
                    </div>
                ` + "`" + `;
                container.appendChild(card);
            });
        }
        
        async function moderate(id, action) {
            const body = { id: id, action: action };
            if (action === 'approve') {
                body.name = document.getElementById('name-'+id).value;
                body.category = document.getElementById('cat-'+id).value;
                body.description = document.getElementById('desc-'+id).value;
                body.desc_en = document.getElementById('desc-en-'+id).value;
                body.tags = document.getElementById('tags-'+id).value;
                body.tags_en = document.getElementById('tags-en-'+id).value;
            }
            
            // Визуальный отклик перед отправкой
            const card = document.getElementById('name-'+id).closest('.card');
            card.style.opacity = '0.5';
            card.style.pointerEvents = 'none';

            await fetch('/api/moderate', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' }});
            loadProjects(); 
        }
        
        loadProjects();
    </script>
</body>
</html>
`
