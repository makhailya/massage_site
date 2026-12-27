# Архитектура Warm Serenity 3D

Документ фиксирует фактическую архитектуру сайта на коммите `dab9ace` (раздел 2, аудит SPA-000) и утверждённую в SPA-001 архитектуру 3D-подсистемы (раздел 3). Отклонённые варианты из SPA-000 сохранены в `DECISIONS.md` со статусом `superseded`.

## 1. Инварианты

- Публикация: только GitHub Pages, project subpath `https://makhailya.github.io/massage_site/`.
- Стек: статические HTML/CSS/JS, ES Modules, локальный Three.js, WebGL2, GLSL, Python для сборки и проверок. GSAP на первом этапе не используется.
- Нет backend, платных API, runtime CDN, обязательного Node.js runtime и крупных фреймворков.
- Весь значимый контент и контакты остаются в HTML и работают без JS, WebGL и 3D.
- Цены, контакты, отзывы, фото и факты о мастере не меняются и не выдумываются.
- Один `WebGLRenderer`; отдельный контекст допустим только через новое решение в `DECISIONS.md`.
- Dev-инструменты (Scene Lab, Debug HUD) не попадают в публичный пакет и не подключаются к production `index.html`.

## 2. Аудит текущего состояния (SPA-000)

Ниже — 30 пунктов задания. Ссылки на строки даны по коммиту `dab9ace`.

