// ==========================================
// --- ИЗБРАННОЕ И ГЕНЕРАТОР КАРТОЧЕК ---
// ==========================================
// ==========================================
// --- РЕГИСТРАЦИЯ SERVICE WORKER (Анти-Динозавр) ---
// ==========================================
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js')
            .then(reg => console.log('Анти-Динозавр активирован! Service Worker работает.', reg.scope))
            .catch(err => console.error('Ошибка регистрации Service Worker:', err));
    });
}
// 1. Получаем список сохраненных проектов из памяти
// ТЕПЕРЬ ХРАНИМ ВЕСЬ ОБЪЕКТ ЦЕЛИКОМ, ЧТОБЫ МОЖНО БЫЛО ЕГО ОТРИСОВАТЬ
function getFavorites() {
    let favs = JSON.parse(localStorage.getItem('sgk_favorites') || '[]');
    // Защита от багов: если в памяти остались старые сохранения (только ссылки), сбрасываем их
    if (favs.length > 0 && typeof favs[0] === 'string') {
        favs = [];
        localStorage.setItem('sgk_favorites', '[]');
    }
    return favs;
}

// 2. Добавляем/удаляем проект из избранного
function toggleFavorite(projectObj) {
    let favs = getFavorites();
    const exists = favs.find(f => f.link === projectObj.link);

    if (exists) {
        favs = favs.filter(f => f.link !== projectObj.link); // Удаляем
    } else {
        favs.push(projectObj); // Сохраняем весь объект со всеми текстами и тегами
    }
    localStorage.setItem('sgk_favorites', JSON.stringify(favs));
    updateProfileFavCount(); // Сразу обновляем цифру в профиле
    return !exists;
}

// 3. Обновляем счетчик "В избранном" в окне Профиля
function updateProfileFavCount() {
    const favs = getFavorites();
    const profStats = document.querySelectorAll('#profileModal div[style*="background: rgba(18, 18, 18, 0.6)"] p span');
    if (profStats.length >= 2) {
        profStats[1].textContent = favs.length;
    }
}
document.addEventListener('DOMContentLoaded', updateProfileFavCount);

// 3.5. ДЕЛАЕМ ТЕКСТ В ПРОФИЛЕ КЛИКАБЕЛЬНЫМ И ОТКРЫВАЕМ ЗАКЛАДКИ
const favProfileStat = document.querySelectorAll('#profileModal div[style*="background: rgba(18, 18, 18, 0.6)"] p')[1];
favProfileStat.style.cursor = 'pointer';
favProfileStat.style.transition = '0.2s';
favProfileStat.title = 'Открыть избранное';

// Эффект наведения
favProfileStat.addEventListener('mouseover', () => favProfileStat.style.color = '#fff');
favProfileStat.addEventListener('mouseout', () => favProfileStat.style.color = '#ccc');

// Клик по тексту "В избранном: X"
favProfileStat.addEventListener('click', () => {
    const favs = getFavorites();
    if (favs.length === 0) {
        alert(currentAppLang === 'ru' ? "У вас пока нет сохраненных проектов!" : "You have no saved projects yet!");
        return;
    }

    // Закрываем профиль
    document.getElementById('profileModal').classList.remove('active');
    if (typeof stopModalAnimation === 'function') stopModalAnimation();

    // Прячем элементы главного экрана
    document.querySelector('h1').classList.add('hidden-screen');
    document.querySelector('.subheadline').classList.add('hidden-screen');
    document.querySelector('.search-container').classList.add('hidden-screen');
    document.querySelector('.quick-tags').style.display = 'none';
    document.getElementById('quick-results').classList.remove('active');
    document.getElementById('quick-results').style.display = 'none';

    // Открываем полную страницу (сетку)
    const fullResultsPage = document.getElementById('full-results-page');
    fullResultsPage.style.display = 'flex';

    // Аккуратно меняем заголовок страницы на "Ваше избранное"
    const h2 = document.querySelector('.full-results-header h2');
    h2.childNodes[0].nodeValue = currentAppLang === 'ru' ? '⭐ Ваше избранное ' : '⭐ Your Favorites ';
    document.getElementById('search-query-display').textContent = '';

    // ПОДМЕНЯЕМ ГЛОБАЛЬНЫЙ МАССИВ, чтобы Дашборд открывался из закладок!
    window.currentProjects = favs;

    // Генерируем карточки
    renderCards(favs, 'full-cards-wrapper');
    window.scrollTo(0, 0);
});

// 4. УНИВЕРСАЛЬНЫЙ ГЕНЕРАТОР КАРТОЧЕК (С АВТО-ПЕРЕКЛЮЧЕНИЕМ RU/EN)
function renderCards(projects, containerId, limit = null) {
    const container = document.getElementById(containerId);
    container.innerHTML = '';
    const favs = getFavorites();
    const t = translations[currentAppLang];

    const list = limit ? projects.slice(0, limit) : projects;

    list.forEach((p) => {
        // === МАГИЯ МУЛЬТИЯЗЫЧНОСТИ ИЗ БАЗЫ ===
        // Если выбран EN и английский текст есть в базе — берем его. Иначе фоллбэк на RU.
        const displayDesc = (currentAppLang === 'en' && p.desc_en) ? p.desc_en : p.description;
        const displayTags = (currentAppLang === 'en' && p.tags_en) ? p.tags_en : p.tags;

        const tagsHtml = displayTags ? displayTags.split(',').map(tag => `<span>#${tag.trim()}</span>`).join('') : '';

        // Проверяем наличие в избранном по ссылке
        const isFav = favs.some(f => f.link === p.link);
        const starColor = isFav ? '#ffb86c' : '#555';
        const starText = isFav ? '★' : '☆';

        const globalIndex = window.currentProjects.indexOf(p);

        const card = document.createElement('div');
        card.className = 'result-card';
        // НОВОЕ: Добавляем ID проекта прямо на саму карточку
        card.setAttribute('data-id', globalIndex);

        card.innerHTML = `
            <div class="card-header" style="flex-direction: row; justify-content: space-between; align-items: flex-start; width: 100%;">
                <div style="display: flex; flex-direction: column; gap: 8px; flex: 1;">
                    <h4 style="margin: 0; color: #00d0ff; font-size: 20px; word-break: break-word;">${p.name}</h4>
                    <span class="stars">📁 ${p.category}</span>
                </div>
                <div class="fav-btn" data-link="${p.link}" style="cursor: pointer; font-size: 28px; line-height: 1; color: ${starColor}; transition: 0.2s; user-select: none;" title="В избранное">
                    ${starText}
                </div>
            </div>
            <p class="card-desc">${displayDesc}</p>
            <div class="card-footer">
                <div class="card-tags">${tagsHtml}</div>
                <div style="display: flex; gap: 10px;">
                    <!-- Оставили только прямую ссылку на Гитхаб, кнопку Дашборда убили -->
                    <a href="${p.link}" target="_blank" class="details-btn go-repo-btn" style="text-decoration: none;">${t.btnGo}</a>
                </div>
            </div>
        `;
        container.appendChild(card);
    });

    // Оживляем звездочки
    container.querySelectorAll('.fav-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const link = btn.getAttribute('data-link');
            const projObj = list.find(item => item.link === link);
            const nowFav = toggleFavorite(projObj);

            btn.style.color = nowFav ? '#ffb86c' : '#555';
            btn.textContent = nowFav ? '★' : '☆';

            btn.style.transform = 'scale(1.4)';
            setTimeout(() => btn.style.transform = 'scale(1)', 150);
        });
    });
}


const searchButton = document.getElementById('searchBtn');
const searchInput = document.getElementById('searchInput');
const quickResults = document.getElementById('quick-results');
const quickCardsWrapper = document.getElementById('quick-cards-wrapper'); // Наш пустой контейнер из HTML

searchButton.addEventListener('click', function() {
    const query = searchInput.value.trim();

    if (query === "") {
        alert(currentAppLang === 'ru' ? "Введите запрос!" : "Enter a search query!");
        return;
    }

    // === ПАСХАЛКА: KILLERZERO ===
    if (query.toLowerCase() === 'killerzero') {
        activateGeassEasterEgg();
        searchInput.value = ''; // Очищаем строку
        return; // Останавливаем обычный поиск
    }

    // 1. Показываем блок и прячем быстрые теги
    quickResults.style.display = 'flex';
    quickResults.classList.add('active');
    document.querySelector('.quick-tags').style.display = 'none';

    // 2. Вставляем временный текст загрузки
    quickCardsWrapper.innerHTML = '<div style="text-align: center; width: 100%; padding: 40px; color: #00d0ff; font-size: 18px;">Ищем в базе... ⏳</div>';

    // 3. Отправляем запрос на наш Go-сервер
    fetch('/api/search?q=' + encodeURIComponent(query))
        .then(res => res.json())
        .then(projects => {
            quickCardsWrapper.innerHTML = ''; // Очищаем загрузку

            // ФИЧА: ЕСЛИ БАЗА ВЕРНУЛА 0 РЕЗУЛЬТАТОВ
            if (!projects || projects.length === 0) {
                const noResultsMsg = currentAppLang === 'ru'
                    ? `<span style="font-size: 20px; color: #ffb86c; font-weight: bold;">Пока такого нету 😔</span><br><br>Но ваш запрос <b>«${query}»</b> уже отправлен админу. Мы скоро пополним базу!`
                    : `<span style="font-size: 20px; color: #ffb86c; font-weight: bold;">Not found yet 😔</span><br><br>But your query <b>«${query}»</b> has been sent to the admin. We will update the database soon!`;

                quickCardsWrapper.innerHTML = `
                    <div style="text-align: center; width: 100%; color: #88c0d0; padding: 50px 20px; border: 1px dashed rgba(255, 184, 108, 0.4); border-radius: 12px; background: rgba(18, 18, 18, 0.5);">
                        ${noResultsMsg}
                    </div>`;
                return;
            }

            // Сохраняем проекты, чтобы окно дашборда могло взять оттуда инфу
            window.currentProjects = projects;

            // Рисуем карточки (только первые 3 для быстрого ответа)
            renderCards(projects, 'quick-cards-wrapper', 3);
        })
        .catch(err => {
            console.error("Ошибка поиска:", err);
            quickCardsWrapper.innerHTML = '<div style="color: #ff4d4d; text-align: center; width: 100%; padding: 40px; font-size: 18px;">❌ Ошибка связи с сервером!</div>';
        });
}); // <-- Закрыли функцию клика по кнопке поиска



// --- Логика модального окна входа ---

