# Производительность и baseline

## 1. Условия baseline

- Дата: 2026-12-26; коммит: `dab9ace6fd8ae95a56f194304b71b9db4a1772e5` (`main`, production-состояние).
- Машина: Apple M4, macOS 27.3.1 (Darwin arm64).
- Сборка: `python3 scripts/package_site.py <tmp>/public`, затем `check_site.py` — `OK: 4 HTML pages, 2 sitemap URLs, local links and JSON-LD`; 40 файлов, 4 647 783 байта (4,43 МиБ).
- Локальный сервер: `python3 -m http.server 8123 --bind 127.0.0.1` по HTTP; без CDN, кэш-заголовков и сетевого RTT.
- Инструменты: Lighthouse 13.8.0 (системный Chrome 159.0.8154.113, mobile и desktop пресеты, по одному прогону); Playwright 1.58.2 (Chromium 145.0.7632.6, WebKit 26.0); axe-core 4.14.1; Node 24.22.2; Python 3.13.17.
- Это локальные лабораторные замеры, а не полевые Core Web Vitals. Реальные мобильные устройства и сеть не измерялись.

## 2. Lighthouse

| Режим | Performance | Accessibility | Best Practices | SEO | LCP | CLS | TBT | FCP | Speed Index |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Mobile (эмуляция throttling) | 100 | 100 | 100 | 100 | 1,501 с | 0 | 0 мс | 0,901 с | 0,901 с |
| Desktop | 100 | 100 | 100 | 100 | 0,463 с | 0 | 0 мс | 0,329 с | 0,329 с |

- Mobile: 9 запросов, 178 053 байта (173,9 КиБ): document — 1/24,5 КБ, stylesheet — 1/22,8 КБ, script — 1/17,5 КБ, font — 3/64,8 КБ, image — 2/48,1 КБ, other — 1/0,4 КБ. Видео и часть изображений ниже первого экрана в этот замер не входят.
- Desktop: 10 запросов, 225 405 байт (220,1 КиБ): image — 3/95,4 КБ, font — 3/64,8 КБ, document — 1/24,5 КБ, stylesheet — 1/22,8 КБ, script — 1/17,5 КБ.
- Аудит `agentic-browsing` также 100 (не входит в классические четыре категории).
- Lighthouse отметил информационные возможности: `unminified-css`, `unminified-javascript`, `cache-insight`, `network-dependency-tree-insight`, `render-blocking-insight` (на desktop также `image-delivery-insight`). Они не снизили категории в локальном прогоне, но станут важны при добавлении 3D-чанка.

## 3. Размеры значимых ресурсов

Публичный пакет (40 файлов, 4 538,9 КиБ):

| Ресурс | Размер | Примечание |
|---|---:|---|
| `assets/video/massage-intro.mp4` | 3 120,9 КБ | H.264 720×1280, 30 fps, AAC, 28,97 с; загружается только по действию |
| `assets/images/gift-certificate.jpg` | 311,6 КБ | fallback, современные браузеры берут WebP |
| `assets/video/massage-preview.mp4` | 200,1 КБ | H.264 360×640, 24 fps, 3,17 с; лениво при попадании в зону видимости |
| `assets/images/gift-certificate.webp` | 112,1 КБ | 1240×1654 |
| `assets/images/warm-hero.jpg` | 109,2 КБ | fallback 1536×1024 |
| `assets/images/social-selector.jpg` | 86,4 КБ | OG-изображение для другого сайта/страницы |
| `assets/images/hero.jpg` | 75,8 КБ | fallback портрета 675×900 |
| `assets/images/warm-hero.webp` | 54,5 КБ | основной hero 1536×1024 |
| `assets/fonts/unbounded-latin-cyrillic.woff2` | 51,5 КБ | не используется на главной |
| `assets/fonts/onest-latin-cyrillic.woff2` | 27,4 КБ | основной текст |
| `assets/images/warm-hero-mobile.webp` | 24,6 КБ | hero 640×820 для ≤640px |
| `assets/images/massage-poster.webp` | 23,6 КБ | постер видео 540×960 |
| `assets/fonts/cormorant-garamond-latin.woff2` | 22,7 КБ | дисплейный шрифт, латиница |
| `css/style.css` | 22,0 КБ | 22 573 байта; gzip ≈ 5,8 КБ |
| `assets/images/hero-675.webp` | 22,0 КБ | портрет 675×900 |
| `assets/images/reviews/review-tm-2025-07-14.webp` | 18,4 КБ | скриншот отзыва 1508×316 |
| `js/warm-serenity.js` | 16,9 КБ | 17 286 байт; gzip ≈ 5,1 КБ |
| `assets/images/hero-576.webp` | 14,6 КБ | портрет 576×768 |
| `assets/images/hero-360.webp` | 7,3 КБ | портрет 360×480 |
| `assets/fonts/cormorant-garamond-cyrillic.woff2` | 12,6 КБ | дисплейный шрифт, кириллица |
| `index.html` | 23,8 КБ | 24 339 байт; gzip ≈ 5,9 КБ |

Остальные файлы пакета: `css/repair.css` (12,2 КБ), `repair/index.html` (13,7 КБ), `404.html`, `massage/index.html`, `sitemap.xml`, `favicon.svg`, OG-изображения, лицензии шрифтов, 4 остальных скриншота отзывов (10,9–12,8 КБ), `repair-devices.svg`, `social-selector.svg`.

Фактическая загрузка главной в Chromium 1280×900 после полной прокрутки (Playwright, включая ленивые изображения и превью): **10 ресурсов, ~533 КБ**: fonts 63,6 КБ, CSS 22,3 КБ, JS 17,2 КБ, изображения 206,0 КБ (включая сертификат 112,4 КБ), видео-превью 200,4 КБ, документ ~24 КБ. Без превью и изображений ниже первого экрана стартовая загрузка близка к Lighthouse: ~150–220 КБ.

## 4. Браузерная матрица (Playwright, локальный HTTP)

Ширины: 320, 375, 390, 430, 768, 1024, 1280, 1440, 1920; высота 844 (мобильные) / 900 (остальные). Для каждой ширины и браузера сняты hero и full-page скриншоты, выполнена прокрутка до конца с возвратом наверх.