| № | Вывод | Файлы и участки |
|---:|---|---|
| 1 | Каталоги: корневая статика (`index.html`, `css/`, `js/`, `assets/`), `massage/`, `repair/`, `scripts/`, `tests/`, `.github/workflows/`. `static/`, `app.py`, Docker-файлы — необязательный локальный FastAPI и в публикацию не входят. | `scripts/package_site.py:10-37`, `README.md` |
| 2 | Точки входа: публичная главная `index.html`; `massage/index.html` — legacy-переход; `repair/index.html` — отдельная страница; `404.html`. FastAPI отдаёт `static/index.html`. | `index.html`, `massage/index.html`, `repair/index.html`, `404.html`, `app.py:68-70` |
| 3 | HTML главной: `head` (1–64), skip-link и шапка (66–84), `main` из 8 секций (86–353): hero, services, about, reviews, session, gift, area, contact; два `<dialog>` (265–276, 355–364); footer (366–374). | `index.html` |
| 4 | CSS: один `css/style.css` на 751 строку. Токены (27–39), база (41–68), шапка/меню (82–189), hero (191–289), секции (291–493), breakpoints 22rem / 45.0625rem / 61rem / 71rem (495–532, 726–731), motion (534–565, 733–751), отзывы и диалоги (576–701), сертификат/контакт (703–751). | `css/style.css` |
| 5 | JS: один IIFE `js/warm-serenity.js` (434 строки), без модулей и сборщика; `js/legacy-massage.js` — 4 строки. Логика меню, отзывов, диалогов, видео, reveal и Canvas-пара находятся в одном файле. | `js/warm-serenity.js`, `js/legacy-massage.js` |
| 6 | Анимации: CSS `@keyframes arrive`, `simmer`, `contact-light`; WAAPI-появление `[data-reveal]`; hover-наклон сертификата. Reveal одноразовый: `reveal.unobserve(target)` (255). Обратной связи с прокруткой нет. | `css/style.css:534-565,733-751`, `js/warm-serenity.js:251-279` |
| 7 | Пар: 2D Canvas `.steam` (104×144 mobile, 224×132 desktop), тайловая шумовая текстура 128×128, два слоя «струй», троттлинг 22/30 fps. Это не WebGL и не объёмный пар. | `index.html:94`, `js/warm-serenity.js:281-434`, `css/style.css:198-204` |
| 8 | Canvas используется только для пара; WebGL/Three.js в runtime отсутствуют. | `js/warm-serenity.js:284`, `index.html` |
| 9 | `requestAnimationFrame`: шапка (63–77, только при scroll/resize) и пар (387–413, только пока сцена активна). Общего планировщика кадров нет. | `js/warm-serenity.js` |
| 10 | `IntersectionObserver`: превью видео (245–248), reveal (252–265), свечение контакта (267–272), видимость hero для пара (429–433). При отсутствии IO скрипт выходит на строке 207: меню и диалоги остаются, но превью/reveal/пар не запускаются. | `js/warm-serenity.js:207,245-272,429-433` |
| 11 | `prefers-reduced-motion`: CSS отключает плавный скролл и анимации (534–557, 733–746); JS отключает reveal, пар, автопревью и слушает смену режима (243, 273, 426). Проверено в Chromium: canvas и кнопка паузы скрыты, анимаций 0. | `css/style.css`, `js/warm-serenity.js:6,256,397-403` |
| 12 | Ручная пауза: только пар (`.steam-toggle`, `paused`, класс `.is-still`, 416–420) и превью видео (`.film-toggle`, 239–242). Общей паузы для reveal/CSS-анимаций нет. | `index.html:109,294`, `js/warm-serenity.js:239-242,397-420` |
| 13 | Мобильная навигация: кнопка `aria-expanded`, скрытие по Escape/клику вне/потере фокуса, закрытие после выбора якоря с переносом фокуса на секцию; desktop — обычный flex. | `index.html:73-83`, `js/warm-serenity.js:23-56`, `css/style.css:82-189,516-532` |
| 14 | Отзывы: 5 реальных карточек, горизонтальный scroll-snap, кнопки и стрелки клавиатуры, счётчик позиции, `<dialog>` со скриншотом, zoom и fallback без JS. | `index.html:170-277`, `js/warm-serenity.js:79-165`, `css/style.css:576-701` |
| 15 | Видеовизитка: постер, ленивое превью `data-src` (200 КБ), запуск через IO, пауза, `<dialog>` с `<template>` плеера, закрытие с очисткой `src`. | `index.html:279-297,355-364`, `js/warm-serenity.js:167-249`, `css/style.css:375-453` |
| 16 | Сертификат: статическое изображение JPEG/WebP (312/112 КБ) в рамке; при hover на fine pointer — CSS 3D-наклон и блик. 3D-модели нет. | `index.html:299-317`, `css/style.css:455-462,703-717,741-746` |
| 17 | Контакты: MAX (4 ссылки), Telegram, WhatsApp (обычный и с текстом для сертификата), `tel:+79126005161`, Авито, ссылка на `./repair/`. E-mail и формы на публичной главной нет. | `index.html:82,102,263,306-307,346-350` |
| 18 | SEO: title/description, canonical, Open Graph (1200×630), Twitter, theme-color, favicon, preload шрифтов, alt, width/height, lazy/async, `lang="ru"`, один h1. | `index.html:1-31,88-107,153-158,289,313` |
| 19 | Structured Data: JSON-LD `@graph` из `WebSite` и `Service`; `provider` — `Person` с телефоном; `areaServed` — Балтым и Верхняя Пышма. Валидируется `check_site.py`. | `index.html:32-63`, `scripts/check_site.py:78-87` |
| 20 | Sitemap: 2 URL (главная, `repair/`). `robots.txt` в project subpath не публикуется; `package_site.py` создаёт его только при публикации в корне домена. | `sitemap.xml`, `scripts/package_site.py:114-117`, `SEARCH_CONSOLE_SETUP.md` |
| 21 | Верификация: Google HTML-файл `google77f3108c0e058c36.html`, проверяется сборкой. Yandex-верификации, Метрики и счётчиков нет. | `google77f3108c0e058c36.html`, `scripts/check_site.py:13-15,73-76` |
| 22 | Переходы: `massage/` — JS `location.replace` с сохранением query/hash + обычная ссылка; `repair/` при `--repair-url` заменяется статическим переходом с canonical и сохранением hash. Серверных 301 на Pages нет. | `massage/index.html`, `js/legacy-massage.js`, `scripts/package_site.py:79-111`, `DEPLOYMENT.md` |
| 23 | Python-сборка: `package_site.py` копирует явный allowlist файлов, подменяет абсолютные URL, добавляет robots/переход ремонта; `check_site.py` проверяет ссылки, якоря, изображения, sitemap, canonical, OG, JSON-LD, robots, h1/title/alt/width/height. Минификации, хеширования и оптимизации ресурсов нет. | `scripts/package_site.py`, `scripts/check_site.py` |
| 24 | Actions: `check-site.yml` — упаковка и проверки на push/PR; `pages.yml` — упаковка, проверка, upload/deploy только с `main`, path-фильтр по `css/**`, `js/**`, `assets/**`, `scripts/**`, `massage/**`, `repair/**` и корневым файлам. | `.github/workflows/check-site.yml`, `.github/workflows/pages.yml` |
| 25 | Упаковка runtime: только явные списки `COMMON`, `MASSAGE`, `REPAIR`; новый файл без добавления в список не попадёт в артефакт. `check_site.py` не проверял импорты внутри JS и `url()` внутри CSS (исправлено в SPA-002). | `scripts/package_site.py:10-37,68-76`, `scripts/check_site.py` |
| 26 | Тесты: 8 pytest-тестов FastAPI (форма, валидация, rate limit, Telegram) — 8 passed, 1 warning. Автотестов вёрстки, JS и 3D в репозитории нет; baseline выполнен внешним Playwright-скриптом. | `tests/test_app.py`, `docs/PERFORMANCE.md` |
| 27 | Производительность baseline: Lighthouse 13.8 local — mobile 100/100/100/100, LCP 1.5 с, CLS 0, TBT 0; desktop 100/100/100/100, LCP 0.5 с. 60.3 fps в headless Chromium на 1440×900. Детали и ограничения — в `PERFORMANCE.md`. | `docs/PERFORMANCE.md` |
| 28 | Размеры: публичный пакет 4,5 МБ (40 файлов), из них видео 3,0 МБ + 0,2 МБ; главная после полной прокрутки ~533 КБ в Chromium (включая превью 200 КБ). Таблица ресурсов — в `PERFORMANCE.md`. | `docs/PERFORMANCE.md` |
| 29 | Project subpath: runtime-ссылки относительные, legacy-переход использует `new URL("../", location.href)`, абсолютные canonical/OG/sitemap подменяются упаковщиком. Проверено подачей артефакта из `/massage_site/`: 200 для основных файлов, 404 для неизвестного пути, переход `massage/?utm=x#services` → `/massage_site/?utm=x#services`. | `index.html`, `js/legacy-massage.js`, `scripts/package_site.py:105-112` |
| 30 | Точки интеграции Three.js: `.hero` (87–112) — заменить/дополнить `.steam`; `js/warm-serenity.js` — оставить DOM/UI-контроллером, новый 3D-код подключать отдельным ES-модулем; `package_site.py`, path-фильтр `pages.yml`, `check_site.py` — обязательные изменения при добавлении вендоров, моделей и шейдеров; будущие секции — `#services`, `#gift`, `#reviews`, `#contact`. | `index.html`, `js/warm-serenity.js`, `scripts/`, `.github/workflows/pages.yml` |

