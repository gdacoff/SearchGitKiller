package main

import (
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strconv"

	tgbotapi "github.com/go-telegram-bot-api/telegram-bot-api/v5"
	"github.com/joho/godotenv"
)

func main() {
	// Загружаем ключи из твоего .env
	godotenv.Load()
	botToken := os.Getenv("TG_BOT_TOKEN")
	adminChatIDStr := os.Getenv("TG_CHAT_ID")

	if err := godotenv.Load(); err != nil {
		log.Println("Внимание: ошибка чтения .env файла:", err)
	}

	// Укажи свой порт от локального прокси
	proxyURL, _ := url.Parse("https://sub.ritmvpn.org/29R-WjKhBL0jkApS")
	client := &http.Client{Transport: &http.Transport{Proxy: http.ProxyURL(proxyURL)}}

	bot, err := tgbotapi.NewBotAPIWithClient(botToken, tgbotapi.APIEndpoint, client)

	adminID, _ := strconv.ParseInt(adminChatIDStr, 10, 64)

	if err != nil {
		log.Fatal("❌ Ошибка запуска бота:", err)
	}

	fmt.Printf("🎧 Бот техподдержки [%s] запущен и слушает сообщения...\n", bot.Self.UserName)

	u := tgbotapi.NewUpdate(0)
	u.Timeout = 60
	updates := bot.GetUpdatesChan(u)

	// Регулярка для вытаскивания ID из твоего чата
	re := regexp.MustCompile(`ID:\s*(\d+)`)

	for update := range updates {
		if update.Message == nil {
			continue
		}

		msg := update.Message

		// === ЛОГИКА АДМИНА ===
		if msg.Chat.ID == adminID {
			// Если ты ответил (Reply) на сообщение бота
			if msg.ReplyToMessage != nil {
				matches := re.FindStringSubmatch(msg.ReplyToMessage.Text)
				if len(matches) > 1 {
					userID, _ := strconv.ParseInt(matches[1], 10, 64)

					// Формируем ответ юзеру
					replyText := fmt.Sprintf("👨‍💻 <b>Ответ техподдержки:</b>\n\n%s", msg.Text)
					replyMsg := tgbotapi.NewMessage(userID, replyText)
					replyMsg.ParseMode = "HTML"

					_, err := bot.Send(replyMsg)
					if err != nil {
						bot.Send(tgbotapi.NewMessage(adminID, "❌ Ошибка: не удалось отправить ответ юзеру. Возможно, он заблокировал бота."))
					} else {
						bot.Send(tgbotapi.NewMessage(adminID, "✅ Ответ успешно доставлен юзеру."))
					}
				}
			}
			continue
		}

		// === ЛОГИКА ЮЗЕРА ===
		if msg.Text == "/start" {
			welcomeText := "Привет! 👋\nЯ официальный бот техподдержки SearchGitKiller.\n\nНашли баг? Есть идея для проекта? Просто напишите сообщение сюда, и администратор ответит вам в кратчайшие сроки."
			bot.Send(tgbotapi.NewMessage(msg.Chat.ID, welcomeText))
			continue
		}

		// Юзер прислал текст (баг-репорт или вопрос)
		if msg.Text != "" {
			// Отправляем тебе красивую карточку с его запросом
			adminText := fmt.Sprintf("📩 <b>Новое обращение в ТП</b>\nОт: @%s\nID: %d\n\n<b>Сообщение:</b>\n%s", msg.From.UserName, msg.From.ID, msg.Text)
			adminMsg := tgbotapi.NewMessage(adminID, adminText)
			adminMsg.ParseMode = "HTML"

			_, err := bot.Send(adminMsg)
			if err == nil {
				// Успокаиваем юзера, что всё ок
				bot.Send(tgbotapi.NewMessage(msg.Chat.ID, "✅ <i>Сообщение отправлено. Ожидайте ответа...</i>\n\n(Обычно мы отвечаем в течение пары часов)"))
			}
		}
	}
}
