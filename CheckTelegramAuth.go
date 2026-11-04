package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
)

// CheckTelegramAuth проверяет, реально ли юзер авторизовался через твоего бота
func CheckTelegramAuth(tgData map[string]string, botToken string) bool {
	// 1. Достаем хэш, который прислал фронт, и удаляем его из мапы
	receivedHash := tgData["hash"]
	delete(tgData, "hash")

	// 2. Телеграм требует отсортировать ключи в алфавитном порядке
	var keys []string
	for k := range tgData {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	// 3. Собираем строку формата "key=value\nkey=value..."
	var dataCheckArr []string
	for _, k := range keys {
		dataCheckArr = append(dataCheckArr, fmt.Sprintf("%s=%s", k, tgData[k]))
	}
	dataCheckString := strings.Join(dataCheckArr, "\n")

	// 4. Генерируем секретный ключ из токена бота (SHA256)
	secretKeyHash := sha256.Sum256([]byte(botToken))

	// 5. Шифруем нашу строку этим секретным ключом (HMAC-SHA256)
	mac := hmac.New(sha256.New, secretKeyHash[:])
	mac.Write([]byte(dataCheckString))
	expectedHash := hex.EncodeToString(mac.Sum(nil))

	// 6. Сравниваем то, что получилось, с тем, что прислал Telegram
	return expectedHash == receivedHash
}