### Выявленные риски текущей архитектуры

1. **Нет обратимой scroll-анимации.** Reveal одноразовый, камера/объекты не управляются прогрессом прокрутки. Это ключевой разрыв с целью SPA-010.
2. **Монолитный IIFE.** Пауза, reduced motion, видимость и rAF живут внутри `warm-serenity.js`; 3D-контроллер должен получить явные контракты, иначе появятся дублирующиеся обработчики и rAF-циклы.
3. **Упаковка по allowlist.** Любой новый `js/scene/**`, `js/vendor/**`, `assets/models/**`, `assets/textures/**` без явного включения в упаковку silently выпадет из публикации.
4. **Неполная проверка зависимостей.** Исходный `check_site.py` не видел `import` в JS и `url()` в CSS; проверка расширена в SPA-002.
5. **Нет frontend-тестов в репозитории.** Для 3D добавлены воспроизводимые Python- и Playwright smoke-тесты (SPA-002).
6. **Пар и превью — разные механизмы паузы.** Для production-интеграции нужна единая модель паузы; контракт `setPaused` уже заложен в ядро.
7. **`closedby="any"` и `details::details-content` — прогрессивные улучшения.** Нужен fallback для старых браузеров (частично уже есть для dialog backdrop).
8. **Локальный HTTP и headless-замеры не равны полю.** Lighthouse и fps-метрики — ориентиры для сравнения, не обещание на реальных телефонах.

## 3. Утверждённая архитектура 3D-подсистемы (SPA-001)

### 3.1. Принципы

- **Один renderer.** `SceneHost` владеет единственным `WebGLRenderer` и его canvas. Первая реализация использует один canvas внутри сцены (Scene Lab; в SPA-011 — внутри Hero). Несколько stage-сцен и общий fixed canvas со scissor добавляются только при фактической необходимости (D-016).
- **Нативный ScrollController.** Прогресс `progress ∈ [0,1]` вычисляется из фактической позиции прокрутки, полностью обратим; без scroll hijacking, сглаживания позиции и блокировки нативной прокрутки. GSAP не обязателен (D-017).
- **Два независимых времени.** Scroll-driven прогресс — чистая функция позиции; ambient-время идёт только вперёд по `delta` из `FrameLoop` (D-004, D-007).
- **HTML-first / STATIC.** Без JS, WebGL, при `prefers-reduced-motion`, `saveData`, ручной паузе до инициализации или ошибке остаётся статический fallback. Three.js не импортируется, renderer и WebGL-контекст не создаются (D-005).
- **Ленивая загрузка.** HTML/CSS отображаются без ожидания Three.js. `boot.js` проверяет gate и только затем динамически импортирует `app.js`; canvas показывается после успешной отрисовки первого кадра. Полноэкранного блокирующего loader нет.
- **Явное владение ресурсами.** Слушатели, observers, таймеры, geometry, materials, textures, render targets и renderer централизованно освобождаются через `DisposableRegistry` и `dispose()`; lifecycle учитывает visibility, pagehide/pageshow и BFCache (D-019).
- **Dev-only инструменты.** Scene Lab и Debug HUD живут в `dev/scene-lab/**`, не входят в production-пакет, не подключаются к `index.html` и не доступны в публичной навигации (D-018).
- **Комбинированные ассеты.** Приоритет: собственная процедурная геометрия → собственные материалы/шейдеры → собственные Blender-модели → проверенные CC0 → иные совместимые лицензии с документированием (D-009). В SPA-002 внешние художественные ассеты не используются.

### 3.2. Структура файлов

Фактическая структура после SPA-004A (визуальное восстановление SPA-004):