| Ширина | Chromium: высота страницы / переполнение / ошибки | WebKit: высота страницы / переполнение / ошибки |
|---:|---|---|
| 320 | 7115 px / нет / 0 | 7074 px / нет / 0 |
| 375 | 6996 / нет / 0 | 6959 / нет / 0 |
| 390 | 6932 / нет / 0 | 6898 / нет / 0 |
| 430 | 6860 / нет / 0 | 6829 / нет / 0 |
| 768 | 5254 / нет / 0 | 5230 / нет / 0 |
| 1024 | 5525 / нет / 0 | 5511 / нет / 0 |
| 1280 | 6035 / нет / 0 | 6020 / нет / 0 |
| 1440 | 6401 / нет / 0 | 6379 / нет / 0 |
| 1920 | 6726 / нет / 0 | 6705 / нет / 0 |

- Горизонтального переполнения (`scrollWidth > clientWidth + 1`) нет ни на одной ширине в обоих браузерах.
- Console errors, page errors и failed requests: **0** во всех 18 прогонах.
- Изображения: 4 из 4 загружены после прокрутки; ленивые портрет/сертификат/постер работают.
- Меню: на 390 px `toggleHidden=false`, `navHidden=true`; открытие/закрытие меняет `aria-expanded`; после выбора `#services` меню закрывается, фокус переходит на `SECTION#services`.
- В headless WebKit автопревью видео оставалось на паузе; это ограничение headless-политики/окружения, а не вывод о реальном Safari. Интерактив видео проверен в Chromium.

## 5. Интерактив, доступность, fallback

- **Пар:** в Chromium canvas 104×144 (390 px) / 224×132 (desktop); при движении пиксели меняются, после нажатия «Остановить анимацию» метка меняется на «Включить анимацию», класс `is-still` появляется, хеш кадра стабилен 450 мс; после возобновления снова меняется.
- **Видео (Chromium):** превью лениво получает `src`, `readyState=4`, играет; ручная пауза/возобновление работают; диалог открывается, создаёт `<video controls>` с `massage-intro.mp4`, превью на паузе; после закрытия плеер удалён, `body.is-video-open` снят, превью возобновлено.
- **Отзывы (1280):** `1–3 / 5` → после `next` `2–4 / 5`, `scrollLeft` 0 → 389; диалог открывает скриншот ТМ, zoom переключает `aria-pressed`, после закрытия изображение удалено.
- **Reduced motion:** `matchMedia` true; canvas и кнопка паузы скрыты, `hasSteam=false`, `scroll-behavior=auto`, hero-анимаций 0, reveal-анимаций 0, превью не получает `src` и стоит на паузе.
- **No-JS (Chromium/WebKit, 390):** h1 и 8 секций на месте, 3 строки прайса, 4 контактные ссылки, меню видимо, переключатели/карусель/пауза скрыты, переполнения нет.
- **axe-core 4.14.1** (Chromium/WebKit × 390/1280): 0 violations, 44 passes в каждом прогоне. `color-contrast` (69–74 узла) и `label-content-name-mismatch` (3 узла) попали в `incomplete`, а не в violations: axe не может автоматически вычислить контраст на градиентах/фоновых изображениях — требуется ручная проверка при изменении фона.
- **Pytest:** 8 passed, 1 предупреждение Starlette о `httpx` TestClient (запуск через `.venv` основного checkout; глобальный Python не содержит FastAPI). Ruff: `All checks passed`.

## 6. Кадры и CPU (headless Chromium, 1440×900)

- 3 секунды на hero с работающим Canvas-паром: 181 кадр, **60,31 fps**, средний интервал 16,58 мс, p95 16,8 мс, максимум 17,4 мс; кадров >33,4 мс — 0, >50 мс — 0.
- CDP Performance за те же 3 с: TaskDuration +0,0267 с (≈0,9% времени), ScriptDuration +0,0155 с, RecalcStyleDuration +0,0016 с, LayoutDuration 0, JSHeapUsedSize +102 572 байта.
- Это холостой hero на M4; показатели не описывают сцену с 3D, мобильные устройства и throttling. Для WebKit fps не измерялся.

## 7. Чего baseline не покрывает

- Полевые LCP/CLS/INP, реальные сети, реальные iOS/Android-устройства, нагрев и батарея.
- Полный Lighthouse-прогон для WebKit/Firefox; Firefox в этом окружении не запустился (ошибка запуска браузера).
- Автоматическая проверка контраста на градиентах (axe `incomplete`), скринридеры, голосовое управление.
- Проверка 3D-сцены, которой на момент baseline не существует.

## 8. Бюджеты для Warm Serenity 3D

Бюджеты — цели для последующих задач; при первом же превышении зафиксировать причину в `PERFORMANCE.md`.

| Метрика | Бюджет |
|---|---|
| Lighthouse Performance (mobile) | ≥ 85 |
| Lighthouse Accessibility / SEO | 100 / 100 |
| Lighthouse Best Practices | ≥ 95 |
| LCP (mobile lab) | ≤ 2,5 с |
| CLS | ≤ 0,01 (цель 0) |
| TBT (mobile lab) | ≤ 200 мс |
| Начальный JS до 3D-загрузки | ≤ 45 КБ gzip |
| Ленивый 3D-чанк (Three.js + код сцены) | ≤ 500 КБ gzip (Three.js 0.188.0 module+core ≈ 423 КиБ gzip; D-020); декодеры — по требованию |
| CSS (все стили главной) | ≤ 50 КБ gzip |
| Шрифты главной | ≤ 70 КБ |
| Стартовая передача до 3D | ≤ 300 КБ (как в baseline) |
| Hero с 3D: MEDIUM | ≤ 600 КБ до взаимодействия, без видео |
| Hero с 3D: HIGH | ≤ 900 КБ до взаимодействия, без видео |
| Hero с 3D: ULTRA | ≤ 1,8 МБ до взаимодействия, без видео |
| Модели hero | ≤ 3 МБ суммарно |
| Текстуры hero | LOW ≤ 0,5 МБ; MEDIUM ≤ 1,5 МБ; HIGH ≤ 4 МБ; ULTRA ≤ 8 МБ |
| FPS / frame time | desktop 60 fps (p95 ≤ 20 мс); mobile 50–60 fps (p95 ≤ 22 мс); LOW ≥ 30 fps (p95 ≤ 33 мс) |
| Долгие кадры при скролле | 0 кадров > 50 мс на HIGH/ULTRA desktop; на LOW — минимизировать |
| Память/GPU | нет устойчивого роста heap/контекстов после 10 циклов прокрутки и 5 минут работы |
| WebGL-контексты | ровно 1 на страницу |
| rAF-циклы 3D | ровно 1; остановлен при скрытой вкладке/паузе/вне вьюпорта |

