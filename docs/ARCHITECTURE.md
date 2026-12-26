# Архитектура Warm Serenity 3D

Документ фиксирует две вещи: фактическую архитектуру сайта на коммите `dab9ace` и предлагаемую архитектуру 3D-подсистемы. Предложения помечены как **proposed** и утверждаются в SPA-001.

## 1. Инварианты

- Публикация: только GitHub Pages, project subpath `https://makhailya.github.io/massage_site/`.
- Стек: статические HTML/CSS/JS, ES Modules, Three.js, WebGL2, GLSL, GSAP/ScrollTrigger (локально), Python для сборки и проверок.
- Нет backend, платных API, runtime CDN и обязательных внешних сервисов.
- Весь значимый контент и контакты остаются в HTML и работают без JS, WebGL и 3D.
- Цены, контакты, отзывы, фото и факты о мастере не меняются и не выдумываются.
- Один общий WebGL-контекст; отдельный renderer допустим только через новое решение в `DECISIONS.md`.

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
| 25 | Упаковка runtime: только явные списки `COMMON`, `MASSAGE`, `REPAIR`; новый файл без добавления в список не попадёт в артефакт. `check_site.py` не проверяет импорты внутри JS и `url()` внутри CSS. | `scripts/package_site.py:10-37,68-76`, `scripts/check_site.py:95-117` |
| 26 | Тесты: 8 pytest-тестов FastAPI (форма, валидация, rate limit, Telegram) — 8 passed, 1 warning. Автотестов вёрстки, JS и 3D в репозитории нет; baseline выполнен внешним Playwright-скриптом. | `tests/test_app.py`, `docs/PERFORMANCE.md` |
| 27 | Производительность baseline: Lighthouse 13.8 local — mobile 100/100/100/100, LCP 1.5 с, CLS 0, TBT 0; desktop 100/100/100/100, LCP 0.5 с. 60.3 fps в headless Chromium на 1440×900. Детали и ограничения — в `PERFORMANCE.md`. | `docs/PERFORMANCE.md` |
| 28 | Размеры: публичный пакет 4,5 МБ (40 файлов), из них видео 3,0 МБ + 0,2 МБ; главная после полной прокрутки ~533 КБ в Chromium (включая превью 200 КБ). Таблица ресурсов — в `PERFORMANCE.md`. | `docs/PERFORMANCE.md` |
| 29 | Project subpath: runtime-ссылки относительные, legacy-переход использует `new URL("../", location.href)`, абсолютные canonical/OG/sitemap подменяются упаковщиком. Проверено подачей артефакта из `/massage_site/`: 200 для основных файлов, 404 для неизвестного пути, переход `massage/?utm=x#services` → `/massage_site/?utm=x#services`. | `index.html`, `js/legacy-massage.js`, `scripts/package_site.py:105-112` |
| 30 | Точки интеграции Three.js: `.hero` (87–112) — заменить/дополнить `.steam`; `js/warm-serenity.js` — оставить DOM/UI-контроллером, новый 3D-код подключать отдельным ES-модулем; `package_site.py`, path-фильтр `pages.yml`, `check_site.py` — обязательные изменения при добавлении вендоров, моделей и шейдеров; будущие секции — `#services`, `#gift`, `#reviews`, `#contact`. | `index.html`, `js/warm-serenity.js`, `scripts/`, `.github/workflows/pages.yml` |

### Выявленные риски текущей архитектуры

