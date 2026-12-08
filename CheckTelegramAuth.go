package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
)

// CheckTelegramAuth проверяет подпись данных авторизации Telegram Login Widget.
func CheckTelegramAuth(tgData map[string]string, botToken string) bool {
	receivedHash := tgData["hash"]
	delete(tgData, "hash")

	var keys []string
	for k := range tgData {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	var dataCheckArr []string
	for _, k := range keys {
		dataCheckArr = append(dataCheckArr, fmt.Sprintf("%s=%s", k, tgData[k]))
	}
	dataCheckString := strings.Join(dataCheckArr, "\n")

	secretKeyHash := sha256.Sum256([]byte(botToken))
	mac := hmac.New(sha256.New, secretKeyHash[:])
	mac.Write([]byte(dataCheckString))
	expectedHash := hex.EncodeToString(mac.Sum(nil))

	return expectedHash == receivedHash
}