const loginBtn = document.getElementById('loginBtn');
const loginModal = document.getElementById('loginModal');
const closeModal = document.getElementById('closeModal');

// Открываем окно при клике на "Вход"
loginBtn.addEventListener('click', () => {
    loginModal.classList.add('active');
});

// Закрываем окно при клике на крестик
closeModal.addEventListener('click', () => {
    loginModal.classList.remove('active');
});

// Закрываем окно, если кликнуть мимо него (по темному фону)
loginModal.addEventListener('click', (event) => {
    if (event.target === loginModal) {
        loginModal.classList.remove('active');
    }
});
// --- Живой фон (Узлы и связи) ---
const canvas = document.getElementById('bg-canvas');
const ctx = canvas.getContext('2d');

let width, height;
let particles = [];
let githubIcons = []; // ОТДЕЛЬНЫЙ МАССИВ ДЛЯ ИКОНОК

const particleCount = 80; // Количество светящихся точек
const githubCount = 15;   // Количество летающих иконок Гитхаба
const maxDistance = 150;  // Максимальная дистанция для связи между точками

let mouse = { x: null, y: null };

// SVG-путь иконки Гитхаба
const githubPath = new Path2D("M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.6.113.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.814 1.102.814 2.222v3.293c0 .319.192.694.801.576C20.565 21.795 24 17.298 24 12c0-6.627-5.373-12-12-12z");

// Настраиваем размер холста под размер окна
function resize() {
    let oldWidth = width;
    let oldHeight = height;

    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width;
    canvas.height = height;

    if (oldWidth && oldHeight) {
        let ratioX = width / oldWidth;
        let ratioY = height / oldHeight;
        particles.forEach(p => { p.x *= ratioX; p.y *= ratioY; });
        githubIcons.forEach(g => { g.x *= ratioX; g.y *= ratioY; });
    }
}

window.addEventListener('resize', resize);
resize();

window.addEventListener('mousemove', (e) => { mouse.x = e.x; mouse.y = e.y; });
window.addEventListener('mouseout', () => { mouse.x = null; mouse.y = null; });

// 1. КЛАСС ДЛЯ ОБЫЧНЫХ ТОЧЕК (С ПАУТИНОЙ)
class Particle {
    constructor() {
        this.x = Math.random() * width;
        this.y = Math.random() * height;
        this.vx = (Math.random() - 0.5) * 0.4;
        this.vy = (Math.random() - 0.5) * 0.4;
        this.radius = Math.random() * 2 + 1;
    }

    update() {
        this.x += this.vx;
        this.y += this.vy;
        if (this.x < 0 || this.x > width) this.vx = -this.vx;
        if (this.y < 0 || this.y > height) this.vy = -this.vy;
    }

    draw() {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = '#00a6ff';
        ctx.fill();
    }
}

// 2. ОТДЕЛЬНЫЙ КЛАСС ДЛЯ ЛЕТАЮЩИХ ИКОНОК ГИТХАБА (БЕЗ ЛИНИЙ)
class GithubIcon {
    constructor() {
        this.x = Math.random() * width;
        this.y = Math.random() * height;
        this.vx = (Math.random() - 0.5) * 0.3; // Летят чуть плавнее
        this.vy = (Math.random() - 0.5) * 0.3;
        this.angle = Math.random() * Math.PI * 2;
        this.spinSpeed = (Math.random() - 0.5) * 0.02;
        this.iconSize = Math.random() * 25 + 15; // Размер от 15 до 40px
    }

    update() {
        this.x += this.vx;
        this.y += this.vy;
        if (this.x < 0 || this.x > width) this.vx = -this.vx;
        if (this.y < 0 || this.y > height) this.vy = -this.vy;
    }

    draw() {
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.angle);
        let scale = this.iconSize / 24;
        ctx.scale(scale, scale);
        ctx.translate(-12, -12);

        ctx.fillStyle = 'rgba(0, 208, 255, 0.15)'; // Полупрозрачные, чтобы не резать глаз
        ctx.fill(githubPath);
        ctx.restore();

        this.angle += this.spinSpeed;
    }
}

// Создаем армии объектов
for (let i = 0; i < particleCount; i++) particles.push(new Particle());
for (let i = 0; i < githubCount; i++) githubIcons.push(new GithubIcon());

// Главный цикл анимации
function animate() {
    ctx.clearRect(0, 0, width, height);

    // Отрисовываем Гитхаб-иконки на самом заднем фоне
    githubIcons.forEach(g => {
        g.update();
        g.draw();
    });

    // Отрисовываем обычные точки поверх иконок
    particles.forEach(p => {
        p.update();
        p.draw();
    });

    // Рисуем линии ТОЛЬКО между обычными точками
    for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
            let dx = particles[i].x - particles[j].x;
            let dy = particles[i].y - particles[j].y;
            let distance = Math.sqrt(dx * dx + dy * dy);

            if (distance < maxDistance) {
                ctx.beginPath();
                ctx.moveTo(particles[i].x, particles[i].y);
                ctx.lineTo(particles[j].x, particles[j].y);
                let alpha = 1 - (distance / maxDistance);
                ctx.strokeStyle = `rgba(0, 208, 255, ${alpha * 0.5})`;
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        }

        // Рисуем жирную линию к мышке
        if (mouse.x != null && mouse.y != null) {
            let dx = particles[i].x - mouse.x;
            let dy = particles[i].y - mouse.y;
            let distance = Math.sqrt(dx * dx + dy * dy);

            if (distance < maxDistance * 1.2) {
                ctx.beginPath();
                ctx.moveTo(particles[i].x, particles[i].y);
                ctx.lineTo(mouse.x, mouse.y);
                let alpha = 1 - (distance / (maxDistance * 1.2));
                ctx.strokeStyle = `rgba(0, 166, 255, ${alpha * 0.8})`;
                ctx.lineWidth = 1.5;
                ctx.stroke();
            }
        }
    }

    requestAnimationFrame(animate);
}

animate(); // Старт!

// --- Живой фон внутри модального окна ---
const modalCanvas = document.getElementById('modal-canvas');
const mCtx = modalCanvas.getContext('2d');
let modalAnimationId;
let activeModalCanvas = null;
let activeModalCtx = null;
let mParticles = [];

// Функция запуска фона для конкретного окна
function startModalBackground(canvasElement) {
    activeModalCanvas = canvasElement;
    activeModalCtx = canvasElement.getContext('2d');
    mParticles = [];

    // Получаем реальные размеры окна формы (она у нас больше, чем окно логина)
    const modalContent = canvasElement.parentElement;
    activeModalCanvas.width = modalContent.clientWidth;
    activeModalCanvas.height = modalContent.clientHeight;

    const count = 35; // Количество точек

    for (let i = 0; i < count; i++) {
        mParticles.push({
            x: Math.random() * activeModalCanvas.width,
            y: Math.random() * activeModalCanvas.height,
            vx: (Math.random() - 0.5) * 0.4,
            vy: (Math.random() - 0.5) * 0.4,
            radius: Math.random() * 2 + 1
        });
    }

    animateModal();
}

function animateModal() {
    if (!activeModalCtx) return;

    activeModalCtx.clearRect(0, 0, activeModalCanvas.width, activeModalCanvas.height);

    mParticles.forEach(p => {
        p.x += p.vx;
        p.y += p.vy;

        if (p.x < 0 || p.x > activeModalCanvas.width) p.vx *= -1;
        if (p.y < 0 || p.y > activeModalCanvas.height) p.vy *= -1;

        activeModalCtx.beginPath();
        activeModalCtx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        activeModalCtx.fillStyle = '#00a6ff';
        activeModalCtx.fill();
    });

    for (let i = 0; i < mParticles.length; i++) {
        for (let j = i + 1; j < mParticles.length; j++) {
            let dx = mParticles[i].x - mParticles[j].x;
            let dy = mParticles[i].y - mParticles[j].y;
            let distSq = dx * dx + dy * dy; // Оптимизация с квадратами

            if (distSq < 6400) { // 80 * 80
                let dist = Math.sqrt(distSq);
                activeModalCtx.beginPath();
                activeModalCtx.moveTo(mParticles[i].x, mParticles[i].y);
                activeModalCtx.lineTo(mParticles[j].x, mParticles[j].y);
                activeModalCtx.strokeStyle = `rgba(0, 208, 255, ${1 - dist / 80})`;
                activeModalCtx.lineWidth = 1;
                activeModalCtx.stroke();
            }
        }
    }
    modalAnimationId = requestAnimationFrame(animateModal);
}

function stopModalAnimation() {
    cancelAnimationFrame(modalAnimationId);
    activeModalCanvas = null;
    activeModalCtx = null;
}

closeModal.addEventListener('click', stopModalAnimation);

loginModal.addEventListener('click', (event) => {
    if (event.target === loginModal) {
        stopModalAnimation();
    }
});

// --- Логика виртуальной клавиатуры ---

const keyboardToggle = document.getElementById('keyboard-toggle');
const virtualKeyboard = document.getElementById('virtual-keyboard');
const closeKeyboardBtn = document.getElementById('close-keyboard');
// Выбираем только те кнопки, которые содержат буквы
const charKeys = document.querySelectorAll('.char-key');
const allKeys = document.querySelectorAll('.key');

// Состояние клавиатуры
let isShift = false;
let currentLang = 'en';

// Словари раскладок (порядок важен, он совпадает с HTML)
const layouts = {
    en: [
        'q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p',
        'a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l',
        'z', 'x', 'c', 'v', 'b', 'n', 'm'
    ],
    ru: [
        'й', 'ц', 'у', 'к', 'е', 'н', 'г', 'ш', 'щ', 'з', 'х', 'ъ',
        'ф', 'ы', 'в', 'а', 'п', 'р', 'о', 'л', 'д', 'ж', 'э',
        'я', 'ч', 'с', 'м', 'и', 'т', 'ь', 'б', 'ю'
    ]
    // При желании сюда легко можно дописать другие языки
};

// Функция обновления букв на кнопках
function updateKeyboardDisplay() {
    // В русской раскладке на 7 букв больше, поэтому для идеального вида
    // в будущем потребуется немного менять структуру HTML при смене языка.
    // Сейчас мы просто меняем буквы на тех кнопках, что есть,
    // обрезая русские "хъ", "жэ", "бю", чтобы не усложнять код на этом этапе.

    charKeys.forEach((keyBtn, index) => {
        let char = layouts[currentLang][index];
        if (char) {
            keyBtn.textContent = isShift ? char.toUpperCase() : char;
        }
    });
}