1. **Нет обратимой scroll-анимации.** Reveal одноразовый, камера/объекты не управляются прогрессом прокрутки. Это ключевой разрыв с целью SPA-010.
2. **Монолитный IIFE.** Пауза, reduced motion, видимость и rAF живут внутри `warm-serenity.js`; 3D-контроллер должен получить явные контракты, иначе появятся дублирующиеся обработчики и rAF-циклы.
3. **Упаковка по allowlist.** Любой новый `js/scene/**`, `js/vendor/**`, `assets/models/**`, `assets/textures/**` без правки `package_site.py` и `pages.yml` silently выпадет из публикации или не запустит deploy.
4. **Неполная проверка зависимостей.** `check_site.py` не видит `import` в JS и `url()` в CSS; после SPA-002 нужна проверка графа ресурсов.
5. **Нет frontend-тестов в репозитории.** Все проверки SPA-000 воспроизводимы только внешним скриптом; для 3D нужны воспроизводимые smoke-тесты (fallback, WebGL, вкладки, resize, quality).
6. **Пар и превью — разные механизмы паузы.** Для 3D и будущих секций нужна единая модель `MotionController`; иначе кнопка «Остановить анимацию» перестанет быть правдивой.
7. **`closedby="any"` и `details::details-content` — прогрессивные улучшения.** Нужен полифилл/fallback для старых браузеров (частично уже есть для dialog backdrop).
8. **Локальный HTTP и headless-замеры не равны полю.** Lighthouse и fps-метрики — ориентиры для сравнения, не обещание на реальных телефонах.

## 3. Предлагаемая архитектура 3D-подсистемы (proposed)

### 3.1. Принципы

- **Один renderer — один контекст.** `SceneHost` владеет единственным `WebGLRenderer`; сцены регистрируются как stage и рисуются через scissor/viewport в общем canvas. Отдельный renderer — только по ADR.
- **Два независимых времени.** Scroll-driven прогресс `0..1` — чистая функция позиции прокрутки; ambient-время идёт по `delta` и никогда не откатывается назад при прокрутке вверх.
- **HTML-first / progressive enhancement.** Без JS, WebGL, ассетов, при reduced motion и ошибке рендера остаётся статический fallback и весь контент.
- **Ленивая загрузка.** Код Three.js/GSAP и тяжёлые ассеты не входят в критический путь первого экрана: feature gate → динамический `import()` → загрузка только нужного уровня качества.
- **Явное владение ресурсами.** Каждый модуль регистрирует listeners/observers/GPU-объекты в `DisposableRegistry` и освобождает их в обратном порядке.
- **Никаких пустых модулей.** Файл создаётся в задаче, где появляется его поведение; структура ниже — целевая.

### 3.2. Целевая структура файлов

```text
js/
  warm-serenity.js              # существующий DOM/UI-контроллер; рефакторинг в SPA-011
  legacy-massage.js             # без изменений
  scene/
    boot.js                     # feature gate + динамический import + fallback
    app.js                      # SceneApp: оркестрация, init/dispose
    core/
      quality.js                # QualityManager и профили ULTRA..STATIC
      host.js                   # единый renderer, canvas, scissor-stages, context loss
      loop.js                   # единственный rAF, visibility/intersection/pause
      scroll.js                 # ScrollProgress на GSAP ScrollTrigger, scrub: true
      input.js                  # нормализованный указатель, touch, ripple-события
      assets.js                 # AssetLoader: GLB/текстуры/декодеры, abort, manifest
      lifecycle.js              # реестр disposables
    certificate.js              # SPA-015: stage трёхмерного сертификата
    finale.js                   # SPA-017: stage финальной сцены записи
    world/
      hero-scene.js             # сборка hero-сцены и scroll-таймлайна
      camera.js                 # кинематографическая камера
      lighting.js               # свет, окружение, тени
      stones.js                 # горячие камни, влажность, капли
      candle.js                 # свеча, воск, фитиль, пламя
      water.js                  # вода, волны, отражения, круги
      steam.js                  # объёмный пар
      botanicals.js             # эвкалипт/растения
      particles.js              # золотистые частицы, лучи
      postfx.js                 # Bloom/tone mapping/vignette по качеству
    shaders/
      steam.glsl.js
      water.glsl.js
      flame.glsl.js
  vendor/
    three/                      # локальная сборка Three.js + нужные addons
    gsap/                       # gsap + ScrollTrigger (если утверждены в SPA-001)
assets/
  models/                       # .glb, оптимизированные
  textures/                     # .ktx2/.webp/.hdr (локальные)
  env/                          # локальное окружение для PBR
```

Вендоры и ассеты — только локально, с файлом лицензии рядом. Точные версии и лицензии фиксируются в `DECISIONS.md` при добавлении (SPA-002/010).

### 3.3. Ответственность модулей и контракты