```text
js/
  warm-serenity.js              # существующий DOM/UI-контроллер production; не изменяется до SPA-011
  legacy-massage.js
  scene/
    boot.js                     # gate, динамический import, fallback, реакции на среду/BFCache
    app.js                      # SceneApp: оркестрация, свет/материал/композиция/камера, lifecycle
    config.js                   # Three.js версия, профили качества, камеры, лимиты, композиции, тон-маппинг
    core/
      host.js                   # SceneHost: WebGLRenderer, canvas, resize, context lost/restored, stats
      loop.js                   # FrameLoop: один rAF, delta clamp, start/stop/onFrame/dispose/renderOnce
      quality.js                # QualityManager: профили, pixel budget, адаптация по frame time
      lifecycle.js              # DisposableRegistry, addListener/addObserver, disposeObject3D
    world/
      hero-scene.js             # hero-мир: фон, slate, камни, свеча, вода, пар, свет, камера и dispose
      camera.js                 # CameraRig: 9 режимов, включая CANDLE/WATER/STEAM, ambient-цикл, setProgress
      lighting.js               # key/fill/rim/hemi + процедурная PMREM-студия, тени по tier
      stones.js                 # 4 детерминированных уплощённых камня, композиции, посадка, водяные линзы
      materials.js              # процедурный PBR: basalt (влажность/минералы/рельеф) + slate
      candle.js                 # воск, фитиль, FlameState, point light, свечение
      water.js                  # поверхность, tier, переиспользуемый буфер кругов, raycast
      reflections.js            # low-res proxy planar pass на том же renderer
      steam.js                  # три пространственных слоя, noise tile, bounded pointer events
    shaders/
      flame.js                  # деформируемая объёмная оболочка + ядро и полупрозрачные границы
      water.js                  # волны, Fresnel, гибридное отражение, рябь
      steam.js                  # деформируемые оболочки + аналитическая длина пути через лобы
  vendor/
    three/
      three.module.js           # Three.js 0.188.0 (MIT), официальная сборка npm
      three.core.js
      addons/controls/OrbitControls.js  # только для Scene Lab
      LICENSE
      README.md                 # версия, источник, sha256, правила обновления
dev/
  scene-lab/
    index.html                  # LIGHTING/MATERIAL/CAMERA/CANDLE/WATER/STEAM, пресеты JSON
    lab.css
    lab.js
    debug-hud.js
scripts/
  package_site.py               # production allowlist; extra_files для будущих runtime-модулей
  package_scene_lab.py          # dev-only preview: production + Scene Lab + scene/vendor
  check_site.py                 # ссылки, JS imports, CSS url(), запрет dev-артефактов
tests/
  browser/
    core.test.mjs              # контракты ядра (SPA-002)
    scene-lab.test.mjs         # Scene Lab UI/lifecycle/gates (SPA-002, обновлён под hero-мир)
    hero-world.test.mjs        # камни/свет/камера/материалы/композиции/утечки (SPA-003/004)
    scene-lab-qa.mjs           # QA-сборка SPA-002 (артефакты)
    hero-world-qa.mjs          # QA-сборка SPA-003/004 (артефакты)
    spa-004a-qa.mjs            # Zen Ritual: виды, локальное сравнение, tier/DPR и видео
    living-ritual.test.mjs     # свеча/вода, touch, пресеты, target lifecycle, context restore
    spa-006-qa.py              # необязательная локальная визуальная/GPU проверка (Python Playwright)
    thermal-steam.test.mjs    # пар: пресеты, качество, pointer, progress, lifecycle
    spa-007-qa.py              # GPU/rAF матрица и шесть H.264 видео атмосферы
```

Целевые модули последующих задач (создаются только вместе с реальным поведением):

```text
js/scene/core/scroll.js         # SPA-010: нативный ScrollController
js/scene/core/input.js          # SPA-009: указатель/touch
js/scene/world/{botanicals,particles,postfx}.js
js/scene/{certificate,finale}.js
assets/{models,textures,env}/   # только локальные лицензированные ресурсы (см. D-023)
```

### 3.3. Контракты ядра (SPA-002)

| Модуль | Ответственность и публичный контракт |
|---|---|
| `boot.js` | `bootScene({ container, paused?, manualTier?, onError? }) → SceneBoot`. Проверяет container → reduced motion → paused → saveData → WebGL2 (временный probe-контекст сразу освобождается через `WEBGL_lose_context`, постоянный контекст не создаётся). При успехе делает `import('./app.js')`. `SceneBoot`: `ready: Promise<SceneApp\|null>`, `setPaused(bool)`, `setQuality(tier\|null)`, `refresh()`, `subscribe(fn)`, `getState()`, `dispose()`. `ready` не отклоняется: ошибка даёт `status:'error'`, `reason:'init-failed'` и fallback. |
| `core/host.js` | `new SceneHost({ container, quality, lifecycle, onResize, onContextLost, onContextRestored })`. Создаёт canvas (`aria-hidden`, скрыт до `reveal()`), `WebGLRenderer({ antialias:true, alpha:false, powerPreference:'high-performance', stencil:false })`, `outputColorSpace = SRGBColorSpace`, `toneMapping = ACESFilmicToneMapping`, shadow map, pixel ratio по QualityManager. Владеет `ResizeObserver`/resize fallback, context lost/restored, `render(scene,camera)`, `reveal()`, `getInfo()`, `getRenderStats()`, `getPixelRatio()`, `dispose()`. |
| `core/loop.js` | `new FrameLoop({ maxDelta=0.05 })`. `start()`, `stop()`, `onFrame(fn) → unsubscribe`, `renderOnce()`, `getState()`, `dispose()`. Один rAF; повторный `start()` идемпотентен; `stop()` отменяет запрос; `delta` ограничен; при `visibilitychange` скрытая вкладка не планирует кадры, возврат сбрасывает таймер; `renderOnce()` отдаёт `delta:0` без сдвига ambient-времени. |
| `core/quality.js` | `selectInitialTier(env)`, `computeRenderPixelRatio(profile,width,height,dpr)`, `QualityManager`. Профили ULTRA/HIGH/MEDIUM/LOW/STATIC; учёт viewport, DPR, WebGL2, `hardwareConcurrency`, `deviceMemory`; pixel budget; метрики frame time с warm-up, p95, окном и cooldown; ручной tier отключает авто-адаптацию; auto только понижает tier (безопасное понижение). |
| `core/lifecycle.js` | `DisposableRegistry`: `add(fn)`, `addListener(target,type,fn,opts)`, `addObserver(observer)`, `dispose()` в LIFO; повторный `dispose()` безопасен. `disposeObject3D(root)` освобождает geometry/material/textures; `safeDispose` изолирует ошибку одного cleanup. |
| `world/demo-scene.js` | `createDemoScene({ renderer, scene, camera, quality, lifecycle? })` → `{ scene, camera, update(frame), applyQuality(profile), setWireframe(bool), reset(), getStats(), dispose() }`. Три асимметричные процедурные формы (две матовые, одна глянцевая), матовая поверхность, тёплый ключевой/заполняющий/акцентный свет, мягкие тени, медленная ambient-анимация. |
| `app.js` | `createSceneApp({ container, manualTier?, onStateChange? }) → SceneApp`. Создаёт QualityManager, registry, host, loop, demo-сцену; наблюдает `IntersectionObserver` за container; первый кадр рендерится до `reveal()`; `setPaused`, `setSuspended`, `setVisible`, `setQuality`, `setWireframe`, `requestRender`, `subscribe`, `getSnapshot`, `dispose`. |