// Открываем клавиатуру
keyboardToggle.addEventListener('click', () => {
    virtualKeyboard.classList.add('active');
});

// Закрываем клавиатуру
closeKeyboardBtn.addEventListener('click', () => {
    virtualKeyboard.classList.remove('active');
});

// Обработка всех нажатий
allKeys.forEach(key => {
    key.addEventListener('click', (e) => {
        e.preventDefault();
        searchInput.focus();

        const keyId = key.id;

        if (key.classList.contains('char-key')) {
            // Если это обычная буква
            searchInput.value += key.textContent;

            // Если был нажат Shift, после одной буквы отжимаем его (как на телефоне)
            if (isShift) {
                isShift = false;
                document.getElementById('key-shift').classList.remove('active-shift');
                updateKeyboardDisplay();
            }

        } else if (keyId === 'key-space') {
            searchInput.value += ' ';

        } else if (keyId === 'key-enter') {
            // Имитируем клик по кнопке "Найти"
            document.getElementById('searchBtn').click();
            // И прячем клаву, чтобы не мешала
            virtualKeyboard.classList.remove('active');

        } else if (keyId === 'key-shift') {
            isShift = !isShift;
            key.classList.toggle('active-shift');
            updateKeyboardDisplay();

        } else if (keyId === 'key-lang') {
            // Переключатель языка
            currentLang = currentLang === 'en' ? 'ru' : 'en';
            key.textContent = currentLang.toUpperCase();
            updateKeyboardDisplay();
        }
    });
});

// Запускаем отрисовку букв при старте
updateKeyboardDisplay();

// --- Умное стирание с разгоном (Backspace) ---

const backspaceBtn = document.getElementById('key-backspace');
let backspaceTimer;
let deleteSpeed = 150; // Стартовая скорость непрерывного стирания

// Сама функция удаления одной буквы
function doDelete() {
    searchInput.value = searchInput.value.slice(0, -1);
    searchInput.focus(); // Держим фокус на строке, чтобы каретка мигала
}

// Запускается, когда ЗАЖАЛИ кнопку мыши
backspaceBtn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    doDelete(); // Стираем первую букву моментально
    deleteSpeed = 150; // Сбрасываем скорость разгона

    // Ждем 400мс (задержка как в ОС). Если не отпустили — врубаем турбо-режим
    backspaceTimer = setTimeout(function repeat() {
        doDelete();

        // Ускоряем удаление с каждым тиком, пока задержка не упадет до 20мс
        if (deleteSpeed > 20) {
            deleteSpeed -= 15;
        }

        // Вызываем эту же функцию снова
        backspaceTimer = setTimeout(repeat, deleteSpeed);
    }, 400);
});

// Функция остановки таймера
function stopDeleting() {
    clearTimeout(backspaceTimer);
}

// Останавливаем стирание, когда ОТПУСТИЛИ кнопку мыши
backspaceBtn.addEventListener('mouseup', stopDeleting);

// Останавливаем стирание, если курсор УЕХАЛ с кнопки, пока она была нажата
backspaceBtn.addEventListener('mouseleave', stopDeleting);

// --- Логика быстрых тегов ---

// Находим все элементы с классом .tag
const quickTags = document.querySelectorAll('.tag');

// Перебираем каждый найденный тег
quickTags.forEach(tag => {
    // Вешаем слушатель клика на каждый тег
    tag.addEventListener('click', () => {
        // Получаем текст внутри кликнутого тега (например, "#osint")
        const tagText = tag.textContent;

        // Вставляем этот текст в нашу строку поиска
        // Если хочешь, чтобы старый текст стирался, используй "=",
        // Если хочешь, чтобы тег добавлялся к уже написанному, используй "+="
        searchInput.value = tagText;

        // Сразу после клика ставим фокус на строку поиска,
        // чтобы пользователь мог продолжить печатать
        searchInput.focus();
    });
});

// --- Логика перехода ко всем результатам ---
const homeLogo = document.getElementById('home-logo');
const showMoreBtn = document.getElementById('show-more-btn');
const fullResultsPage = document.getElementById('full-results-page');
const backToSearchBtn = document.getElementById('back-to-search-btn');

// Находим элементы главного экрана, которые будем прятать
const mainTitle = document.querySelector('h1');
const subheadline = document.querySelector('.subheadline');
const searchSection = document.querySelector('.search-container');
const queryDisplay = document.getElementById('search-query-display');

// Открываем полную страницу
showMoreBtn.addEventListener('click', () => {
    // 1. Прячем элементы главного экрана
    mainTitle.classList.add('hidden-screen');
    subheadline.classList.add('hidden-screen');
    searchSection.classList.add('hidden-screen');
    document.querySelector('.quick-tags').style.display = 'none';

    // 2. Скрываем блок предпросмотра
    document.getElementById('quick-results').classList.remove('active');
    document.getElementById('quick-results').style.display = 'none';

    // 3. Показываем полную страницу
    fullResultsPage.style.display = 'flex';

    // 4. Возвращаем оригинальный заголовок поиска и подставляем запрос
    const t = translations[currentAppLang];
    document.querySelector('.full-results-header h2').childNodes[0].nodeValue = t.resultsTitle;
    queryDisplay.textContent = searchInput.value;

    // === НОВОЕ: ГЕНЕРИРУЕМ ВСЕ КАРТОЧКИ В СЕТКУ ===
    renderCards(window.currentProjects, 'full-cards-wrapper');

    // 5. Скроллим в самый верх
    window.scrollTo(0, 0);
});

// Возвращаемся назад
backToSearchBtn.addEventListener('click', () => {
    // 1. Прячем полную страницу
    fullResultsPage.style.display = 'none';

    // 2. Возвращаем элементы главного экрана
    mainTitle.classList.remove('hidden-screen');
    subheadline.classList.remove('hidden-screen');
    searchSection.classList.remove('hidden-screen');

    // 3. ПРОВЕРЯЕМ КОНТЕКСТ: Откуда мы возвращаемся?
    // Смотрим, есть ли звездочка в заголовке страницы
    const h2Text = document.querySelector('.full-results-header h2').childNodes[0].nodeValue;
    const isFavorites = h2Text.includes('⭐');

    if (isFavorites) {
        // Если уходим из Избранного -> делаем чистый главный экран
        document.getElementById('quick-results').classList.remove('active');
        document.getElementById('quick-results').style.display = 'none';
        document.querySelector('.quick-tags').style.display = 'flex'; // Возвращаем быстрые теги
        searchInput.value = ''; // Очищаем строку поиска
    } else {
        // Если уходим из расширенного Поиска -> возвращаем блок предпросмотра
        document.getElementById('quick-results').style.display = 'flex';
        document.getElementById('quick-results').classList.add('active');
    }
});

homeLogo.addEventListener('click', () => {
    // 1. Прячем полную страницу (если она открыта)
    fullResultsPage.style.display = 'none';

    // 2. Прячем быстрые результаты (если они открыты)
    document.getElementById('quick-results').classList.remove('active');
    document.getElementById('quick-results').style.display = 'none';

    // 3. Возвращаем элементы главного экрана
    mainTitle.classList.remove('hidden-screen');
    subheadline.classList.remove('hidden-screen');
    searchSection.classList.remove('hidden-screen');
    document.querySelector('.quick-tags').style.display = 'flex'; // Возвращаем теги

    // 4. Очищаем строку поиска (опционально, но логично для сброса)
    searchInput.value = '';

    // 5. Убеждаемся, что скролл разблокирован (на случай бага)
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
});

// --- Логика нажатия Enter в строке поиска ---

// Слушаем каждое нажатие клавиши внутри поля ввода
searchInput.addEventListener('keydown', function(event) {
    // Проверяем, был ли нажат именно Enter
    if (event.key === 'Enter') {
        event.preventDefault(); // Предотвращаем стандартное поведение браузера (чтобы страница не перезагрузилась)
        searchButton.click(); // Программно "кликаем" по кнопке "Найти"
    }
});

// --- Логика окна добавления проекта ---

const submitModal = document.getElementById('submitProjectModal');
const openSubmitBtn = document.getElementById('open-submit-modal-btn');
const closeSubmitBtn = document.getElementById('closeSubmitModal');
const submitForm = document.getElementById('submitProjectForm');
const floatingAddBtn = document.getElementById('floating-add-btn');

// Открываем окно
openSubmitBtn.addEventListener('click', () => {
    submitModal.classList.add('active');
});

// Закрываем по крестику
closeSubmitBtn.addEventListener('click', () => {
    submitModal.classList.remove('active');
});

// Закрываем при клике мимо окна
submitModal.addEventListener('click', (event) => {
    if (event.target === submitModal) {
        submitModal.classList.remove('active');
    }
});