| Модуль | Ответственность | Контракт |
|---|---|---|
| `boot.js` | Проверить `prefers-reduced-motion`, WebGL2, наличие canvas и `saveData`; выбрать STATIC или динамически импортировать `app.js`; поймать любую ошибку и вернуть fallback. | `boot(options): Promise<SceneApp \| null>`; никогда не бросает наружу; идемпотентен. |
| `app.js` | Создать `SceneApp`, собрать `HeroScene`, связать quality/scroll/input/loop, предоставить `pause()`, `resume()`, `dispose()`. | `SceneApp.init()`, `setPaused(boolean)`, `dispose()`; `dispose()` идемпотентен. |
| `core/quality.js` | Стартовый tier по безопасным признакам устройства, адаптация по измеренному frame time, гистерезис, хранение выбора, профили. | `selectInitialTier(env)`, `adapt(sample)`, `QualityProfile` (см. 3.4). |
| `core/host.js` | Один `WebGLRenderer`, canvas, pixel ratio, color space/tone mapping, shadow map, scissor-рендер активных stage, `webglcontextlost/restored`. | `createHost(canvas, profile)`, `registerStage(stage)`, `render(activeStages)`, `setQuality(profile)`, `dispose()`. |
| `core/loop.js` | Единственный rAF; старт только если есть видимый активный stage, вкладка видима, нет паузы и tier ≠ STATIC; `dt` ограничен. | `start()`, `stop()`, `onFrame(fn)`; `fn({elapsed, delta, frame})`. |
| `core/scroll.js` | Один `ScrollTrigger` на stage с `scrub: true`; прогресс `0..1` — фактическая позиция; refresh после шрифтов/изображений/resize; никакого scroll hijacking. | `attach({trigger, start, end, onProgress})`, `refresh()`, `dispose()`. |
| `core/input.js` | Пассивные `pointermove/down/up/leave` на stage/hero; NDC, скорость, событие ripple; не вызывает `preventDefault`, не перекрывает кнопки. | `attach(element)`, `get state()`, `on(event, fn)`, `dispose()`. |
| `core/assets.js` | Манифест, `GLTFLoader` + DRACO/Meshopt/KTX2 (локальные декодеры), текстуры, прогресс/ошибки, отмена, кэш промисов. | `load(key, {signal})`, `preload(keys, {signal})`, `dispose()`. |
| `core/lifecycle.js` | Реестр функций освобождения; вызов в LIFO; защита от повторного dispose. | `add(fn)`, `dispose()`, `size`. |
| `world/hero-scene.js` | Собрать системы hero, применить scroll-прогресс к камере/объектам, обновить ambient. | `init(ctx)`, `setProgress(p)`, `update({delta, elapsed, pointer})`, `resize`, `dispose`. |
| `certificate.js`, `finale.js` | Будущие stage-сцены SPA-015/SPA-017, регистрируются в `SceneHost` и используют те же контракты/ассеты. | `init(ctx)`, `setProgress(p)`, `update(frame)`, `resize`, `dispose`. |
| `world/camera.js` | Камера и ключевые кадры композиции; только чтение `progress`; без собственного rAF. | `init(ctx)`, `setProgress(p)`, `resize(viewport)`, `dispose()`. |
| `world/lighting.js` | Тёплый ключевой свет, заполняющий свет, окружение PMREM, тени по профилю. | `init(ctx)`, `applyQuality(q)`, `update(frame)`, `dispose()`. |
| `world/stones.js` | Базальтовые камни, микрорельеф, влажные зоны, капли, материалы. | `SceneSystem` (см. ниже). |
| `world/candle.js` | Воск, фитиль, пламя (шейдер + свет), мерцание интенсивности. | `SceneSystem`; экспортирует `flameLight`. |
| `world/water.js` | Процедурные волны, отражения по качеству, ripple-буфер из `input`. | `SceneSystem`; `pushRipple(event)`; `applyQuality`. |
| `world/steam.js` | Многослойный/ray-marched процедурный пар, растворение, реакция на указатель. | `SceneSystem`; `applyQuality`. |
| `world/botanicals.js` | Эвкалипт/листья, ветер в вершинном шейдере. | `SceneSystem`. |
| `world/particles.js` | Золотистые частицы и световые лучи; количество по качеству. | `SceneSystem`. |
| `world/postfx.js` | `EffectComposer`, Bloom, SMAA/vignette по профилю; единый output pass. | `init(ctx)`, `render(renderer, scene, camera)`, `applyQuality`, `resize`, `dispose()`. |