Инварианты ядра:

- Каждый подсистемный модуль не создаёт собственный постоянный rAF/ScrollController; все кадры приходят из `FrameLoop`.
- `SceneApp` запускает цикл только если: сцена видима (`IntersectionObserver`), вкладка видима (`visibilityState`), нет ручной паузы, нет BFCache-suspend, контекст не потерян, приложение не disposed.
- При `IntersectionObserver` вне вьюпорта цикл остановлен; при возврате `FrameLoop` сбрасывает таймер, `delta` первого кадра = 0.
- При ручной паузе цикл остановлен, canvas остаётся с последним кадром. `requestRender()`/`renderOnce()` позволяет обновить статическое состояние (resize, wireframe, quality), не сдвигая ambient-время.
- При `pagehide` с `persisted=true` приложение не уничтожается: цикл останавливается, состояние и контекст сохраняются; `pageshow` с `persisted=true` возобновляет работу без скачка времени. При `pagehide` с `persisted=false` или `dispose()` выполняется полное освобождение.
- `webglcontextlost`: `preventDefault()`, цикл стопается, рендер запрещён. `webglcontextrestored`: Three.js восстанавливает GL-состояние, приложение запрашивает один кадр и возобновляет цикл; ошибка восстановления → `dispose()` и fallback. После окончательного `dispose()` восстановление невозможно.
- `dispose()` идемпотентен; после него `start()`/`render()` не запускают цикл и не трогают контекст.

### 3.4. QualityManager и пиксельный бюджет

Стартовый tier выбирается консервативно по признакам устройства и viewport (без User-Agent): WebGL2, размер viewport, DPR, `hardwareConcurrency`, `deviceMemory`, площадь drawing buffer. Авто-адаптация измеряет интервалы rAF (CPU/display pacing, не GPU-таймер), ждёт warm-up, считает p95 в окне, понижает tier после двух плохих окон подряд и не чаще cooldown. Ручной выбор в Scene Lab отключает авто-адаптацию до возврата «Авто».

| Параметр | ULTRA | HIGH | MEDIUM | LOW | STATIC |
|---|---:|---:|---:|---:|---|
| DPR cap | 2.0 | 1.75 | 1.5 | 1.25 | — |
| Pixel budget (drawing buffer) | 4 200 000 | 3 200 000 | 2 200 000 | 1 400 000 | — |
| Горизонтальные сегменты камней (4 камня) | 144 | 112 | 72 | 48 | — |
| Треугольники одного камня | 25 056 | 15 008 | 6 192 | 2 688 | — |
| Водяные линзы (InstancedMesh) | 28 | 22 | 14 | 8 | — |
| Тени | PCF, 2048 | PCF, 1024 | PCF, 1024 | Basic, 512 | нет |
| Renderer triangles, вся сцена | 212 500 | 129 836 | 56 268 | 25 956 | 0 |
| Draw calls, вся сцена | 17 | 17 | 17 | 17 | 0 |
| WebGL | да | да | да | да | нет |

Формула фактического pixel ratio: `min(devicePixelRatio, profile.dprCap, sqrt(profile.maxPixels / max(1, cssWidth * cssHeight)))`. Вертикальная сегментация камня — `round(horizontalSegments * 0.61)`. На больших CSS-viewport эффективный DPR может быть меньше 1 — это сознательная плата за соблюдение площади буфера. Примеры расчёта при `devicePixelRatio=2`: 1440×900 ULTRA → 1.80 (буфер 2592×1620 = 4 199 040 px), HIGH → 1.75 (3 969 000 px); 1920×1080 ULTRA → 1.42 (3 201 539 px), HIGH → 1.24 (3 112 243 px); 390×844 ULTRA → 2.0 (1 316 640 px), MEDIUM → 1.5 (740 610 px). Реальные размеры буфера доступны в Debug HUD и `getSnapshot().host`.