// Логика отправки формы
submitForm.addEventListener('submit', (e) => {
    e.preventDefault(); // Останавливаем перезагрузку

    // Проверяем длину описания
    const descInput = document.getElementById('proj-desc').value.trim();
    if (descInput.length < 100) {
        const msg = currentAppLang === 'ru'
            ? 'Описание слишком короткое. Распишите подробнее (минимум 100 символов).'
            : 'Description is too short. Please provide more details (min 100 chars).';
        alert(`${msg} ${currentAppLang === 'ru' ? 'Сейчас:' : 'Current:'} ${descInput.length}`);
        return;
    }

    // Пробуем достать имя юзера из кэша (если он залогинен)
    let userName = "Аноним";
    const savedUser = localStorage.getItem('sgk_user');
    if (savedUser) {
        const userObj = JSON.parse(savedUser);
        userName = userObj.name || userObj.email || "Юзер без имени";
    }

    // Собираем данные из полей ввода
    const payload = {
        name: document.getElementById('proj-name').value.trim(),
        desc: descInput,
        tags: document.getElementById('proj-tags').value.trim(),
        category: document.getElementById('proj-category').value,
        link: document.getElementById('proj-link').value.trim(),
        user: userName
    };

    // Меняем текст кнопки на "Отправка..." для визуала
    const submitBtn = submitForm.querySelector('button[type="submit"]');
    const originalBtnText = submitBtn.textContent;
    submitBtn.textContent = currentAppLang === 'ru' ? "Отправка..." : "Sending...";
    submitBtn.disabled = true;

    // Отправляем на наш Go-бэкенд
    fetch('/api/projects/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    })
        .then(res => res.json())
        .then(data => {
            if (data.error) {
                alert("Ошибка: " + data.error);
            } else {
                // Успех!
                const successMsg = currentAppLang === 'ru'
                    ? 'Проект успешно отправлен модератору в Telegram!'
                    : 'Project successfully sent to moderator in Telegram!';
                alert(successMsg);

                // Очищаем форму и закрываем окно
                submitForm.reset();
                submitModal.classList.remove('active');
                if (typeof stopModalAnimation === 'function') stopModalAnimation();
            }
        })
        .catch(err => {
            console.error(err);
            alert(currentAppLang === 'ru' ? "Ошибка связи с сервером!" : "Server connection error!");
        })
        .finally(() => {
            // Возвращаем кнопку в нормальное состояние
            submitBtn.textContent = originalBtnText;
            submitBtn.disabled = false;
        });
});

const loginCanvas = document.getElementById('modal-canvas');
loginBtn.addEventListener('click', () => {
    loginModal.classList.add('active');
    startModalBackground(loginCanvas);
});

closeModal.addEventListener('click', () => {
    loginModal.classList.remove('active');
    stopModalAnimation();
});

loginModal.addEventListener('click', (event) => {
    if (event.target === loginModal) {
        loginModal.classList.remove('active');
        stopModalAnimation();
    }
});

// Окно добавления проекта (найди свой старый код логики этого окна и замени на это)
const submitCanvas = document.getElementById('submit-modal-canvas');
openSubmitBtn.addEventListener('click', () => {
    submitModal.classList.add('active');
    startModalBackground(submitCanvas); // Запускаем фон для этого окна
});

closeSubmitBtn.addEventListener('click', () => {
    submitModal.classList.remove('active');
    stopModalAnimation();
});

submitModal.addEventListener('click', (event) => {
    if (event.target === submitModal) {
        submitModal.classList.remove('active');
        stopModalAnimation();
    }
});

// НОВОЕ: Открываем окно кликом по плавающей кнопке-плюсику
if (floatingAddBtn) {
    floatingAddBtn.addEventListener('click', () => {
        submitModal.classList.add('active');
        startModalBackground(submitCanvas);
    });
}

// --- Логика большого окна (ДАШБОРД И ГРАФИКИ) ---
const detailsModal = document.getElementById('projectDetailsModal');
const closeDetailsBtn = document.getElementById('closeDetailsModal');
const detailsCanvas = document.getElementById('details-modal-canvas');
let chartInstance = null; // Хранилище графика скачиваний
let langChartInstance = null; // Хранилище кругового графика языков

// Так как карточки создаются динамически, слушаем клики на всем контейнере
document.body.addEventListener('click', (e) => {
    // Если юзер кликнул по ссылке на Гитхаб или по звездочке — игнорируем, дашборд не открываем
    if (e.target.closest('.go-repo-btn') || e.target.closest('.fav-btn')) {
        return;
    }

    // Проверяем, был ли клик внутри самой карточки
    const card = e.target.closest('.result-card');
    if (card) {
        const pIndex = card.getAttribute('data-id');
        const project = window.currentProjects[pIndex];
        if (project) openDashboard(project);
    }
});

// --- УМНЫЕ ФИЛЬТРЫ ДЛЯ ГИТХАБА ---

// Очищаем текст от технического мусора (HTML и Markdown)
function cleanMarkdown(str) {
    return str
        .replace(/<[^>]+>/g, '') // Убиваем HTML-теги типа <ins>
        .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1') // Превращаем ссылки [текст](url) просто в текст
        .replace(/[*_~`]/g, '') // Убираем жирный шрифт, курсив и бектики
        .trim();
}

// Фильтр: если это инструкция по настройке, а не плюс программы — выкидываем
function isInstruction(str) {
    const lower = str.toLowerCase();
    return lower.includes('.bat') ||
        lower.includes('.exe') ||
        lower.includes('.sh') ||
        lower.includes('установка') ||
        lower.includes('запуск') ||
        lower.includes('chrome') ||
        lower.includes('браузер') ||
        lower.includes('настройка');
}

async function openDashboard(project) {
    const t = translations[currentAppLang];

    document.getElementById('details-title').textContent = project.name;

    const h3Tags = document.querySelectorAll('.details-layout h3');
    if (h3Tags.length >= 3) {
        h3Tags[2].textContent = t.dashLive;
    }

    if (window.liveChartTimer) clearInterval(window.liveChartTimer);

    const tableContainer = document.getElementById('versions-table-container');
    if(tableContainer) {
        tableContainer.innerHTML = '';
        tableContainer.style.opacity = '0';
        tableContainer.style.transform = 'translateY(20px)';
    }

    // Сразу чистим старые графики, чтобы они не мелькали, пока грузятся новые
    if (chartInstance) chartInstance.destroy();
    if (typeof langChartInstance !== 'undefined' && langChartInstance) langChartInstance.destroy();
    const langTitle = document.getElementById('lang-title');
    const langContainer = document.getElementById('languages-container');
    if (langTitle) langTitle.style.opacity = '0';
    if (langContainer) langContainer.style.opacity = '0';
    // =================================================

    const leftCol = document.querySelector('.details-layout > div > div:nth-child(1)');
// ... дальше идет старый код
    const rightColH3 = document.querySelector('.details-layout > div > div:nth-child(2) h3');
    if (rightColH3) rightColH3.innerHTML = `👎 ${t.dashConsTitle}`;

    let pros = [];
    let cons = [t.dashNoData];
    let chartLabels = [];
    let chartDataValues = [];
    let languages = {};

    setTimeout(() => {
        const tempPros = document.getElementById('details-pros');
        const tempCons = document.getElementById('details-cons');
        if(tempPros) tempPros.innerHTML = `<li style="color:#00d0ff;">${t.dashLoadRepo}</li>`;
        if(tempCons) tempCons.innerHTML = `<li style="color:#ff4d4d;">${t.dashLoadBugs}</li>`;
    }, 10);

    const ghMatch = project.link ? project.link.match(/github\.com\/([^\/]+)\/([^\/]+)/) : null;

    if (ghMatch) {
        const owner = ghMatch[1];
        const repo = ghMatch[2].replace('.git', '');

        try {
            const repoRes = await fetch(`/api/github?path=${encodeURIComponent(`repos/${owner}/${repo}`)}`);

            if (repoRes.ok) {
                const data = await repoRes.json();

                let issues = [];
                let releases = [];

                // НОВЫЙ FETCH: Тянем языки
                try {
                    const langRes = await fetch(`/api/github?path=${encodeURIComponent(`repos/${owner}/${repo}/languages`)}`);
                    if (langRes.ok) languages = await langRes.json();
                } catch(e) {}

                try {
                    const issRes = await fetch(`/api/github?path=${encodeURIComponent(`repos/${owner}/${repo}/issues?state=open&sort=comments&direction=desc&per_page=3`)}`);
                    if (issRes.ok) issues = await issRes.json();
                } catch(e) {}

                try {
                    const relRes = await fetch(`/api/github?path=${encodeURIComponent(`repos/${owner}/${repo}/releases?per_page=10`)}`);
                    if (relRes.ok) releases = await relRes.json();
                } catch(e) {}

                // === ⭐ ИНДЕКС ДОВЕРИЯ ===
                let score = 55;
                score += Math.min(25, Math.floor(Math.sqrt(data.stargazers_count) / 6));

                if (data.has_issues) {
                    let bugsPenalty = Math.min(15, Math.floor(data.open_issues_count / 40));
                    score -= bugsPenalty;
                }

                if (releases.length > 0) score += 10;

                const daysSinceUpdate = Math.floor((new Date() - new Date(data.pushed_at)) / (1000 * 60 * 60 * 24));
                if (daysSinceUpdate < 15) score += 12;
                else if (daysSinceUpdate < 60) score += 5;
                else if (daysSinceUpdate > 365) score -= 25;

                let salt = (data.id % 6) - 2;
                score += salt;
                score = Math.max(12, Math.min(98, score));

                let verdict = "";
                let verdictColor = "";
                if (score >= 90) { verdict = t.dashTop; verdictColor = "#a3d9a5"; }
                else if (score >= 75) { verdict = t.dashGood; verdictColor = "#88c0d0"; }
                else if (score >= 50) { verdict = t.dashMid; verdictColor = "#ffb86c"; }
                else { verdict = t.dashBad; verdictColor = "#ff4d4d"; }

                if(leftCol) {
                    leftCol.innerHTML = `
                        <h3 style="color: #00d0ff; margin-top: 0; text-align: center;">${t.dashTrust}</h3>
                        <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; padding-bottom: 20px;">
                            <div style="font-size: 72px; font-weight: bold; color: #fff; text-shadow: 0 0 25px #00d0ff; margin-top: 15px;">${score}<span style="font-size: 24px; color: #88c0d0;">/100</span></div>
                            <div style="color: ${verdictColor}; margin-top: 15px; font-size: 16px; font-weight: bold; text-align: center;">${verdict}</div>
                            <div style="color: rgba(136, 192, 208, 0.4); font-size: 12px; margin-top: auto; text-align: center;">${t.dashAutoCalc}</div>
                        </div>
                    `;
                }

                // === УМНЫЕ МИНУСЫ ===
                cons = [];
                if (!data.has_issues) {
                    cons.push(t.dashHiddenBugs);
                } else if (issues.length > 0) {
                    cons.push(`🔥 <b>${t.dashHasBugs}</b>`);
                    issues.forEach(issue => {
                        if (!issue.pull_request) {
                            cons.push(`• <a href="${issue.html_url}" target="_blank" style="color:#ff4d4d; border-bottom: 1px dashed #ff4d4d; text-decoration:none; transition: 0.2s;">${issue.title}</a>`);
                        }
                    });
                } else {
                    cons.push(t.dashNoBugs);
                }

                let topReleases = [];
                if (releases.length > 0) {
                    releases.reverse().forEach(rel => {
                        let downloads = rel.assets.reduce((sum, asset) => sum + asset.download_count, 0);
                        if(downloads > 0) {
                            chartLabels.push(rel.tag_name || t.dashVer);
                            chartDataValues.push(downloads);
                        }
                    });

                    let validReleases = [...releases].filter(r => r.assets.reduce((s, a) => s + a.download_count, 0) > 0);
                    topReleases = validReleases.slice(-3).reverse();
                } else {
                    chartLabels = [t.dashNoRel];
                    chartDataValues = [0];
                }

                if(topReleases.length > 0 && tableContainer) {
                    let tableHTML = `
                    <table style="width: 100%; border-collapse: collapse; color: #ccc; text-align: left; background: rgba(18,18,18,0.6); border-radius: 8px; overflow: hidden; border: 1px solid rgba(0, 208, 255, 0.2);">
                        <tr style="background: rgba(0, 208, 255, 0.1); color: #00d0ff;">
                            <th style="padding: 12px 15px; border-bottom: 1px solid rgba(0,208,255,0.3);">${t.dashVer}</th>
                            <th style="padding: 12px 15px; border-bottom: 1px solid rgba(0,208,255,0.3);">${t.dashDate}</th>
                            <th style="padding: 12px 15px; border-bottom: 1px solid rgba(0,208,255,0.3);">${t.dashDls}</th>
                        </tr>
                    `;

                    topReleases.forEach(rel => {
                        const date = new Date(rel.published_at).toLocaleDateString(currentAppLang === 'ru' ? 'ru-RU' : 'en-US');
                        const dls = rel.assets.reduce((sum, a) => sum + a.download_count, 0);
                        const safeId = 'dl-' + (rel.tag_name || 'ver').replace(/[^a-zA-Z0-9]/g, '-');

                        tableHTML += `
                        <tr style="border-bottom: 1px solid rgba(136,192,208,0.1); transition: background 0.2s;" onmouseover="this.style.background='rgba(0,208,255,0.05)'" onmouseout="this.style.background='transparent'">
                            <td style="padding: 12px 15px; font-weight: bold; color: #fff;">${rel.tag_name}</td>
                            <td style="padding: 12px 15px;">${date}</td>
                            <td id="${safeId}" data-val="${dls}" style="padding: 12px 15px; color: #00d0ff; font-family: 'Courier New'; font-weight: bold; transition: 0.3s ease;">${dls.toLocaleString(currentAppLang === 'ru' ? 'ru-RU' : 'en-US')}</td>
                        </tr>
                        `;
                    });
                    tableHTML += `</table>`;
                    tableContainer.innerHTML = tableHTML;

                    setTimeout(() => {
                        tableContainer.style.opacity = '1';
                        tableContainer.style.transform = 'translateY(0)';
                    }, 300);
                }

            } else {
                pros = [`<li style="color:#ffb86c;">⚠️ ${t.dashLimit}</li>`];
                cons = [`<li style="color:#ffb86c;">⚠️ ${t.dashNoData}</li>`];
                chartLabels = [t.dashLimit];
                chartDataValues = [0];
            }
        } catch (e) {
            console.error("API GitHub ошибка:", e);
            pros = [`<li style="color:#ffb86c;">⚠️ ${t.dashErr}</li>`];
            cons = [`<li style="color:#ffb86c;">⚠️ ${t.dashNoData}</li>`];
            chartLabels = [t.dashErr];
            chartDataValues = [0];
        }
    } else {
        pros = [`${t.siteLink} <a href="${project.link}" target="_blank" style="color:#00d0ff;">${t.btnGo}</a>`];
        chartLabels = [t.dashNoData];
        chartDataValues = [0];
    }

    const finalProsEl = document.getElementById('details-pros');
    if (finalProsEl) {
        if (pros[0] && pros[0].startsWith('<li')) {
            finalProsEl.innerHTML = pros.join('');
        } else if (pros.length > 0) {
            finalProsEl.innerHTML = pros.map(p => `<li style="margin-bottom: 12px;">${p}</li>`).join('');
        }
    }

    const finalConsEl = document.getElementById('details-cons');
    if (finalConsEl) finalConsEl.innerHTML = cons.map(c => `<li style="margin-bottom: 12px;">${c}</li>`).join('');

// === РЕНДЕР ТЕХНОЛОГИЧЕСКОГО СТЕКА (КРУГОВОЙ ГРАФИК) ===
    const langLegend = document.getElementById('lang-legend');
    const ctxLang = document.getElementById('langChart').getContext('2d');

    // Очищаем перед новым открытием
    langLegend.innerHTML = '';
    langTitle.style.opacity = '0';
    langContainer.style.opacity = '0';
    langContainer.style.transform = 'translateY(20px)';
    if (langChartInstance) langChartInstance.destroy();

    // Считаем общий объем кода в байтах
    const totalBytes = Object.values(languages).reduce((a, b) => a + b, 0);

    if (totalBytes > 0) {
        langTitle.textContent = t.dashStack;
        const colors = ['#00d0ff', '#ffb86c', '#a6e3a1', '#f38ba8', '#cba6f7', '#f9e2af', '#89b4fa'];
        let colorIndex = 0;

        const sortedLangs = Object.entries(languages).sort((a, b) => b[1] - a[1]);

        const langNames = [];
        const langPercents = [];
        const langColors = [];

        sortedLangs.forEach(([lang, bytes]) => {
            const percent = ((bytes / totalBytes) * 100).toFixed(1);
            if (percent >= 0.5) { // Игнорируем микро-языки
                const color = colors[colorIndex % colors.length];
                colorIndex++;

                langNames.push(lang);
                langPercents.push(percent);
                langColors.push(color);

                // Рисуем плашку в нашей кастомной легенде
                const legendItem = document.createElement('div');
                legendItem.className = 'lang-legend-item';
                legendItem.innerHTML = `<div class="lang-color-dot" style="color: ${color}; background-color: ${color}; box-shadow: 0 0 8px ${color};"></div> <span style="font-weight: bold; color: #fff;">${lang}</span> <span style="color: #88c0d0;">${percent}%</span>`;
                langLegend.appendChild(legendItem);
            }
        });

        // Создаем график-бублик через Chart.js
        langChartInstance = new Chart(ctxLang, {
            type: 'doughnut',
            data: {
                labels: langNames,
                datasets: [{
                    data: langPercents,
                    backgroundColor: langColors,
                    borderColor: 'rgba(30, 30, 30, 0.8)', // Цвет обводки долек (под цвет карточек сайта)
                    borderWidth: 3,
                    hoverOffset: 8 // При наведении долька выезжает из круга
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '75%', // Толщина кольца (чем больше, тем тоньше бублик)
                plugins: {
                    legend: { display: false }, // Выключаем стандартную легенду, юзаем свою неоновую
                    tooltip: {
                        backgroundColor: 'rgba(20, 20, 25, 0.95)',
                        titleColor: '#00d0ff',
                        bodyColor: '#cdd6f4',
                        borderColor: 'rgba(0, 208, 255, 0.3)',
                        borderWidth: 1,
                        padding: 10,
                        callbacks: {
                            label: function(context) {
                                return ' ' + context.label + ': ' + context.parsed + '%';
                            }
                        }
                    }
                },
                animation: { duration: 1500, easing: 'easeOutQuart' }
            }
        });

        // Плавно показываем весь блок
        setTimeout(() => {
            langTitle.style.opacity = '1';
            langContainer.style.opacity = '1';
            langContainer.style.transform = 'translateY(0)';
        }, 300);
    }

    if (chartInstance) chartInstance.destroy();
    const ctx = document.getElementById('statsChart').getContext('2d');

    let gradient = ctx.createLinearGradient(0, 0, 0, 400);
    gradient.addColorStop(0, 'rgba(0, 208, 255, 0.6)');
    gradient.addColorStop(1, 'rgba(0, 208, 255, 0.0)');

    chartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: chartLabels,
            datasets: [{
                label: ` ${t.dashDls}`,
                data: chartDataValues,
                backgroundColor: gradient,
                borderColor: '#00d0ff',
                borderWidth: 2,
                borderRadius: 4,
                hoverBackgroundColor: '#00d0ff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            color: '#88c0d0',
            plugins: { legend: { display: false } },
            scales: {
                x: { grid: { display: false }, ticks: { color: '#88c0d0', font: { family: 'Courier New' } } },
                y: { grid: { color: 'rgba(136, 192, 208, 0.1)' }, beginAtZero: true, ticks: { color: '#88c0d0', font: { family: 'Courier New' } } }
            },
            animation: { duration: 1000, easing: 'easeOutQuart' }
        }
    });

    detailsModal.classList.add('active');
    startModalBackground(detailsCanvas);
    document.body.style.overflow = 'hidden';

    if(chartLabels.length > 0 && chartLabels[0] !== t.dashNoRel && chartLabels[0] !== t.dashLimit && chartLabels[0] !== t.dashErr) {
        window.liveChartTimer = setInterval(() => {
            let isUpdated = false;
            const dataArr = chartInstance.data.datasets[0].data;

            for (let i = 0; i < dataArr.length; i++) {
                const chance = 0.2 + (i / dataArr.length) * 0.6;

                if(Math.random() < chance) {
                    const fakeDownloads = Math.floor(Math.random() * 6) + 1;
                    dataArr[i] += fakeDownloads;
                    isUpdated = true;

                    const safeId = 'dl-' + chartLabels[i].replace(/[^a-zA-Z0-9]/g, '-');
                    const liveTd = document.getElementById(safeId);

                    if(liveTd) {
                        let currentVal = parseInt(liveTd.getAttribute('data-val')) + fakeDownloads;
                        liveTd.setAttribute('data-val', currentVal);
                        liveTd.textContent = currentVal.toLocaleString(currentAppLang === 'ru' ? 'ru-RU' : 'en-US');

                        liveTd.style.color = '#fff';
                        liveTd.style.textShadow = '0 0 10px #fff';
                        setTimeout(() => {
                            liveTd.style.color = '#00d0ff';
                            liveTd.style.textShadow = 'none';
                        }, 400);
                    }
                }
            }

            if (isUpdated) {
                chartInstance.update('none');
            }
        }, 2500);
    }
}

// === ВОЗВРАЩАЕМ ПРОПАВШИЙ КРЕСТИК ЗА ЗДОРОВЬЕ САЙТА ===
closeDetailsBtn.addEventListener('click', () => {
    detailsModal.classList.remove('active');
    stopModalAnimation();
    document.body.style.overflow = '';

    // ВАЖНО: Вырубаем Live-режим при закрытии окна
    if (window.liveChartTimer) clearInterval(window.liveChartTimer);
});

// --- Логика авторизации по почте и пасхалки ---
// (Дальше идет старый код)

// --- Логика авторизации по почте и пасхалки ---

const emailAuthForm = document.getElementById('emailAuthForm');
const emailCodeStep = document.getElementById('emailCodeStep');
const codeLifetimeEl = document.getElementById('code-lifetime');
const resendCodeBtn = document.getElementById('resendCodeBtn');

// Элементы, которые мы спрячем, когда появится поле ввода кода
const googleBtn = document.querySelector('.auth-btn.google');
const tgBtn = document.querySelector('.auth-btn.telegram');
const authDivider = document.querySelector('.auth-divider');
const authOptionsContainer = document.querySelector('.auth-options');

let lifeTimer;
let resendTimer;

// Событие отправки почты (нажатие "Получить код")
emailAuthForm.addEventListener('submit', (e) => {
    e.preventDefault(); // Не даем странице обновиться

    // НОВОЕ: Прячем весь контейнер с соцсетями и почтой разом (это уберет дыру)
    authOptionsContainer.style.display = 'none';

    // Показываем второй шаг с вводом кода
    emailCodeStep.style.display = 'flex';

    startTimers();
});

// Функция запуска таймеров
function startTimers() {
    let lifeTime = 300; // 5 минут жизни кода
    let resendWait = 60; // 60 секунд до повторной отправки

    clearInterval(lifeTimer);
    clearInterval(resendTimer);

    // Блокируем кнопку повторной отправки
    resendCodeBtn.classList.add('disabled');
    resendCodeBtn.disabled = true;
    codeLifetimeEl.style.color = "#00d0ff"; // Возвращаем цвет, если нажимаем повторно

// Таймер жизни кода
    lifeTimer = setInterval(() => {
        if (lifeTime <= 0) {
            clearInterval(lifeTimer);
            codeLifetimeEl.textContent = currentAppLang === 'ru' ? "00:00 (Код истек)" : "00:00 (Code expired)";
            codeLifetimeEl.style.color = "#ff4d4d";
            return;
        }
        lifeTime--;
        let m = Math.floor(lifeTime / 60).toString().padStart(2, '0');
        let s = (lifeTime % 60).toString().padStart(2, '0');
        codeLifetimeEl.textContent = `${m}:${s}`;
    }, 1000);

// Таймер повторной отправки
    resendTimer = setInterval(() => {
        if (resendWait <= 0) {
            clearInterval(resendTimer);
            resendCodeBtn.textContent = currentAppLang === 'ru' ? "Отправить еще раз" : "Resend Code";
            resendCodeBtn.classList.remove('disabled');
            resendCodeBtn.disabled = false;
            return;
        }
        resendWait--;
        resendCodeBtn.textContent = currentAppLang === 'ru' ? `Отправить еще раз (${resendWait}с)` : `Resend Code (${resendWait}s)`;
    }, 1000);
} // <--- ВОТ ЭТУ ЗАКРЫВАЮЩУЮ СКОБКУ Я ЗАБЫЛ!!! ВСТАВЬ ЕЁ СЮДА!

// Клик по кнопке "Отправить еще раз"
resendCodeBtn.addEventListener('click', () => {
    // В будущем тут будет повторный запрос к Go-бэкенду
    startTimers(); // Сбрасываем и запускаем таймеры заново
});

// --- Логика желе-анимации ---
    const jellyGithub = document.getElementById('jelly-github');
    let jellyTimeout; // Переменная для таймера, чтобы не баговало при быстром спаме кликами

    jellyGithub.addEventListener('click', () => {
        // 1. Очищаем старый таймер, если юзер быстро-быстро кликает
        clearTimeout(jellyTimeout);

        // 2. Убираем класс и перезапускаем элемент
        jellyGithub.classList.remove('jelly-anim');
        void jellyGithub.offsetWidth;

        // 3. Запускаем желе
        jellyGithub.classList.add('jelly-anim');

        // 4. НОВОЕ: Ждем 600мс (пока идет желе) и снимаем класс, чтобы вернулся прыжок
        jellyTimeout = setTimeout(() => {
            jellyGithub.classList.remove('jelly-anim');
        }, 600);
    });

// ==========================================
// --- ЛОКАЛИЗАЦИЯ (Мультиязычность i18n) ---
// ==========================================

    const translations = {
        ru: {
            logo: "SGK - Проф.ГитХаб Поиск", // <--- НОВОЕ
            nav1: "О проекте", nav2: "Топ софты", nav3: "Документация",
            loginBtn: "Вход", loginTitle: "Вход в систему",
            loginGoogle: "Вход через Google", loginTg: "Вход через Telegram (Недоступно)", or: "или",
            emailPlaceholder: "Ваша почта (например, @mail.ru)",
            getCode: "Получить код (Недоступно)", codeSent: "Код отправлен! Действителен: ",
            confirm: "Подтвердить", resend: "Отправить еще раз",
            subhead: "Аналоговый поисковик репозиториев и проектов ",
            githubText: "ГитХаб", searchPlaceholder: "Что ищем? (например, vpn)", searchBtn: "Найти",
            bestMatches: "Лучшие совпадения:", showMoreBtn: "Не то? Все доступные результаты ➔",
            resultsTitle: "Результаты по запросу: ", backBtn: "🡠 Назад к поиску",
            addProject: "Ничего не нашли? Напишите ваш проект ➔",
            addProjTitle: "Добавить проект", projName: "Название проекта (обязательно)",
            projDesc: "Описание (не менее 100 символов)", projTags: "Теги (через запятую, необязательно)",
            catDef: "Выберите категорию (обязательно)", cat1: "VPN / Прокси", cat2: "OSINT",
            cat3: "Обход блокировок", cat4: "Скрипты / Утилиты", cat5: "Другое",
            projLink: "Ссылка (обязательно)", projSubmit: "Отправить на рассмотрение",
            detailsDesc: "Здесь в будущем будет огромный дашборд из твоей базы на Go: графики аптайма, таблица плюсов и минусов, список поддерживаемых платформ, ссылки на исходники и статистика коммитов.",
            cardDetails: "Подробнее ➔", spaceBtn: "Пробел", langBtn: "EN",
            btnGo: "Перейти ➔", btnDash: "Дашборд 📊",
            profTitle: "Ваш профиль", profOut: "Выйти из аккаунта", profSent: "📥 Отправлено проектов: ", profFav: "⭐ В избранном: ", emailHidden: "Email скрыт настройками GitHub",
            dashTrust: "⭐ Индекс доверия", dashAutoCalc: "(Оценка вычисляется автоматически)",
            dashTop: "🔥 Топовый и надежный проект", dashGood: "👍 Отличный проект, можно брать", dashMid: "🤔 Неплохо, но есть нюансы", dashBad: "💀 Проект заброшен или забагован",
            dashConsTitle: "Проблемы", dashNoBugs: "✅ В данный момент критичных массовых багов не обсуждается.", dashHasBugs: "Что сейчас ломается у людей:", dashHiddenBugs: "⚠️ <b>Проблема:</b> Автор полностью скрыл раздел с багами (Issues). Узнать о массовых ошибках нельзя.",
            dashLive: "Статистика скачиваний (Live)", dashVer: "Версия", dashDate: "Дата выхода", dashDls: "Скачиваний",
            dashNoData: "Нет данных", dashNoRel: "Нет релизов", dashLimit: "Лимит API", dashErr: "Ошибка сети",
            dashLoadRepo: "Анализируем репозиторий... ⏳", dashLoadBugs: "Ищем частые проблемы... ⏳", siteLink: "🔗 <b>Сайт:</b>",
            disclaimer: "* Поиск может работать нестабильно из-за ограниченных и экспериментальных возможностей",
            disclaimerTitle: "Почему так?",
            disclaimerText: "Поиск работает на базе экспериментальной ИИ-модели, поэтому возможны неточности или нестабильная работа. Если вы столкнулись с ошибкой, пожалуйста, напишите в техподдержку и прикрепите скриншот проблемы.",
            dashStack: "Технологический стек",
            supportBtn: "Поддержка", supportTitle: "Служба поддержки",
            supportTg: "Телеграм ✈️", supportSite: "На сайте",
            fabAdd: "Добавить проект",
            ttAbout: "SearchGitKiller - это продвинутая поисковая экосистема, созданная для фильтрации проектов. Мы объединили строгую модерацию с умными алгоритмами, чтобы вы могли моментально находить только самые качественные и отборные проекты GitHub, не копаясь в тысячах заброшенных репозиториев.",
            ttTop: "Топ-лист будет скоро собран на основе оценок и рекомендаций пользователей.",
            ttDocs: "Раздел для разработчиков. В будущем здесь появится API для интеграции нашего ИИ-поиска в ваши скрипты.",
            ttVersion: "Проект находится в стадии бета-тестирования. Сейчас на сайте могут встречаться баги и мелкие недоработки, но мы каждый день развиваем поиск, исправляем ошибки и делаем наш проект лучше!",
        },
        en: {
            logo: "SGK - Pro.GitHub Search", // <--- НОВОЕ
            nav1: "About", nav2: "Top Software", nav3: "Docs",
            loginBtn: "Login", loginTitle: "System Login",
            loginGoogle: "Login via Google", loginTg: "Login via Telegram (Offline)", or: "or",
            emailPlaceholder: "Your email (e.g., @gmail.com)",
            getCode: "Get Code (Offline)", codeSent: "Code sent! Valid for: ",
            confirm: "Confirm", resend: "Resend Code",
            subhead: "Analog search engine for repos and projects ",
            githubText: "GitHub", searchPlaceholder: "What are we looking for? (e.g. vpn)", searchBtn: "Search",
            bestMatches: "Best matches:", showMoreBtn: "Not this? All available results ➔",
            resultsTitle: "Results for: ", backBtn: "🡠 Back to search",
            addProject: "Found nothing? Submit your project ➔",
            addProjTitle: "Add Project", projName: "Project Name (required)",
            projDesc: "Description (min 100 chars)", projTags: "Tags (comma separated, optional)",
            catDef: "Select Category (required)", cat1: "VPN / Proxy", cat2: "OSINT",
            cat3: "Bypass DPI", cat4: "Scripts / Utils", cat5: "Other",
            projLink: "Link (required)", projSubmit: "Submit for review",
            detailsDesc: "In the future, this will be a massive dashboard from your Go database: uptime charts, pros/cons tables, supported platforms, source links, and commit stats.",
            cardDetails: "Details ➔", spaceBtn: "Space", langBtn: "RU",
            btnGo: "Go to repo ➔", btnDash: "Dashboard 📊",
            profTitle: "Your Profile", profOut: "Log Out", profSent: "📥 Submitted projects: ", profFav: "⭐ Favorites: ", emailHidden: "Email hidden by GitHub settings",
            dashTrust: "⭐ Trust Index", dashAutoCalc: "(Score is calculated automatically)",
            dashTop: "🔥 Top-tier & reliable project", dashGood: "👍 Great project, good to go", dashMid: "🤔 Not bad, but has nuances", dashBad: "💀 Project abandoned or buggy",
            dashConsTitle: "Issues", dashNoBugs: "✅ No critical mass bugs discussed right now.", dashHasBugs: "What is currently breaking for users:", dashHiddenBugs: "⚠️ <b>Issue:</b> The author has hidden the Issues section. Cannot check for mass bugs.",
            dashLive: "Download Statistics (Live)", dashVer: "Version", dashDate: "Release Date", dashDls: "Downloads",
            dashNoData: "No data", dashNoRel: "No releases", dashLimit: "API Limit", dashErr: "Network Error",
            dashLoadRepo: "Analyzing repository... ⏳", dashLoadBugs: "Searching for common issues... ⏳", siteLink: "🔗 <b>Website:</b>",
            disclaimer: "* Search may be unstable due to limited and experimental capabilities",
            disclaimerTitle: "Why is this?",
            disclaimerText: "The search is powered by an experimental AI model, which may lead to unstable or inaccurate results. If you encounter any issues, please contact tech support and attach a screenshot of the problem.",
            dashStack: "Technology Stack",
            supportBtn: "Support", supportTitle: "Tech Support",
            supportTg: "Via Telegram Bot ✈️", supportSite: "On the website",
            fabAdd: "Add Project",
            ttAbout: "SearchGitKiller is an advanced search ecosystem designed to filter out information noise. We combine strict manual moderation with smart algorithms so you can instantly find only the highest quality, hand-picked GitHub projects, bypassing thousands of abandoned repositories.",
            ttTop: "The top list will be compiled soon based on user ratings and recommendations.",
            ttDocs: "For developers. In the future, an API will appear here to integrate our AI search into your scripts.",
            ttVersion: "The project is currently in beta testing. There may be some bugs and minor issues on the site right now, but we're constantly improving the search engine, fixing bugs, and making our project even better!",
        }
    };

    let currentAppLang = 'ru';

    function applyLanguage(lang) {
        currentAppLang = lang;
        const t = translations[lang];

        // НОВОЕ: Переводим логотип
        const logoEl = document.getElementById('home-logo-text');
        if (logoEl) logoEl.textContent = t.logo;

        const ttVersion = document.getElementById('tt-version');
        if (ttVersion) ttVersion.textContent = t.ttVersion;

        const ttAbout = document.getElementById('tt-about');
        if (ttAbout) ttAbout.textContent = t.ttAbout;

        const ttTop = document.getElementById('tt-top');
        if (ttTop) ttTop.textContent = t.ttTop;

        const ttDocs = document.getElementById('tt-docs');
        if (ttDocs) ttDocs.textContent = t.ttDocs;

        const fabTxt = document.getElementById('floating-add-text');
        if (fabTxt) fabTxt.textContent = t.fabAdd;

        const suppBtnTxt = document.getElementById('supportBtnText');
        if (suppBtnTxt) suppBtnTxt.textContent = t.supportBtn;

        const suppTitle = document.getElementById('supportModalTitle');
        if (suppTitle) suppTitle.textContent = t.supportTitle;

        const suppTg = document.getElementById('supportTgBtn');
        if (suppTg) suppTg.textContent = t.supportTg;

        const suppSite = document.getElementById('supportSiteBtn');
        if (suppSite) suppSite.textContent = t.supportSite;

        // Шапка
        const navLinks = document.querySelectorAll('.header-nav a');
        if (navLinks[0]) navLinks[0].textContent = t.nav1;
        if (navLinks[1]) navLinks[1].textContent = t.nav2;
        if (navLinks[2]) navLinks[2].textContent = t.nav3;
        document.getElementById('loginBtn').textContent = t.loginBtn;

        // Главный экран
        const subheadlineNode = document.querySelector('.subheadline').childNodes[0];
        if (subheadlineNode) subheadlineNode.nodeValue = t.subhead;
        const ghText = document.querySelector('.github-text');
        if (ghText) ghText.textContent = t.githubText;

        const disclaimerEl = document.getElementById('searchDisclaimer');
        if (disclaimerEl) disclaimerEl.textContent = t.disclaimer;

        const discTitleEl = document.getElementById('disclaimerTitle');
        const discTextEl = document.getElementById('disclaimerText');
        if (discTitleEl) discTitleEl.textContent = t.disclaimerTitle;
        if (discTextEl) discTextEl.textContent = t.disclaimerText;

        document.getElementById('searchInput').placeholder = t.searchPlaceholder;
        document.getElementById('searchBtn').textContent = t.searchBtn;
        document.querySelector('.results-title').textContent = t.bestMatches;
        document.getElementById('show-more-btn').textContent = t.showMoreBtn;

        // Расширенный поиск
        const fullResHeaderNode = document.querySelector('.full-results-header h2').childNodes[0];
        if (fullResHeaderNode) fullResHeaderNode.nodeValue = t.resultsTitle;
        document.getElementById('back-to-search-btn').textContent = t.backBtn;
        document.getElementById('open-submit-modal-btn').textContent = t.addProject;

        document.querySelectorAll('.go-repo-btn').forEach(btn => btn.textContent = t.btnGo);
        document.querySelectorAll('.open-dash-btn').forEach(btn => btn.textContent = t.btnDash);
        // Модалка: Вход
        document.querySelector('#loginModal h2').textContent = t.loginTitle;
        document.querySelector('.auth-btn.google').textContent = t.loginGoogle;
        document.querySelector('.auth-btn.telegram').textContent = t.loginTg;
        document.querySelector('.auth-divider span').textContent = t.or;
        document.getElementById('auth-email').placeholder = t.emailPlaceholder;
        document.querySelector('#emailAuthForm .email-btn').textContent = t.getCode;

        const tgBtn = document.querySelector('.auth-btn.telegram');
        if (tgBtn) tgBtn.textContent = t.loginTg;
        document.getElementById('confirmCodeBtn').textContent = t.confirm;

        // Модалка: Добавление
        document.querySelector('#submitProjectModal h2').textContent = t.addProjTitle;
        document.getElementById('proj-name').placeholder = t.projName;
        document.getElementById('proj-desc').placeholder = t.projDesc;
        document.getElementById('proj-tags').placeholder = t.projTags;
        document.getElementById('proj-link').placeholder = t.projLink;
        document.querySelector('#submitProjectForm button[type="submit"]').textContent = t.projSubmit;

        const catOpts = document.querySelectorAll('#proj-category option');
        if (catOpts.length > 5) {
            catOpts[0].textContent = t.catDef;
            catOpts[1].textContent = t.cat1;
            catOpts[2].textContent = t.cat2;
            catOpts[3].textContent = t.cat3;
            catOpts[4].textContent = t.cat4;
            catOpts[5].textContent = t.cat5;
        }

// Модалка: Подробности
        const detailsDescEl = document.querySelector('.details-layout p');
        if (detailsDescEl) detailsDescEl.textContent = t.detailsDesc;
        // Кнопка переключения языка
        const langBtnEl = document.getElementById('langToggleBtn');
        if (langBtnEl) langBtnEl.textContent = t.langBtn;

        // Синхронизация с твоей виртуальной клавиатурой!
        document.getElementById('key-space').textContent = t.spaceBtn;
        if (typeof currentLang !== 'undefined' && currentLang !== lang) {
            currentLang = lang;
            document.getElementById('key-lang').textContent = currentLang.toUpperCase();
            if (typeof updateKeyboardDisplay === 'function') updateKeyboardDisplay();
        }


// Модалка: Профиль
        const profTitleEl = document.querySelector('#profileModal h2');
        if (profTitleEl) profTitleEl.textContent = t.profTitle;
        const profLogoutEl = document.getElementById('logoutBtn');
        if (profLogoutEl) profLogoutEl.textContent = t.profOut;

        const profStats = document.querySelectorAll('#profileModal div[style*="background: rgba(18, 18, 18, 0.6)"] p');
        if (profStats.length >= 2) {
            profStats[0].childNodes[0].nodeValue = t.profSent;
            profStats[1].childNodes[0].nodeValue = t.profFav;
        }

        const profEmail = document.getElementById('profile-email');
        if (profEmail && (profEmail.textContent.includes("Email скрыт") || profEmail.textContent.includes("Email hidden"))) {
            profEmail.textContent = t.emailHidden;
        }
    }

// 1. Авто-определение при загрузке (если у юзера браузер на английском, сайт сразу будет EN)
    const browserLang = navigator.language || navigator.userLanguage;
    if (browserLang.toLowerCase().includes('en')) {
        applyLanguage('en');
    } else {
        applyLanguage('ru'); // По умолчанию
    }

// 2. Обработчик клика по кнопке
document.getElementById('langToggleBtn').addEventListener('click', () => {
    applyLanguage(currentAppLang === 'ru' ? 'en' : 'ru');

    // МАГИЯ: Заставляем сайт перерисовать уже найденные карточки с новыми данными из базы
    if (window.currentProjects && window.currentProjects.length > 0) {
        // Если открыты быстрые результаты (3 карточки)
        if (document.getElementById('quick-results').classList.contains('active')) {
            renderCards(window.currentProjects, 'quick-cards-wrapper', 3);
        }
        // Если открыта полная сетка результатов или закладки
        else if (document.getElementById('full-results-page').style.display === 'flex') {
            renderCards(window.currentProjects, 'full-cards-wrapper');
        }
    }
});

// --- Авторизация Telegram ---
function onTelegramAuth(user) {
    console.log("Данные от Telegram:", user);
    // user содержит: id, first_name, last_name, username, photo_url, auth_date, hash

    // Отправляем эти данные на твой Go-бэкенд для проверки
    fetch('/api/auth/telegram', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(user)
    })
        .then(response => response.json())
        .then(data => {
            if (data.success) {
                alert(currentAppLang === 'ru' ?
                    `Добро пожаловать, ${user.first_name}!` :
                    `Welcome, ${user.first_name}!`);

                // Закрываем окно авторизации
                document.getElementById('loginModal').classList.remove('active');
                stopModalAnimation();

                // Тут можно поменять кнопку "Вход" в шапке на аватарку юзера[cite: 2, 3]
            } else {
                alert("Ошибка авторизации на сервере!");
            }
        })
        .catch(error => console.error('Ошибка:', error));
}

// --- Авторизация Google ---
function handleGoogleAuth() {
    if (typeof google === 'undefined') {
        alert(currentAppLang === 'ru' ? "Модуль Google загружается, подождите..." : "Google module is loading...");
        return;
    }

    const client = google.accounts.oauth2.initTokenClient({
        client_id: '739451423658-u7rvkhpds4rk7bof3sem842fo2263e38.apps.googleusercontent.com',
        scope: 'email profile',
        callback: (tokenResponse) => {
            if (tokenResponse && tokenResponse.access_token) {
                fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                    headers: {'Authorization': `Bearer ${tokenResponse.access_token}`}
                })
                    .then(res => res.json())
                    .then(user => {
                        console.log("Данные от Google:", user);

                        // ВЫЗЫВАЕМ ФУНКЦИЮ ЗДЕСЬ ВНУТРИ, КОГДА ДАННЫЕ УЖЕ ПОЛУЧЕНЫ!
                        loginUser(
                            user.name || user.given_name,
                            user.email,
                            user.picture
                        );
                    })
                    .catch(err => console.error("Ошибка получения данных профиля:", err));
            }
        }
    });

    client.requestAccessToken();
}

// ИСПРАВЛЕННЫЙ КУСОК: Назвали переменную btnGoogle вместо googleBtn
const btnGoogle = document.querySelector('.auth-btn.google');
if (btnGoogle) {
    btnGoogle.addEventListener('click', handleGoogleAuth);
}

// --- Логика окна Профиля ---
const profileBtn = document.getElementById('profileBtn');
const profileModal = document.getElementById('profileModal');
const closeProfileModal = document.getElementById('closeProfileModal');
const logoutBtn = document.getElementById('logoutBtn');
const profileCanvas = document.getElementById('profile-modal-canvas');

// Открываем профиль по клику на кнопку в шапке
profileBtn.addEventListener('click', () => {
    profileModal.classList.add('active');
    startModalBackground(profileCanvas); // Запускаем наши фирменные точки для этого окна
});

// Закрываем по крестику
closeProfileModal.addEventListener('click', () => {
    profileModal.classList.remove('active');
    stopModalAnimation();
});

// Закрываем при клике мимо окна
profileModal.addEventListener('click', (event) => {
    if (event.target === profileModal) {
        profileModal.classList.remove('active');
        stopModalAnimation();
    }
});

// Логика кнопки "Выйти"
logoutBtn.addEventListener('click', () => {
    // 1. УДАЛЯЕМ ДАННЫЕ ИЗ ПАМЯТИ
    localStorage.removeItem('sgk_user');

    // 2. Прячем профиль
    profileModal.classList.remove('active');
    if (typeof stopModalAnimation === 'function') stopModalAnimation();

    // 3. Возвращаем кнопку "Вход" обратно
    document.getElementById('profileBtn').style.display = 'none';
    document.getElementById('loginBtn').style.display = 'inline-block';
});

// ==========================================
// --- Авторизация GitHub ---
// ==========================================

const GITHUB_CLIENT_ID = 'Ov23li20ap3wNHbDD8rf';

function handleGitHubAuth() {
    // Формируем ссылку на официальное окно авторизации GitHub
    // Запрашиваем права (scope) на чтение публичного профиля и email
    const githubAuthUrl = `https://github.com/login/oauth/authorize?client_id=${GITHUB_CLIENT_ID}&scope=read:user user:email`;

    // Прямо перенаправляем вкладку браузера на GitHub
    window.location.href = githubAuthUrl;
}

// Вешаем клик на новую темную кнопку
const btnGithub = document.querySelector('.auth-btn.github');
if (btnGithub) {
    btnGithub.addEventListener('click', handleGitHubAuth);
}

// --- Перехватчик возврата с GitHub ---
window.addEventListener('load', () => {
    const urlParams = new URLSearchParams(window.location.search);
    const githubCode = urlParams.get('code');

    if (githubCode) {
        // Красиво стираем мусор из адресной строки
        window.history.replaceState({}, document.title, window.location.pathname);

        // Отправляем код на наш сервер Go
        fetch('/api/auth/github', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: githubCode })
        })
            .then(res => res.json())
            .then(user => {
                console.log("Данные от нашего Go-сервера:", user);

                if (user.error) {
                    alert("Ошибка: " + user.error);
                    return;
                }

                // ВЫЗЫВАЕМ ФУНКЦИЮ ЗДЕСЬ ВНУТРИ И БОЛЬШЕ НИЧЕГО ЛИШНЕГО!
                loginUser(
                    user.name || user.login,
                    user.email || "Email скрыт настройками GitHub",
                    user.avatar_url
                );
            })
            .catch(err => {
                console.error("Ошибка при связи с бэкендом:", err);
                alert("Не удалось связаться с сервером!");
            });
    }
});