Базовый контракт системы:

```js
// ctx: { renderer, scene, camera, quality, assets, lifecycle, input }
// frame: { elapsed, delta, progress, pointer }
{
  id: 'water',
  async init(ctx) {},
  resize(viewport, quality) {},
  applyQuality(quality) {},
  update(frame) {},
  dispose() {}
}
```

Правила: системы не создают свои rAF/ScrollTrigger/глобальные слушатели; всё регистрируют через `ctx.lifecycle`; `dispose()` освобождает geometry/material/texture/render target; ошибка одной системы не должна ломать остальные и переводит сцену в fallback, если без неё композиция неполна.

### 3.4. Quality Manager

Стартовый tier — консервативная оценка (WebGL2, размер экрана, DPR, `hardwareConcurrency`, `deviceMemory` при наличии), затем адаптация по реальному frame time. User-Agent не является единственным критерием.

| Параметр | ULTRA | HIGH | MEDIUM | LOW | STATIC |
|---|---|---|---|---|---|
| DPR cap | 2.0 | 1.75 | 1.5 | 1.25 | — |
| Частицы | 1200 | 700 | 350 | 120 | 0 |
| Тени | 2048, soft | 1024, soft | 512 / blob | off / blob | нет |
| Отражения | 1024 RT + refraction | 512 RT | 256 / env | env only | нет |
| Текстуры | до 2048 | до 1024–2048 | до 1024 | 512 | fallback |
| Шейдеры | полные, ray-march | полные | упрощённые | минимальные | нет |
| Вода | FFT/много волн + ripple | Gerstner + ripple | 2–3 волны | normal-map анимация | статичное фото |
| Пар | 3 слоя, много шагов | 3 слоя | 2 слоя | 1 слой / billboard | нет |
| Postprocessing | Bloom + SMAA + vignette | Bloom + SMAA | Bloom low | выкл. | нет |
| Целевой FPS | 60 desktop | 60 desktop | 50–60 mobile | 30 mobile | — |

Адаптация: окно измерения 2–3 с после прогрева; при устойчивом падении ниже цели — шаг вниз (например, p95 frame time > 1.5× бюджета два окна подряд); повышение — только после длительного запаса и с кулдауном; результат хранится в `sessionStorage`/`localStorage` с версией. `prefers-reduced-motion`, отсутствие WebGL2, ошибка критического ассета или `saveData` → STATIC.

### 3.5. Движение и прокрутка

- **Scroll-driven:** `ScrollTrigger` с `scrub: true` (без лага и без `ScrollSmoother`/Lenis), `invalidateOnRefresh: true`, без pin/snap. Прогресс секции вычисляется из фактической позиции; камера и объекты — чистые функции `progress ∈ [0,1]`. Прокрутка вверх возвращает предыдущее состояние.
- **Ambient:** `delta` из `FrameLoop`; пар, пламя, вода, частицы и растения продолжают движение в своём направлении независимо от знака прокрутки.
- **Нативная прокрутка:** trackpad, touch, клавиатура, якоря, `scrollRestoration` не перехватываются. `scroll-padding-top` сохраняется.
- **Resize/refresh:** `ResizeObserver` + `document.fonts.ready` + `load` + `ScrollTrigger.refresh()`; при смене ширины — пересчёт viewport и качества без дублирования слушателей.
- **Пауза:** глобальный `MotionController` (в `loop.js`/UI) останавливает rAF и CSS/3D ambient, не блокирует нативный скролл. При скрытии вкладки цикл остановлен; при возврате `dt` сброшен.

### 3.6. Порядок инициализации