### 3.5. ScrollController (проектируется; код — SPA-010)

- Модуль `js/scene/core/scroll.js` читает фактическую позицию прокрутки (пассивный `scroll` + один общий кадр/`ResizeObserver`, без `preventDefault`).
- Для элемента-секции: `raw = clamp((scrollY + viewportH * anchor - triggerTop) / (triggerHeight - viewportH * (1 - anchor)), 0, 1)`; `progress` — чистая функция `scrollY`, поэтому возврат к той же прокрутке даёт то же состояние.
- `setProgress(progress)` применяет к камере/объектам детерминированно; ambient-параметры (`elapsed`) не являются функцией `progress`.
- После `load`, `document.fonts.ready`, resize и изменения контента прогресс пересчитывается. `scrollRestoration`, якоря, клавиатура, trackpad/touch не перехватываются.
- GSAP/ScrollTrigger может быть рассмотрен позднее отдельным ADR, если сценарии усложнятся; архитектура не зависит от него.

### 3.6. Порядок инициализации

1. HTML/CSS показывают fallback и контент; production `index.html` в SPA-002 Three.js не подключает.
2. `bootScene` проверяет gate до любого импорта Three.js.
3. Динамический `import('./app.js')`; после импорта gate проверяется повторно (защита от гонок).
4. `QualityManager` выбирает стартовый/ручной tier.
5. `SceneHost` создаёт renderer/canvas, настраивает цвет, tonemapping, shadow map, pixel ratio и listeners.
6. `DemoScene` создаёт процедурную геометрию, материалы, свет, тени.
7. `FrameLoop` и `IntersectionObserver` создаются, но цикл ещё не запущен.
8. Синхронный первый кадр → при успехе `host.reveal()` показывает canvas, состояние `ready`, затем цикл запускается при видимой сцене/вкладке и отсутствии паузы.
9. Любая ошибка на шагах 3–8 → cleanup, `status:'error'`, fallback, без необработанного исключения.

### 3.7. Порядок освобождения и BFCache

1. `dispose()` помечает приложение disposed, останавливает `FrameLoop`, отменяет rAF.
2. `DisposableRegistry.dispose()` в LIFO: listeners (`visibilitychange`, `pagehide`, `pageshow`, media/connection, pointer-события Scene Lab) и observers (`IntersectionObserver`, `ResizeObserver`).
3. `DemoScene.dispose()`: убрать объекты из сцены, освободить geometry/material/textures/shadow map.
4. `SceneHost.dispose()`: `renderer.renderLists.dispose()`, `renderer.dispose()`, `forceContextLoss()`, удалить созданный canvas и вернуть fallback.
5. `FrameLoop.dispose()`: отменить rAF, очистить подписчиков; повторные вызовы безопасны.
6. `pagehide(persisted=true)` → `setSuspended(true)` (без dispose); `pageshow(persisted=true)` → `setSuspended(false)` и возобновление. `pagehide(persisted=false)` → полный `dispose()`.

### 3.8. Интеграция и сборка

- **SPA-002:** production `index.html` не изменяется; `js/scene/**`, `js/vendor/**`, `dev/**` не входят в публичный пакет. `package_site.py` сохраняет allowlist и получает `extra_files` для явного подключения будущих runtime-модулей; `check_site.py` проверяет статические/динамические импорты JS, CSS `url()`, отсутствие dev-артефактов; `package_scene_lab.py` собирает отдельный dev-превью.
- **SPA-011:** 3D-canvas монтируется в `.hero` поверх статического `picture`, ниже текста/кнопок; `aria-hidden="true"`, `pointer-events:none`; fallback-изображения сохраняются; `warm-serenity.js` не разрастается 3D-кодом; существующая ручная пауза связывается с `SceneApp.setPaused`.
- **Будущие сцены:** второй stage и общий canvas/scissor — только по ADR D-016 после появления реальной необходимости; лёгкие эффекты карточек/портрета/отзывов могут оставаться DOM/CSS 3D.
- **Workflow:** `pages.yml` уже отслеживает `js/**`, `assets/**`, `css/**`; добавление `dev/**` в paths не требуется и запрещено (dev не публикуется). `check-site.yml` продолжает проверять production-пакет.

### 3.9. Живая свеча и вода (SPA-005/006)