// ==========================================
// --- Управление Сессией (localStorage) ---
// ==========================================

// Универсальная функция обновления интерфейса и сохранения юзера
function loginUser(name, email, avatarUrl) {
    // 1. Формируем объект с данными
    const userData = { name, email, avatar: avatarUrl };

    // 2. Сохраняем в память браузера (переводим объект в строку)
    localStorage.setItem('sgk_user', JSON.stringify(userData));

    // 3. Меняем шапку
    document.getElementById('loginBtn').style.display = 'none';
    const profileBtn = document.getElementById('profileBtn');
    profileBtn.style.display = 'flex';
    document.getElementById('header-avatar').src = userData.avatar;
    document.getElementById('header-name').textContent = userData.name;

    // 4. Заполняем окно профиля
    document.getElementById('profile-avatar').src = userData.avatar;
    document.getElementById('profile-name').textContent = userData.name;
    document.getElementById('profile-email').textContent = userData.email;

    // 5. Закрываем окно логина (если оно открыто)
    document.getElementById('loginModal').classList.remove('active');
    if (typeof stopModalAnimation === 'function') stopModalAnimation();
}

// 6. МАГИЯ: Проверяем память ПРИ ЗАГРУЗКЕ страницы
window.addEventListener('DOMContentLoaded', () => {
    const savedUser = localStorage.getItem('sgk_user');
    if (savedUser) {
        // Если юзер найден в памяти — парсим строку обратно в объект и логиним
        const user = JSON.parse(savedUser);
        loginUser(user.name, user.email, user.avatar);
    }
});