1. HTML/CSS отдают контент и fallback-постер без участия 3D.
2. `warm-serenity.js` (`defer`) поднимает меню, отзывы, диалоги, reduced-motion.
3. `boot.js` после `load`/`requestIdleCallback` проверяет gate; при STATIC Three.js не импортируется.
4. `QualityManager` выбирает стартовый профиль.
5. `Host` создаёт renderer, вешает context-loss, настраивает canvas.
6. `AssetLoader` грузит критические ассеты hero под текущий профиль; ошибка → `dispose()` и fallback.
7. `HeroScene.init`: камера → свет/окружение → вода → камни → свеча → пар → растения → частицы → postfx.
8. `ScrollController`, `InputController`, `MotionController`; `ScrollTrigger.refresh()` после шрифтов/изображений.
9. `renderer.compileAsync(scene, camera)` (если доступно), первый кадр, снятие fallback-класса.
10. `FrameLoop.start()` только при видимой сцене и отсутствии паузы.

### 3.7. Порядок освобождения

1. Остановить `FrameLoop`, отменить rAF/таймеры/`AbortController`.
2. Отвязать `ScrollTrigger`, `IntersectionObserver`, `ResizeObserver`, `visibilitychange`, pointer/resize-слушатели.
3. Освободить postfx/composer и render targets.
4. Вызвать `dispose()` систем в обратном порядке; освободить geometry/material/texture/GLTF-ресурсы.
5. `scene.clear()`, `renderer.renderLists.dispose()`, `renderer.dispose()`, `forceContextLoss()`, снять слушатели canvas.
6. Убрать/скрыть canvas, вернуть fallback-класс; `dispose()` можно вызывать повторно.

Context lost: `preventDefault()`, остановить цикл, пометить состояние, не вызывать GL до восстановления; на `webglcontextrestored` — пересоздать GPU-ресурсы и один раз перезапустить; при неудаче — fallback. При `pagehide`/уходе со страницы — `dispose()`.

### 3.8. Интеграция с существующим кодом и сборкой

- `index.html`: 3D-canvas монтируется в `.hero` (или в общий слой `SceneHost`) поверх статического `picture`, ниже текста/кнопок; у canvas `aria-hidden="true"`, `pointer-events: none`; кнопки и ссылки остаются в DOM выше.
- `js/warm-serenity.js`: не разрастается 3D-кодом. В SPA-011 его `paused`, reduced-motion и visibility связываются с `MotionController`; Canvas-пар заменяется/отключается после подтверждения 3D-пара.
- `scripts/package_site.py`: добавить новые файлы в allowlist (или вынести манифест), сохранить подмену URL и работу subpath.
- `scripts/check_site.py`: расширить проверку на JS-импорты, CSS `url()`, манифест ассетов; проверять, что fallback-ресурсы не удалены.
- `.github/workflows/pages.yml`: добавить новые каталоги (`js/scene/**`, `js/vendor/**`, `assets/models/**`, `assets/textures/**`, `assets/env/**`) в `paths`.
- `scripts/` (Python): подготовка/оптимизация моделей и текстур — отдельные offline-скрипты, не runtime.
- `tests/`: pytest для упаковки/проверок; воспроизводимые Playwright smoke-тесты для 3D/fallback — в SPA-019 (или раньше как минимальный smoke в SPA-002).

## 4. Открытые архитектурные вопросы для SPA-001

1. Утвердить GSAP + ScrollTrigger (лицензия GSAP Standard, бесплатная, но не OSI) или заменить самописным `ScrollProgress`; рекомендуется GSAP ScrollTrigger из-за требований задания и зрелости refresh/scrub.
2. Утвердить один общий canvas `SceneHost` с fixed-слоем и scissor для нескольких 3D-секций либо отдельный canvas в каждой секции при одном renderer.
3. Утвердить политику reduced motion: полный STATIC (рекомендуется) или один статичный WebGL-кадр без движения.
4. Утвердить источник 3D-ассетов: полностью процедурные модели/текстуры или Blender/CC0-модели с фиксацией лицензий; кто принимает визуальный результат.
5. Утвердить бюджет на ассеты и момент первой загрузки 3D (после `load` или после первого простоя), а также необходимость отдельного качества для будущих сцен.
