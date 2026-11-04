const CACHE_NAME = 'sgk-offline-v2';
const OFFLINE_URL = 'offline.html';

// Файлы, которые мы тихонько скачаем и спрячем в кэш юзера
const ASSETS_TO_CACHE = [
    OFFLINE_URL,
    'kitty_ll.jfif',
    'purr.mp3'
];

// Установка: кэшируем файлы игры при первом заходе юзера на сайт
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_TO_CACHE))
    );
    self.skipWaiting();
});

// Активация
self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

// ПЕРЕХВАТЧИК ЗАПРОСОВ (Самое главное)
self.addEventListener('fetch', (event) => {
    // Если юзер запрашивает HTML-страницу (например, нажимает F5 или переходит по ссылке)
    if (event.request.mode === 'navigate') {
        event.respondWith(
            fetch(event.request).catch(() => {
                // ИНТЕРНЕТ УПАЛ! Ловим ошибку и достаем из заначки оффлайн-игру
                return caches.match(OFFLINE_URL);
            })
        );
    }
});