## 9. Методика последующих сравнений

1. Собрать пакет из текущего коммита тем же `package_site.py`, проверить `check_site.py`.
2. Запустить локальный HTTP-сервер на фиксированном порту; для Lighthouse использовать один и тот же Chrome/пресеты (mobile + desktop), холодный кэш, минимум 3 прогона и медиану; сохранять JSON/HTML.
3. Playwright: те же 9 ширин и браузеры (Chromium/WebKit), hero + full-page скриншоты, console errors, overflow, resource summary, rAF-замер 3 с, CDP Performance, сценарии reduced motion/no-JS/WebGL-off/context-lost/pause/scroll up-down.
4. Для 3D отдельно записывать: tier качества, число draw calls/треугольников, размеры загруженных ассетов, время инициализации, frame time p95, количество контекстов/rAF, потребление heap до/после dispose.
5. Тяжёлые артефакты складывать в `~/Develop/archive/agent-runs/massage_site/<date>-<task>/baseline/`; в `PERFORMANCE.md` добавлять таблицу «до/после» с датой, коммитом, инструментами и условиями. Не смешивать локальные и полевые метрики.

## 10. Артефакты baseline

Тяжёлые артефакты SPA-000 (36 скриншотов, Lighthouse JSON/HTML, `browser.json`, `axe.json`, скрипт) сохранены вне публичного пакета:

`~/Develop/archive/agent-runs/massage_site/2026-12-26-spa-000/baseline/`

## 11. SPA-002 — ядро 3D и Scene Lab (2026-12-26)

Условия: Apple M4, macOS, headless Chromium 145 (Playwright 1.58.2, `--use-angle=metal --ignore-gpu-blocklist --enable-gpu`), ANGLE Metal Renderer: Apple M4. Пакет — `scripts/package_scene_lab.py`, раздан под project subpath `/massage_site/`. Это **CPU/rAF pacing** в headless-браузере, а не GPU-таймер и не замер реального iPhone.

| Метрика (1280×800, DPR 1, ULTRA) | Значение |
|---|---:|
| Темп кадров за 3,75 с | 60,0 fps (16,65 мс avg / 17,7 мс p95) |
| Drawing buffer | 1280×800 = 1 024 000 px (бюджет 4 200 000) |
| Draw calls / triangles | 7 / 36 352 |
| Geometries / textures | 4 / 4 |
| Init (12 циклов, среднее) | 50,0 мс (без сна) |
| Активных WebGL-контекстов / незавершённых rAF после 12 циклов | 0 / 0 (максимум rAF одновременно — 1) |
| Listeners после 12 циклов init/dispose | возврат к baseline (0) |

Матрица качества (1280×800, DPR 1; в реальном DPR 2 pixel budget дополнительно снижает ratio):

| Tier | DPR cap | Pixel budget | Segments | Тени | Triangles | Draw calls |
|---|---:|---:|---:|---|---:|---:|
| ULTRA | 2,0 | 4,2 Мп | 64 | PCF 2048 | 36 352 | 7 |
| HIGH | 1,75 | 3,2 Мп | 48 | PCF 1024 | 20 352 | 7 |
| MEDIUM | 1,5 | 2,2 Мп | 36 | PCF 1024 | 11 376 | 7 |
| LOW | 1,25 | 1,4 Мп | 24 | Basic 512 | 5 024 | 7 |

- Проверка pixel budget на 1440×900 DPR 2: ULTRA → ratio 1,8, buffer 2592×1620 = 4 199 040 px ≤ 4,2 Мп; HIGH → ratio 1,571 (DPR cap 1,75 урезан бюджетом), buffer ≤ 3,2 Мп; LOW → ratio ≤ 1,25, buffer ≤ 1,4 Мп.
- Headless Chromium по умолчанию (без GPU-флагов) не имеет WebGL2 и корректно уходит в STATIC `no-webgl2`; автотесты выбирают рабочий backend (`angle-metal`, fallback `swiftshader`) и печатают его. WebKit headless в этом окружении дал реальный WebGL2 (7 draw calls, 36 352 треугольника) и прошёл smoke-проверки.
- `three.module.js` + `three.core.js`: 675 006 + 1 500 994 байт raw, ≈ 423 КиБ gzip; в production-пакет SPA-002 не входят (подключение — SPA-011, явный allowlist `SCENE_RUNTIME`). OrbitControls (41 008 байт) загружается только в Scene Lab динамическим импортом после готовности сцены.

Команды воспроизведения:

```bash
node --test tests/browser/*.test.mjs          # 27 тестов: ядро + Chromium/WebKit smoke
node tests/browser/scene-lab-qa.mjs            # скриншоты, видео, JSON, отчёт, ZIP в архиве
python3 scripts/package_scene_lab.py <out> && python3 scripts/check_site.py --allow-dev <out>
```

Артефакты SPA-002: `~/Develop/archive/agent-runs/massage_site/2026-12-26-spa-002/` (скриншоты desktop/mobile/clean/wireframe/HUD, `quality-comparison/`, `scene-lab-demo.webm`, `browser-qa.json`, `performance.json`, `SPA-002_REPORT.md`, `SPA-002-review.zip`). Реальные мобильные устройства, нагрев/батарея и GPU-время остаются вне этого замера.

## 12. SPA-003/SPA-004 — свет, камера, камни (2026-12-27)

Условия: те же (Apple M4, headless Chromium, `angle-metal`, пакет `package_scene_lab.py`, subpath `/massage_site/`). CPU/rAF pacing, не GPU-таймер.

| Метрика (1280×800, DPR 1, ULTRA) | SPA-002 (демо) | SPA-004 (hero) |
|---|---:|---:|
| Темп кадров | 60,0 fps (16,65/17,7 мс) | 60,0 fps (avg ~16,6 / p95 18,7 мс) |
| Draw calls | 7 | 13 |
| Triangles | 36 352 | 12 964 |
| Geometries / textures | 4 / 4 | 8 / 8 |
| Активных контекстов / rAF после 12 циклов | 0 / 0 | 0 / 0 |

Матрица качества (1280×800, DPR 1):

| Tier | Segments → LOD detail | Треугольники (5 камней + капли) | Капли (InstancedMesh) | Тени | Draw calls |
|---|---|---:|---:|---|---:|
| ULTRA | 64 → 5 | 12 964 | 72 | PCF 2048 | 13 |
| HIGH | 48 → 4 | 8 844 | 48 | PCF 1024 | 13 |
| MEDIUM | 36 → 3 | 5 124 | 24 | PCF 1024 | 13 |
| LOW | 24 → 2 | 2 604 | 10 | Basic 512 | 13 |

