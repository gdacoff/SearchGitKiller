<div align="center">
  <h1>🌐 SearchGitKiller</h1>
  <p><b>Smart semantic search engine for GitHub</b></p>

  <img src="https://img.shields.io/badge/JavaScript-323330?style=for-the-badge&logo=javascript&logoColor=F7DF1E" />
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white" />
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white" />
  <img src="https://img.shields.io/badge/Go-00ADD8?style=for-the-badge&logo=go&logoColor=white" />
  <img src="https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white" />

  <br><br>
  <img src="https://img.shields.io/badge/Status-Active-success?style=for-the-badge" />
  <img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="MIT License" />
</div>

---

## 📝 About the Project

**SearchGitKiller** solves the main problem of standard GitHub search: needing to know the exact repository name.

Describe what the software should do in your own words (RU or EN), and the semantic vector search selects the most relevant projects from a moderated SQLite database.

## ✨ Key Features

* 🔍 **Semantic Search:** Matches meaning using multilingual sentence embeddings (`paraphrase-multilingual-MiniLM-L12-v2`) + cosine similarity.
* 🎨 **Refined UI/UX:** Interactive dashboard with GitHub release/language/issue stats, keyboard shortcuts, and RU/EN localization.
* 🛡️ **Hardened GitHub Proxy:** Allowlisted endpoints (`repos/{owner}/{repo}`, `languages`, `issues`, `releases`), per-IP rate limiting, and bounded LRU+TTL caching.
* 📱 **Responsive & Offline-Ready:** Works across desktop and mobile with a Service Worker offline fallback.

## 📸 Gallery (Interface)

<div align="center">
  <img width="1918" height="953" alt="image" src="https://github.com/user-attachments/assets/0964adb5-7151-4207-86f6-f1eab3bd4f87" />
  <img width="1280" height="720" alt="2026-10-02 14-09-40" src="https://github.com/user-attachments/assets/0b733bbd-56ac-4482-8dca-63b9f94ad50f" />
</div>

## 🚀 Local Setup & Running

### Prerequisites
- Go 1.24+
- Python 3.10+ (`flask`, `sentence-transformers`)
- Optional: [Ollama](https://ollama.com/) with `qwen2.5:3b` (for `cmd/harvester`)

### 1. Configure environment
```bash
cp .env.example .env
# Fill in GITHUB_TOKEN (for higher GitHub API rate limits) and optional OAuth / Telegram keys
```

### 2. Start the Python embedding service
```bash
pip install flask sentence-transformers
python ai_search.py
```

### 3. Start the Go web server
```bash
go run .
```
Open `http://localhost:8080/index.html`.

### Optional tools
- **Harvester** (collects & translates repos via Ollama): `go run ./cmd/harvester`
- **Moderation UI** (port `8082`): `go run ./cmd/admin`
- **Telegram Support Bot**: `go run ./cmd/support`

### Running Tests
```bash
go test -v ./...
```

## 📄 License

Distributed under the MIT License. See [LICENSE](LICENSE) for details.

## 💬 Contact

<a href="https://discord.com/users/846024512611942401">
  <img src="https://img.shields.io/badge/Discord-8A2BE2?style=flat-square&logo=discord&logoColor=white" alt="Discord" />
</a>

---
<div align="center">
  <i>Designed with ❤️ by <b>KillerZero</b></i>
</div>