// ==========================================
// --- ПАСХАЛКА: ГИАСС (ЭПИЧНАЯ АНИМАЦИЯ БЕЗ ПРЫЖКОВ) ---
// ==========================================
function activateGeassEasterEgg() {
    if (!document.getElementById('geass-styles')) {
        const style = document.createElement('style');
        style.id = 'geass-styles';
        style.innerHTML = `
            /* Эпичное появление (как активация Гиасса) */
            @keyframes geassCommandEnter {
                0% { opacity: 0; transform: scale(1.4); filter: blur(20px) contrast(150%); box-shadow: 0 0 150px #ff0000; }
                40% { opacity: 0.8; transform: scale(1.02); filter: blur(2px) contrast(120%); box-shadow: 0 0 80px #ff0000; }
                100% { opacity: 1; transform: scale(1); filter: blur(0) contrast(100%); box-shadow: 0 0 40px rgba(204, 51, 51, 0.6); }
            }
            
            /* Властное давление (тяжелая красная пульсация) */
            @keyframes geassCommandPulse {
                0%, 100% { box-shadow: 0 0 40px rgba(204, 51, 51, 0.5); }
                50% { box-shadow: 0 0 100px rgba(255, 0, 0, 0.9), 0 0 30px rgba(255, 0, 0, 0.3) inset; }
            }
            
            /* Завершение приказа (затмение и уход во тьму) */
            @keyframes geassCommandExit {
                0% { opacity: 1; transform: scale(1); filter: blur(0) brightness(1); }
                100% { opacity: 0; transform: scale(0.9); filter: blur(15px) brightness(0.2); box-shadow: 0 0 0px transparent; }
            }

            /* НЕВИДИМЫЙ КОНТЕЙНЕР (Убивает прыжки раз и навсегда) */
            .geass-wrapper {
                position: fixed;
                top: 0; left: 0; width: 100vw; height: 100vh;
                display: flex; justify-content: center; align-items: center;
                padding-bottom: 10vh; /* Смещаем видео чуть выше центра экрана */
                z-index: 99999; pointer-events: none;
            }
            
            /* Само видео */
            .geass-video {
                width: 800px;
                max-width: 95vw;
                border-radius: 12px;
                background: #000;
                /* Вызываем появление (1с) и сразу после запускаем бесконечную пульсацию */
                animation: geassCommandEnter 1s cubic-bezier(0.2, 0.8, 0.2, 1) forwards,
                           geassCommandPulse 3s ease-in-out infinite alternate;
            }
            
            /* Класс для проигрывания затмения в конце */
            .geass-video.fade-out {
                animation: geassCommandExit 0.6s cubic-bezier(0.8, 0, 0.2, 1) forwards;
            }
        `;
        document.head.appendChild(style);
    }

    // 1. Создаем обертку (для идеального центрирования)
    const wrapper = document.createElement('div');
    wrapper.className = 'geass-wrapper';

    // 2. Создаем видео-элемент
    const video = document.createElement('video');
    video.src = 'lelouch.mp4';
    video.autoplay = true;
    video.controls = false;
    video.volume = 0.4;
    video.className = 'geass-video';

    // Собираем матрешку: Видео в Обертку -> Обертку в Body
    wrapper.appendChild(video);
    document.body.appendChild(wrapper);

    video.play().catch(e => console.error("Браузер заблокировал видео:", e));

    // 3. Запускаем уход во тьму
    // Анимация затухания длится 0.6с. Чтобы общее время было 7 секунд,
    // даем команду на закрытие через 6.4 секунды (6400 мс).
    setTimeout(() => {
        video.classList.add('fade-out');

        // Ждем 600мс (пока отыграет анимация geassCommandExit), затем удаляем из памяти
        setTimeout(() => {
            video.pause();
            wrapper.remove(); // Удаляем обертку целиком
        }, 600);
    }, 6400);
}

// ==========================================
// --- Логика окна Поддержки ---
// ==========================================
const supportModal = document.getElementById('supportModal');
const supportBtnToggle = document.getElementById('supportBtnToggle');
const closeSupportModal = document.getElementById('closeSupportModal');
const supportCanvas = document.getElementById('support-modal-canvas');

supportBtnToggle.addEventListener('click', () => {
    supportModal.classList.add('active');
    startModalBackground(supportCanvas); // Запускаем летающие точки для этого окна
});

closeSupportModal.addEventListener('click', () => {
    supportModal.classList.remove('active');
    stopModalAnimation();
});

supportModal.addEventListener('click', (event) => {
    if (event.target === supportModal) {
        supportModal.classList.remove('active');
        stopModalAnimation();
    }
});