- LOD: `PolyhedronGeometry` даёт 20·(detail+1)² граней на камень: 180/320/500/720; уровни 2/3/4/5 по segments 24/36/48/64.
- DPR 2 (1440×900): ratio 1,8, buffer 2592×1620 = 4 199 040 px ≤ 4,2 Мп ✓.
- 10 циклов «композиция × качество»: счётчики geometries/textures стабильны, 0 глубоких пересечений.
- Проверка контактов: raycast-посадка (центр + 4 точки опоры) + объёмная raycast-проверка проникновений (не AABB); легитимные опоры «камень на камне» не считаются пересечением.
- Визуальные метрики (PIL-анализ скриншотов, 160×100 downsample): desktop zen-stack — верх кадра 24,9 lum (тёплый градиент фона), центр 73,3 (освещённые камни), низ 121,4; mobile 390×844 — верх 41,6 (фон), центр 29,3 (базальт на тёплом фоне), black-доля 0,51 (тёмная SPA-сцена с живым фоном).
- Тон-маппинг ACES/AgX/Neutral переключается на рендерере; центр кадра: 73,3 / 79,1 / 63,3 lum соответственно.

Команды воспроизведения:

```bash
node --test tests/browser/*.test.mjs          # 36 тестов: ядро + Scene Lab + hero-world
node tests/browser/hero-world-qa.mjs           # QA-артефакты SPA-003/SPA-004 в архиве
```

Артефакты: `~/Develop/archive/agent-runs/massage_site/2026-12-26-spa-004/` (`tone-mapping/`, `quality-comparison/`, `compositions/`, `material-iterations/`, 3 видео, `browser-qa.json`, `performance.json`, `SPA-004_REPORT.md`, `SPA-004-review.zip`).

## 13. SPA-004A — Zen Ritual (2026-12-27)

Условия: Apple Silicon arm64, Node 24.22.2, Chromium 145.0.7632.6, headless WebGL2 `angle-metal`, viewport 1280×800. FPS/frame time — CPU/rAF pacing; это не GPU-время и не гарантия реального устройства. Расширение GPU timer query доступно, но замер не реализован. `performance.memory` доступен в Chromium и показывает heap после прогрева; это моментальный размер, не soak/leak-тест.

| DPR | Tier | FPS | avg ms | p95 ms | Calls | Renderer tris | Geometries | Textures | Buffer px | Heap MB |
|---:|:---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | ULTRA | 60.0 | 16.67 | 18.6 | 17 | 212 500 | 10 | 5 | 1 024 000 | 14.3 |
| 1 | HIGH | 59.9 | 16.70 | 18.6 | 17 | 129 836 | 10 | 5 | 1 024 000 | 14.3 |
| 1 | MEDIUM | 60.0 | 16.66 | 18.5 | 17 | 56 268 | 10 | 5 | 1 024 000 | 14.3 |
| 1 | LOW | 60.0 | 16.66 | 18.6 | 17 | 25 956 | 10 | 5 | 1 024 000 | 14.3 |
| 2 | ULTRA | 60.0 | 16.67 | 18.6 | 17 | 212 500 | 10 | 5 | 4 096 000 | 19.3 |
| 2 | HIGH | 60.1 | 16.64 | 18.5 | 17 | 129 836 | 10 | 5 | 3 136 000 | 19.3 |
| 2 | MEDIUM | 60.0 | 16.67 | 18.6 | 17 | 56 268 | 10 | 5 | 2 197 500 | 19.3 |
| 2 | LOW | 60.0 | 16.68 | 18.5 | 17 | 25 956 | 10 | 5 | 1 398 760 | 19.3 |

LOD: horizontal segments 144/112/72/48; each stone uses 25 056/15 008/6 192/2 688 triangles. Droplets remain in one `InstancedMesh` with 28/22/14/8 instances by tier. The renderer-reported whole-scene triangle count is recorded separately above and includes the active scene/pass accounting; do not infer per-stone cost from that figure.

Support validation uses an independent 7×7 grid over each flattened contact pad, raycasting the stone underside against its selected support surface. Bottom samples are cached per generated tier geometry; the browser test requires at least 12 valid support samples and checks the expected slate/stone support chain in all three compositions.

### Droplet shading comparison

Matched ULTRA / DPR 1 / 1440×900 / DETAIL captures, same stone composition and wetness settings:

| Mode | CPU/rAF FPS | avg ms | p95 ms | Calls | Renderer tris | Geometries | Textures |
|---|---:|---:|---:|---:|---:|---:|---:|
| Fresnel | 59.9 | 16.69 | 18.1 | 16 | 187 444 | 10 | 5 |
| Transmission | 58.0 | 17.23 | 18.5 | 23 | 263 318 | 10 | 6 |

Both produce readable small highlights at the tested macro pose; Fresnel is the default because the extra transmission draw/material path did not provide a compelling visual improvement at this scale. The short headless timing is noisy and does not establish a real-device GPU delta. Visual pairs are `10-macro-droplets.png` and `10-macro-droplets-transmission.png`.

Compared with the saved SPA-004 ULTRA/DPR1 baseline (13 calls / 12 964 reported triangles), SPA-004A records 17 calls / 212 500 triangles. Scene scope and stone detail budgets differ, so this is a renderer-counter comparison, not a quality score or like-for-like performance regression.

Browser suite: `node --test tests/browser/*.test.mjs` — 43/43 pass. Production package check and Scene Lab package check pass. Python checks used the existing main-checkout `.venv` interpreter against this worktree: `pytest -q` — 23 passed (one Starlette/httpx deprecation warning); `ruff check .` — clean. No dependencies were installed. Full artifacts: `~/Develop/archive/agent-runs/massage_site/2026-12-27-spa-004a/` (`SPA-004A_REPORT.md`, both JSON files, screenshots, three videos, review ZIP).

## SPA-004B — художественное восстановление Zen Ritual (2026-12-27)

Apple M4, Chromium headless ANGLE Metal, viewport 1280×800. rAF 144 интервала (~2,4 с), GPU `EXT_disjoint_timer_query_webgl2` — отдельные 12 валидных замеров host.render на профиль; не измерение физического iPhone, батареи или длительного нагрева. Сравнение со сводкой SPA-004A (другая длительность выборки, GPU timer ранее не измерялся).