- `createHeroScene` владеет свечой и водой. Контроллеры имеют `applyCandle`, `applyWater`, геттеры настроек, `testRipple`, `waterPointer`, `beforeRender`, `onContextRestored` и явный `dispose`. `SceneApp` обновляет `FlameState` и воду из прежнего FrameLoop, выполняет ограниченный reflection pass перед обычным рендером. Вода читает позицию, интенсивность пламени; свет, форма, свечение воска синхронизированы. Никаких независимых циклов на эффектах.
- ULTRA/HIGH по умолчанию: небольшой planar target с упрощённой отражённой сценой + аналитический блик пламени. MEDIUM/LOW: аналитические силуэты и блики, без дополнительного pass по умолчанию. Вручную можно переключить стратегию. Slate-геометрия proxy заимствуется, остальные proxy-ресурсы принадлежат reflection manager; один target одновременно, переключение освобождает старый. При context restore target обновляется. Это не физически точное отражение всех деталей и не рефракция.
- Круги живут 4,5 с; фиксированный пул, ограниченный tier. Pointer ray проверяет видимую часть плоскости (та же маска затухания, что в GLSL) и заслоняющую геометрию, сильный click/tap и слабый медленный hover. Контроллер app обрабатывает подтверждённый touch tap, отменяет drag/pinch, не вызывает preventDefault; `pan-y pinch-zoom` кроме намеренного ORBIT. UI и объекты не создают случайные волны.
- Scene Lab: 4 комбинации эффектов; независимые ползунки; CANDLE/WATER camera; параметры URL `candle=0&water=0`, `flameIntensity=0`, `lightIntensity=0`, `reflectionQuality=ANALYTIC|PLANAR|AUTO`; остальные параметры носят имена полей (числовые 0..2). JSON-пресет версии 1 расширен optional `candle`/`water`, старые пресеты остаются читаемыми. STATIC не создаёт постоянный WebGL-контекст; текущие настройки сохраняются при повторной инициализации.
- Production по-прежнему не подключает 3D или dev Scene Lab. SPA-008/010/011 не начаты.

### 3.10. Термальная атмосфера (SPA-007)

- createSteam владеет одной группой и тремя Mesh/ShaderMaterial, общей детерминированной 32³ R8 3D noise-текстурой и фиксированным пулом из 4 событий. Горячие струи — несколько деформируемых пространственных оболочек над точками реальной поверхности (raycast), а не billboards. Для разреженных водяных и фоновых лобов используется аналитическая длина луча через ограниченный эллипсоид + выборка шума. Depth test against opaque geometry, depthWrite=false, мягкие края. Это приближённая объёмная визуализация, не физический симулятор жидкости.
- Единый FrameLoop передаёт delta; время/фаза не зависят от camera progress и не идут назад. createSteam.apply, setProgress(0..1), applyQuality, refreshObjects, getStats, pointer, testInteraction, dispose. При progress=0 нет видимой геометрии/событий, время при enabled продолжает идти вперёд. FlameState управляет тёплым градиентом пара. При отключении воды её дымка скрывается.
- Hit-test локальных струй с проверкой заслоняющих камней, сланца и свечи; затухание события 3,6 с, ограниченная скорость hover. Steam pointer проверяется раньше water pointer; drag/pinch не создаёт touch hover; ORBIT оставляет жесты камере. У водной поверхности интерактив по-прежнему ripple; ранняя часть SPA-009 не означает полноценную реализацию этапа.
- ULTRA/HIGH/MEDIUM/LOW с сокращением сетки, оболочек и количества источников, отдельный steamQuality ограничивается общим tier. STATIC и reduced motion не создают непрерывный WebGL. Отключение эффекта сохраняет сцену SPA-006; независимая собственность, dispose texture/geometries/materials, no render targets, no extra rAF/renderer.
- Scene Lab: STEAM controls, SOFT/NATURAL/THERMAL/CINEMATIC, быстрые слои (выключено, камни, вода, фон, всё), STEAM detail camera и Test steam; URL steamPreset, steam, stoneDensity/waterDensity/hazeDensity и остальные поля, JSON optional steam, сохранение при STATIC recreation. Production остаётся прежней статикой.

## 4. Открытые вопросы после SPA-001

1. **SPA-010 ScrollController:** утвердить конкретную формулу anchor/start/end и поведение на мобильных при смене адресной строки; GSAP остаётся опциональным.
2. **Будущие внешние художественные ассеты:** если они потребуются вместо процедурной сцены, нужен отдельный ADR с источником, лицензиями, бюджетом и планом визуальной приёмки (D-023/D-024).
3. **SPA-011 интеграция:** как существующая кнопка `Остановить анимацию` (пар) и пауза превью видео будут связаны с общей паузой; нужна ли отдельная кнопка паузы 3D.
4. **Бюджет загрузки:** Three.js 0.188.0 в официальной сборке занимает ~2,1 МБ raw / ~433 КБ gzip (`three.module.js` + `three.core.js`); момент и условия динамической загрузки на production нужно подтвердить в SPA-011.
5. **Публикация:** решение о merge/deploy в `main` остаётся за владельцем.


## Реализация SPA-008–011 (2026-12-27)

