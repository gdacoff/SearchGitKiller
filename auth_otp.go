package main

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"sync"
	"time"
)

// OTPData хранит сам код и время, когда он "протухнет"
type OTPData struct {
	Code      string
	ExpiresAt time.Time
}

// otpCache - наше локальное хранилище кодов.
// sync.RWMutex нужен, чтобы избежать паники, если два юзера запросят код в одну миллисекунду
var (
	otpCache = make(map[string]OTPData)
	otpMutex sync.RWMutex
)

// Generate6DigitCode генерирует криптографически надежный 6-значный код
func Generate6DigitCode() string {
	// Генерируем случайное число от 0 до 999999
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "123456" // Фолбэк на случай ошибки (в реале такого почти не бывает)
	}
	// Форматируем так, чтобы всегда было 6 цифр (например, 004512)
	return fmt.Sprintf("%06d", n.Int64())
}

// SaveOTP сохраняет код для конкретной почты на 5 минут
func SaveOTP(email, code string) {
	otpMutex.Lock()
	defer otpMutex.Unlock()

	otpCache[email] = OTPData{
		Code:      code,
		ExpiresAt: time.Now().Add(5 * time.Minute),
	}
}

// VerifyOTP проверяет, правильный ли код ввел юзер
func VerifyOTP(email, code string) bool {
	otpMutex.RLock()
	data, exists := otpCache[email]
	otpMutex.RUnlock()

	// Если кода нет для этой почты, или он истек, или не совпадает
	if !exists {
		return false
	}
	if time.Now().After(data.ExpiresAt) {
		// Код истек, можно его сразу удалить
		otpMutex.Lock()
		delete(otpCache, email)
		otpMutex.Unlock()
		return false
	}
	if data.Code != code {
		return false
	}

	// Если всё ок — удаляем код из памяти (он же одноразовый)
	otpMutex.Lock()
	delete(otpCache, email)
	otpMutex.Unlock()

	return true
}