| DPR | Tier | FPS до → после | p95 rAF ms до → после | Треугольники до → после | GPU median/p95 ms |
|---:|:---|---:|---:|---:|---:|
| 1 | ULTRA | 60 → 60.00 | 18.6 → 17.3 | 212500 → 216852 | 3.937/6.662 |
| 1 | HIGH | 59.9 → 60.00 | 18.6 → 17.4 | 129836 → 134188 | 4.110/13.325 |
| 1 | MEDIUM | 60 → 60.00 | 18.5 → 17.3 | 56268 → 60620 | 2.675/10.829 |
| 1 | LOW | 60 → 60.00 | 18.6 → 17.4 | 25956 → 30308 | 6.857/10.977 |
| 2 | ULTRA | 60 → 60.00 | 18.6 → 17.2 | 212500 → 216852 | 9.239/16.732 |
| 2 | HIGH | 60.1 → 60.00 | 18.5 → 17.4 | 129836 → 134188 | 8.748/12.185 |
| 2 | MEDIUM | 60 → 60.00 | 18.6 → 17.2 | 56268 → 60620 | 7.281/8.191 |
| 2 | LOW | 60 → 60.01 | 18.5 → 17.2 | 25956 → 30308 | 6.548/6.904 |

17 draw calls, 10 геометрий и 6 текстур (ранее 10/5); общий 64³ RGBA volume с mip ~1,14 МиБ номинально, без сетевой загрузки. DPR cap / pixel budget сохранены (ULTRA/DPR2 4 096 000 px). JS сцены и Three.js с OrbitControls: 2 335 209 → 2 341 024 байт raw, gzip файлов 473 282 → 475 699 байт; локальный несжатый transfer Chromium ~2,39 МБ. Production побайтно прежний. Все 45 browser tests (включая 12 dispose-циклов, 10 tier/composition-циклов, новый shared volume и direct ORBIT), 23 pytest, Ruff, оба упаковочных валидатора — PASS. Итоговый `performance.json`, `browser-qa.json`, рендеры/видео и отчёт — в архиве SPA-004B. Изменение ORBIT сделано после замеров CINEMATIC, путь CINEMATIC и остальные визуальные настройки не изменились; отдельная финальная проверка ORBIT и видео выполнены.

## SPA-005/006 — Living Flame & Water (2026-12-27)

Apple M4, Chromium headless ANGLE Metal, viewport 1280×800. Свежий baseline снят с изолированной статической сборки принятого SPA-004B (5324de9). Для каждого случая 2 с прогрева, 5 с CPU/rAF pacing (~301 интервал), затем отдельно 48 валидных EXT_disjoint_timer_query_webgl2 сэмплов всего кадра, включая proxy reflection pass при его наличии. Реальный DPR из renderer, не номинальный device DPR. Это локальный M4, не физический iPhone/thermal soak. GPU clocks и фоновые процессы меняются; малые разницы не являются доказательством причинного ускорения.

| Device → render DPR | Tier | FPS итог | p95 rAF ms | GPU baseline median/p95 ms | GPU итог median/p95 ms | Main tris baseline → итог |
|---|---|---:|---:|---:|---:|---:|
| 1 → 1.00 | ULTRA | 60.01 | 17.30 | 7.49/7.58 | 10.39/10.64 | 216852 → 230470 |
| 1 → 1.00 | HIGH | 60.00 | 17.30 | 8.83/9.38 | 8.78/8.92 | 134188 → 143102 |
| 1 → 1.00 | MEDIUM | 60.00 | 17.50 | 5.80/6.62 | 8.18/8.40 | 60620 → 65822 |
| 1 → 1.00 | LOW | 60.00 | 17.30 | 5.19/5.81 | 7.17/7.25 | 30308 → 33590 |
| 2 → 2.00 | ULTRA | 60.00 | 16.90 | 10.70/12.66 | 11.30/12.83 | 216852 → 230470 |
| 2 → 1.75 | HIGH | 60.00 | 17.10 | 11.38/12.18 | 12.26/13.31 | 134188 → 143102 |
| 2 → 1.47 | MEDIUM | 60.00 | 17.10 | 10.46/11.43 | 11.91/12.79 | 60620 → 65822 |
| 2 → 1.17 | LOW | 60.00 | 17.20 | 6.39/7.81 | 9.33/9.45 | 30308 → 33590 |

Все восемь комбинаций около 60 FPS; GPU p95 полного кадра 7,25–13,31 мс на этой машине. Main render calls 17 → 24, ULTRA 216 852 → 230 470 triangles (+6,28%); дополнительные draw calls proxy pass выполняются не каждый кадр и не входят в main renderer counters, но входят в GPU query. Камни и их LOD не уменьшены.

| Tier | Reflection AUTO | Target | Максимальная частота обновления при спокойной камере | Ripple pool |
|---|---|---:|---:|---:|
| ULTRA | hybrid | 384² | 14 Hz | 6 |
| HIGH | hybrid | 240² | 10 Hz | 4 |
| MEDIUM | analytic | 0 | 0 | 3 |
| LOW | analytic | 0 | 0 | 2 |
| STATIC | fallback | 0 | 0 | 0 |

В ручном PLANAR на нижних tier используются 144²/96², 8/6 Hz; переинициализация только при смене размера/режима, обновление вне расписания допускается после скачка камеры или изменения объектов. Один target, без второго WebGLRenderer, повторного PMREM или полноразмерной копии. Оптимизация после первого замера: ранний discard при opacity=0 без визуальных изменений, ветка без расчёта отражений при reflectionStrength=0, реальная частота колец через uniform. Сопоставимые до/после замеры сохранены в performance-before-optimization.json и performance.json; изменения p95 разнонаправленные, вывод об ускорении каждого tier не делаем.

### Абляции HIGH/device DPR2 (фактический 1,75)

| Случай | GPU median/p95 ms | FPS | Main calls / triangles |
|---|---:|---:|---:|
| Только камни | 11.09/12.69 | 60.00 | 17 / 134188 |
| Камни + воск, без пламени/света | 11.33/12.59 | 60.00 | 21 / 139086 |
| Свеча + пламя, свет 0 | 11.47/12.48 | 60.00 | 24 / 140512 |
| Свеча + пламя + свет | 11.84/12.67 | 60.01 | 24 / 140512 |
| Вода, отражения 0, свеча выключена | 12.93/13.33 | 60.00 | 17 / 136778 |
| Камни + вода, без свечи | 12.89/13.47 | 60.00 | 17 / 136778 |
| Полная сцена, отражения 0 | 11.73/13.36 | 60.00 | 24 / 143102 |
| Полная сцена, ANALYTIC | 12.56/13.52 | 60.00 | 24 / 143102 |
| Полная сцена + активные круги | 9.78/12.76 | 60.00 | 24 / 143102 |

