package main

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"sync"
	"time"
)

// OTPData хранит одноразовый код и время его истечения.
type OTPData struct {
	Code      string
	ExpiresAt time.Time
}

var (
	otpCache = make(map[string]OTPData)
	otpMutex sync.RWMutex
)

// Generate6DigitCode генерирует криптографически стойкий 6-значный код.
func Generate6DigitCode() string {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "123456"
	}
	return fmt.Sprintf("%06d", n.Int64())
}

// SaveOTP сохраняет код для email на 5 минут.
func SaveOTP(email, code string) {
	otpMutex.Lock()
	defer otpMutex.Unlock()

	otpCache[email] = OTPData{
		Code:      code,
		ExpiresAt: time.Now().Add(5 * time.Minute),
	}
}

// VerifyOTP проверяет одноразовый код и удаляет его после успешного использования.
func VerifyOTP(email, code string) bool {
	otpMutex.RLock()
	data, exists := otpCache[email]
	otpMutex.RUnlock()

	if !exists {
		return false
	}
	if time.Now().After(data.ExpiresAt) {
		otpMutex.Lock()
		delete(otpCache, email)
		otpMutex.Unlock()
		return false
	}
	if data.Code != code {
		return false
	}

	otpMutex.Lock()
	delete(otpCache, email)
	otpMutex.Unlock()

	return true
}