- `js/hero-motion.js` связывает DOM, `core/scroll.js` и существующий `bootScene`. Геометрия hero/services → clamp 0..1, пассивные слушатели и ResizeObserver. Без GSAP, перехвата wheel/touch, pin или snap. CameraRig использует обратимую website pose; ambient simulation независима от направления, pointer ограничен 2,406°/1,203°.
- HTML-first: responsive picture, текст и CTA доступны до JS. Один canvas за HTML, WebGL-модуль загружается в idle после load только при видимом Hero; прямые нижние якоря не запускают сцену. Первый успешный кадр → CSS crossfade. Ошибки импорта/шейдера/context lost → poster. STATIC (`?static=1`), Save-Data и reduced motion не загружают 3D автоматически.
- На узких/coarse-touch экранах старт не выше MEDIUM, рендер около 30 fps с адаптацией вниз; desktop сохраняет прежнюю автостратегию. Website-инициализация отдаёт управление браузеру между созданием host/world и асинхронной компиляцией. Scene Lab сохраняет исходный синхронный API SceneApp.
- Общая MotionController-пауза управляет сценой, CSS и автоматическим видео-превью; открытие вручную запущенного фильма временно приостанавливает WebGL. IntersectionObserver, visibilitychange, pagehide/pageshow и lifecycle освобождают или удерживают ресурсы по контракту D-019.
- `package_site.py` теперь включает явный runtime allowlist сцены, Three.js с MIT LICENSE и постеры, но не README Three.js, OrbitControls и dev/**. `package_scene_lab.py` добавляет только лабораторию и OrbitControls. Публичный subpath неизменён; feature не опубликована.

## SPA-012–014 — единая геометрия содержательных секций

- ScrollController из SPA-011 сохраняет абсолютный Hero progress и единственный набор scroll/resize событий. Его onRefresh сообщает content-motion о геометрическом изменении. content-motion ставит не более одного event-driven rAF, сначала читает три неподвижных section rect, затем записывает CSS custom properties с кэшированием. Section progress = clamp((viewportHeight - sectionTop)/(viewportHeight + sectionHeight)).
- Services: stagger по абсолютному progress, без сокрытия цен; делегированный mouse pointer tilt ±3° и локальный градиент. CSS сохраняет читаемость без JS/hover. Video emphasis — smoothstep подъём .2–.5, удержание .5–.75, спуск .75–1. Portrait и декоративный текст движутся противоположно, без обрезки изображения.
- Общий MotionController выключает класс motion-content-active при reduced/static/save-data/ручной паузе/hidden/film modal. BFCache suspend/resume и dispose отменяют queued rAF и listeners; нет отдельных бесконечных циклов или новых WebGL контекстов.
- Full film открывается только по явной активации существующей ссылки: native showModal, Escape, фокус возвращается. Scroll containment scoped к диалогу, для WebKit добавлены только на время открытия wheel/touch listeners с AbortController; не меняется overflow корня. Preview muted playsinline, останавливается вне viewport или при паузе. Исходные видео и портрет не перекодированы.


## SPA-015–017 — один мир, два stage, тактильный сертификат и отзывы

- Website hero-motion.js выбирает Hero либо Finale по фактической пересечённости viewport; один SceneHost.moveTo(target) переносит тот же canvas, обновляет ResizeObserver и размеры. Website app больше не имеет конкурирующего observer на старом контейнере; Scene Lab сохраняет исходный контракт. При смене stage loop временно остановлен, camera pose меняется до unveil, максимум один текущий stage, нет второго renderer или повторной world initialization. Вне обеих секций рендер остановлен; прямой #contact сначала показывает HTML и WebP, затем lazy boot при видимости. Остальные прямые нижние якоря по-прежнему не загружают heavy runtime, пока не виден один из stage.
- finale-camera.js — чистые A/B/C poses по aspectratio и absolute sectionProgress; только C Zen Return выбран для посетителя. CameraRig хранит временный pose override, Hero pose восстанавливается при возвращении. Время физической симуляции остаётся монотонным. Сохранены resize, BFCache, reduced/static/Save-Data и context restore. Два постера из того же мира в явном package allowlist.
- Существующий content-motion event-driven rAF расширен на gift/reviews/contact: абсолютный progress без перехвата scroll; сертификат CSS 3D, pointer tilt ±8°, original JPEG и WebP без подмены QR, оборот только декоративный, native dialog с zoom. Никаких GPU-ресурсов для сертификата.
- Отзывы: реальный native scroll-snap:center с неподвижными item slots; внутренняя декоративная поверхность имеет scale/rotateY. Selection обновляется по scroll/scrollend с таймером fallback; Home/End и стрелки, кнопки и swipe; нативная прокрутка без JS. Снимки открываются через исходную ссылку и native dialog. Общий scoped modal scroll containment работает только во время открытого диалога, обработчики AbortController освобождаются при закрытии. Close listener не отнимает focus, если пользователь уже совершил следующее действие.
- Verification: 10 полных циклов — одна и та же ссылка app/host canvas/renderer/scene/camera, память 24 geometry/8 texture и 18 program без роста. Никаких новых runtime зависимостей. Физический iPhone и VoiceOver не проверены (отдельный релизный QA SPA-018+).


## SPA-018–021 — восстановление модального scroll

В WebKit smooth-scroll, запланированный фокусировкой до/в момент showModal(), мог продолжаться за открытым диалогом даже когда wheel containment уже действовал. Scoped modal handler отменяет возможный текущий scroll командой instant, пока модалка открыта удерживает только root scroll на его текущей позиции; отдельный window scroll listener зарегистрирован с тем же AbortSignal и освобождается при close. CSS отключает smooth root scroll исключительно при dialog[open] и содержит backdrop для всех native dialog. Root overflow/position не изменяются; scrolling внутри zoom/review/video остаётся нативным. Измерено 1/12 воспроизведений до (437 px), 0/30 после (0 px), добавлены deterministic regression и CDP-проверка удаления listener.