Это реальные варианты сцены, не арифметическое разложение суммарных миллисекунд: кадр без свечи слегка меняет кадрирование, GPU частота и шум различаются. Для анализа отдельно показаны воск, пламя, point light, вода без отражений и с ними, аналитический вариант и живые круги.

Дополнительный повтор full-ripples после ограничения hit-test видимой частью воды: 48 GPU samples, median 9,78/p95 12,76/max 16,28 мс, 60 FPS, 3 активных круга; raw JSON сохранён в ripple-recheck.

QA: 50 browser tests, 23 pytest, Ruff, оба упаковочных валидатора; публичная сборка побайтно совпадает с SPA-004B. Детерминированные кадры SPA-004B и новая сцена с candle=0/water=0 идентичны: 0 из 1 573 352 изменённых пикселей (1672×941). Проверки включают 12 init/dispose, 10 tier/composition cycles, конечные uniforms, остановку/возобновление общего цикла, 3×32 луча под корпусом свечи, контекст lost/restored, fixed buffer и touch без перехвата прокрутки вне ORBIT. Артефакты и полный JSON — ~/Develop/archive/agent-runs/massage_site/2026-12-27-spa-006/.

## SPA-007 — Ambient Thermal Steam (2026-12-27)

Apple M4, Chromium ANGLE Metal, viewport 1280×800; принятая SPA-006 647c5ff повторно измерена в изолированном пакете с одинаковыми камерой, качеством и фактическим DPR. Каждый случай: 2 с прогрева, 5 с CPU/rAF pacing (~301 интервал), затем отдельно 48 EXT_disjoint_timer_query_webgl2 сэмплов всего GPU-кадра, включая reflection pass. Физический iPhone и длительный нагрев не тестировались. Малые разницы зависят от GPU clocks и фоновой нагрузки.

| Device → render DPR | Tier | FPS итог | rAF p95 ms | Baseline GPU median/p95 ms | Steam GPU median/p95 ms | Main tris baseline → итог |
|---|---|---:|---:|---:|---:|---:|
| 1 → 1.00 | ULTRA | 60.01 | 17.50 | 7.67/11.61 | 10.34/10.82 | 230470 → 255670 |
| 1 → 1.00 | HIGH | 60.01 | 17.50 | 8.76/10.19 | 10.56/11.74 | 143102 → 160622 |
| 1 → 1.00 | MEDIUM | 60.00 | 17.30 | 8.20/9.80 | 10.76/12.12 | 65822 → 72122 |
| 1 → 1.00 | LOW | 60.00 | 17.60 | 7.12/7.26 | 8.91/11.12 | 33590 → 35710 |
| 2 → 2.00 | ULTRA | 60.00 | 17.60 | 10.95/11.91 | 11.51/12.66 | 230470 → 255670 |
| 2 → 1.75 | HIGH | 59.99 | 17.20 | 10.95/12.01 | 12.64/13.91 | 143102 → 160622 |
| 2 → 1.47 | MEDIUM | 60.00 | 17.10 | 11.13/12.64 | 11.58/12.86 | 65822 → 72122 |
| 2 → 1.17 | LOW | 59.99 | 17.40 | 9.30/10.96 | 9.44/10.62 | 33590 → 35710 |

Все 8 сочетаний ~60 FPS, GPU p95 полной сцены 10,62–13,91 мс. HIGH/DPR2: off 10,71/12,18 ms, all 12,64/13,91 ms, приращение median +1,93 и p95 +1,73 мс ориентировочно (в пределах цели 2–3 мс). Свежий SPA-006 HIGH/DPR2 10,95/12,01. Main calls 24→27. Никаких изменений камней, свечи, сланца или воды. SPA-007 добавляет три draw calls, 3 tier-dependent геометрии, одну общую R8 32³ noise tile (~32 KiB raw), ноль новых render targets; ограниченные объёмы вместо fullscreen ray marching.

### Абляции HIGH/device DPR2 (фактический 1,75)

| Случай | GPU median/p95 ms | FPS | Main calls / triangles |
|---|---:|---:|---:|
| SPA-007, весь пар off | 10.71/12.18 | 60.00 | 24 / 143102 |
| Только Hot Stone Steam | 10.30/13.37 | 60.00 | 25 / 158222 |
| Только Thermal Water Mist | 10.86/12.11 | 60.01 | 25 / 144542 |
| Только Ambient Haze | 10.56/11.57 | 60.00 | 25 / 144062 |
| Все слои + круги воды | 9.45/12.63 | 60.00 | 27 / 160622 |
| Все слои + локальное завихрение | 10.94/11.88 | 60.00 | 27 / 160622 |

При включении всех эффектов с кругами воды подтверждены 3 активных ripple, с интерактивом пара 2 активных события и 4 принятых события. Абляции не следует складывать или вычитать как точные издержки из-за вариативности GPU. Рекомендация NATURAL; THERMAL для WATER detail. LOW сохраняет пар меньшим числом оболочек и ячеек; STATIC/reduced-motion fallback.

Полная регрессия 56 browser tests + 23 pytest, Ruff, production packaging и Scene Lab check_site.py — PASS. Production побайтно совпадает с SPA-006. Строгий frozen контроль при flame/water time=0 и steam=0 (1672×941): 0 изменённых пикселей из 1 573 352, max channel delta=0. Проверены реальные mouse/touch, отсутствие смешивания событий с ripple, progress=0 без обратного времени, пауза, context restore, буфер и стабильность ресурсов. Артефакты: ~/Develop/archive/agent-runs/massage_site/2026-12-27-spa-007/; сырые данные performance.json. Проверены шесть MP4 H.264 (27/10/10/10/10/20 с, 25 FPS записи, без аудио); 12 preview URL HTTP200 + ready, .git/config HTTP404.

## SPA-011 — реальный Hero в статическом пакете (2026-12-27)

Lighthouse 13.8.0, Chrome headless с включённым WebGL (ANGLE Metal), по три независимых прогона каждого профиля до и после. Сравнение со статическим production-пакетом SPA-004B (его публичный HTML/CSS оставался неизменным до SPA-011). Медианы:

| Профиль | Performance до → после | Accessibility | Best Practices | SEO | LCP до → после | CLS | TBT до → после |
|---|---:|---:|---:|---:|---:|---:|---:|
| Mobile | 100 → 78 | 100 | 100 | 100 | 1502 → 902 ms | 0 | 0 → 992 ms |
| Desktop | 100 → 73 | 100 | 100 | 100 | 462 → 326 ms | 0 | 0 → 848 ms |

Бюджет Performance ≥85/TBT <150 ms не достигнут. Пилотная мобильная инициализация на ULTRA давала 70 и ~11,4 с TBT; мобильный старт MEDIUM, ограничение 30 fps и разделение инициализации/compileAsync дали 75–79 в пилотах. Финальные мобильные прогоны 72/78/79; desktop 73/73/72. Это не production-release gate. Длинная задача в `scene/app.js` при первом создании/компиляции мира — основная причина; постоянный рендер не является узким местом на M4. Дальнейшее профилирование PMREM/geometry/shader startup и проверка на реальных мобильных устройствах необходимы до публикации.

Chromium headless **ANGLE Metal Apple M4**, именно текущий production-пакет, AUTO, 5 с CPU/rAF pacing, 48 валидных GPU timer query на профиль (включая reflection pass):

| Viewport / DPR | Tier / render DPR | rAF/render FPS | CPU pacing p95, ms | GPU p95, ms | Draw calls | Triangles |
|---|---|---:|---:|---:|---:|---:|
| 1280×800 / 1 | ULTRA / 1 | 60,0 | 18,2 | 11,48 | 27 | 255670 |
| 1280×800 / 2 | ULTRA / 2 | 60,0 | 17,9 | 11,44 | 27 | 255670 |
| 390×844 / 2 | MEDIUM / 1,5 | 30,0 | 34,7 | 8,16 | 27 | 72122 |
| 430×932 / 3 | MEDIUM / 1,5 | 30,0 | 34,6 | 8,39 | 27 | 72122 |

Мобильный профиль использует аналитические отражения вместо PLANAR и ограничивает render cadence, не скрывает реальную сцену. Мобильный viewport/DPR эмулирован на M4, не является измерением физического телефона. Сырые метрики и все 12 Lighthouse JSON — в `~/Develop/archive/agent-runs/massage_site/2026-12-27-spa-011/`.

Размер публичного пакета 4,65 → 7,33 MB (включая существующее видео/медиа); scene/vendor runtime 2,36 MB raw, ~491 KB gzip JS. Responsive WebP 25–72 KB (один подходящий вариант), JPEG fallback 119 KB. Холодная HTTP-загрузка на локальном сервере без сжатия, после готовности Hero: 2,53–2,58 MB transferSize; это не измерение сети посетителя, gzip возможен на хостинге. Полное intro-видео не загружается до нажатия. A11y Lighthouse 100/100, axe 0 нарушений на 1280×800 и 390×844 (по 2 incomplete требуют ручной оценки).

## SPA-011A — восстановление бюджета startup (2026-12-27)

Сравнение двух реальных production-пакетов, база `f042a4c` и SPA-011A. Lighthouse 13.8.0, Chrome ANGLE Metal, по пять независимых прогонов каждого профиля **до и после**, медианы:

| Профиль | Performance | TBT, ms | LCP, ms | CLS | A11y / BP / SEO |
|---|---:|---:|---:|---:|---:|
| Mobile | 78 → 99 | 997,16 → 116,50 | 902,54 → 901,90 | 0 → 0 | 100 / 100 / 100 |
| Desktop | 72 → 100 | 878,00 → 3,47 | 242,14 → 242,15 | 0 → 0 | 100 / 100 / 100 |

Исторические SPA-011 (3 прогона) — 78/73 и TBT 992/848 ms; свежая база слегка отличается на desktop из-за повторного замера. Целевой бюджет **90+/TBT <150 ms** достигнут в обоих профилях, без специального режима Lighthouse.

Основное узкое место: вычисление контактов и размещения четырёх процедурных камней ~400 ms, а не генерация вершин (~30–37 ms). Офлайн-расчёт 12 стандартных раскладок использует исходные raycast, генерирует компактный 11 014-байтный JS-модуль с координатами, контактными метриками и framing; исходная геометрия и алгоритм динамических нестандартных раскладок сохранены. Тест сравнивает независимые вычисления всех 12 сочетаний, вершины, индексы и матрицы капель. Поэтапное создание мира с `scheduler.yield()` (timer fallback в WebKit) убирает длинный синхронный блок. Каждая построенная стадия имеет LIFO-очистку при отмене; Scene Lab сохраняет синхронный контракт.

Холодная/повторная навигация (локальный HTTP, отдельный Chromium-профиль, mobile CPU 4×): WebGL ready desktop 671→247 / 578→174 ms; mobile 871→485 / 744→338 ms. Реальный GPU M4 ANGLE Metal, 48 timer queries: desktop ~60 FPS, p95 10,81 / 11,76 ms; mobile ~30 FPS, p95 6,03 / 7,00 ms (эмуляция viewport/DPR, не физический телефон). Chrome trace mobile longest renderer RunTask 586→51 ms. Pixel diff при нулевом времени и идентичной камере: desktop 0/1 296 000 и mobile 0/1 316 640 изменённых пикселей.

PMREM: изолированное измерение полного prefiltered cube 256×256, 6 mip levels, 6 faces, RGBA16F — 4,19 MB raw / 1,06 MB gzip, CPU обычно 8–21 ms на тёплом кэше, GPU 24–27 ms. Холодный первичный замер включал ~294 ms вызова PMREM; это вариативная инициализация/компиляция, не постоянная нагрузка. Вариант без предварительной компиляции copy shader не подтвердил устойчивого выигрыша. Офлайн PMREM не внедрён: значительный payload и риск переносимости при уже достигнутом бюджете. KHR_parallel_shader_compile поддержан на M4, существующий compileAsync сохранён. Worker / новый bundler не нужны: после bake и yield основной барьер снят, геометрия мала, размер runtime вырос только на generated layout + orchestration.

69 browser tests + 23 pytest, Ruff clean; axe 0 после завершения анимации, одинаковый ранний контраст CTA 4,37:1 при opacity 0,76 на исходном и новом пакете (существующая CSS-анимация, визуально не изменена). Физический iPhone ещё не проверен. Артефакты: `~/Develop/archive/agent-runs/massage_site/2026-12-27-spa-011a/`. Production/main не изменены.

## SPA-012–014 — содержательные секции (2026-12-27)

Lighthouse 13.8.0, Chrome headless ANGLE Metal, по пять независимых прогонов каждого профиля (увеличено с 3 из-за холодного мобильного выброса). Сравнение с измеренным SPA-011A:

| Профиль | Performance | TBT, ms | LCP, ms | CLS | A11y / BP / SEO |
|---|---:|---:|---:|---:|---:|
| Mobile | 99 → 99 | 116,5 → 144,5 | 902 → 1052 | 0 → 0 | 100 / 100 / 100 |
| Desktop | 100 → 100 | 3,47 → 0 | 242 → 282 | 0 → 0 | 100 / 100 / 100 |

Мобильные прогоны 73/99/98/99/100, TBT 1654/144,5/156,5/96/90,5 ms; первый холодный выброс сохранён, его длинная задача атрибутирована hero-motion.js, остальные в штатном диапазоне. Desktop 100 во всех пяти. Медианы выполняют цель 95+/TBT <150 ms без UA-фильтрации и искусственного отключения 3D. Внешняя сеть/физическое устройство не измерялись.

GPU M4 ANGLE Metal, 48 timer queries: 1280×800 DPR1/2 ULTRA ~60 FPS, p95 12,91/12,03 ms; mobile 390×844 и 430×932 MEDIUM ~30 FPS, p95 5,19/8,52 ms. Без изменения baked stone layout, PMREM, shader/camera или профилей. Один event-driven rAF для всей содержательной анимации, без дополнительных WebGL-контекстов.


## SPA-015–017 — cinematic finale (2026-12-27)

Lighthouse 13.8, 5 независимых mobile + 5 desktop Chrome headless M4 ANGLE Metal. Все 10 отчётов, trace и devtoolslog сохранены. Mobile Perf 97/99/99/100/99, TBT 182/105,5/97/91/115 ms; Desktop Perf 100 во всех, TBT 0 во всех. Холодный выброс SPA-014 (73, 1654 ms) не повторился в выборке, но это не доказывает невозможность повторения.

| Профиль | Performance | TBT ms | LCP ms | CLS | A11y / BP / SEO |
|---|---:|---:|---:|---:|---:|
| Mobile | 99 → 99 | 144,5 → 105,5 | 1051,90 → 1051,92 | 0 → 0 | 100 / 100 / 100 |
| Desktop | 100 → 100 | 0 → 0 | 282,05 → 282,12 | 0 → 0 | 100 / 100 / 100 |

GPU timer M4 ANGLE Metal, 48 валидных замеров на stage/profile; Hero→Finale p95 (мс): desktop 1280×800 DPR1 ULTRA 10,82→9,22; DPR2 12,79→12,24; mobile 390×844 DPR2 MEDIUM 6,12→4,79, 430×932 DPR3 6,94→5,47. Кадровый бюджет ~60/30 FPS. Один canvas переносится, вне stage loop не работает; 10 циклов 24/8 geometry/texture, 18 programs, 1 active context без роста. Пакет 72→75 файлов, 7 365 933→7 444 535 B, JS gzip 502 731→505 356 B; два новых оптимизированных WebP 56 880 B суммарно. 90/90 browser, 23/23 pytest, Ruff clean. Внешняя сеть/физический iPhone и длительный thermal benchmark не проверены. Артефакты в ~/Develop/archive/agent-runs/massage_site/2026-12-27-spa-017/.


## SPA-018–021 — финальный аудит RC1 (27–28 декабря 2026)

Runtime fix c993d43: подтверждённый P1 WebKit smooth focus scroll за открытым модальным окном; scoped отмена/guard, backdrop containment, нулевое смещение 0/30 против 1/12 и 437px до. Визуал и исходный GPU-код не менялись.

15 независимых Lighthouse 13.8 Chrome M4 ANGLE Metal, production pack с фактическим LEGACY_REPAIR_URL; все отчёты, devtoolslogs и 15 traces сохранены. Mobile Perf 98–100 (медиана 99), TBT 81–153,83 ms (медиана 103,5), LCP 1051,75 ms; Desktop Perf 100 во всех, TBT 0, LCP 281,984 ms. Accessibility/Best Practices/SEO 100 во всех, CLS 0. Сравнение SPA-017: 99/100, TBT 105,5/0, LCP 1051,9/282,1. Старый холодный выброс (73/1654) не повторился в 10 mobile запусках; это не гарантия невозможности повторения.

Отдельно фактический cold fresh 292,3 ms до WebGL ready, warm cache 153,8 ms и 0KiB resource transfer. CPU4× + 1,6Mbps/150 ms — ready 14 468 ms, initial LCP 1340 ms, max long task 52 ms; CPU6× без сети — ready 706,1 ms, max long task 72 ms. Локальный HTTP без gzip, поэтому сеть консервативна; HTML и CTA доступны до 3D. Неhero нижние якоря не грузят Three.js, при #contact stage finale ready ~893,8ms. Дубликатов URL resource entries в 13 профилях нет. Диагностический прогон marks: host 8,0, progressive world 49,5, PMREM 13,8, compileAsync 38,7 ms; без модификации релизного пакета и без примеси в LH.

Два независимых live stress по 610+ секунд и 30 stage циклов каждый: один context/renderer, 24 geometry, 8 textures, 18 programs, один reflection target, ~60 FPS, steady pending RAF=1, без прогрессирующего роста heap/CDP listeners. Физическое устройство/термобюджет не подтверждены. Firefox headless не смог запуститься в данной среде (RenderCompositorSWGL), не выдаётся за проверенный двигатель. Final browser regression 95/95 +23 pytest, Ruff clean, axe 26 фаз/диалогов без violations; 139 текстовых пиксельных проб проходят, 108 Tab visits без скрытого focus. Video-caption incomplete — вручную проверить наличие речи/значимого аудио и добавить точные субтитры при необходимости.

Фактическая Pages-сборка: 75 файлов / 7 419 453 B, без dev/скрытых файлов/локальных путей/типовых секретов; два независимых git archive дают одинаковый manifest SHA-256. Production 40 файлов / 4 621 922 B, исходные 23 медиа неизменны. Все артефакты и полные результаты в ~/Develop/archive/agent-runs/massage_site/2026-12-27-warm-serenity-3d-rc1/. RC1 CONDITIONAL GO, перед публикацией физический iPhone и решение владельца; remote main/deployment не изменены.
