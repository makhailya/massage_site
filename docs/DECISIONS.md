# Журнал архитектурных решений

Формат: ID, дата, статус (`accepted` — действует, `proposed` — ждёт утверждения, `superseded` — заменено новым ADR, `rejected` — отклонено). Решения SPA-000, заменённые утверждённой архитектурой SPA-001, сохранены для истории.

| ID | Дата | Статус | Решение |
|---|---|---|---|
| D-001 | 2026-12-26 | accepted | Хостинг и упаковка: GitHub Pages project subpath, существующий Python allowlist-пайплайн, без backend |
| D-002 | 2026-12-26 | superseded → D-015 | Исходное предложение: vanilla ES Modules + локальный Three.js + обязательный локальный GSAP/ScrollTrigger |
| D-003 | 2026-12-26 | superseded → D-016 | Исходное предложение: один `SceneHost` со scissor-stages и общим fixed canvas с первой реализации |
| D-004 | 2026-12-26 | superseded → D-017 | Исходное предложение: scroll-driven через ScrollTrigger `scrub: true` и независимый ambient |
| D-005 | 2026-12-26 | accepted | HTML-first и fallback; `prefers-reduced-motion`, no-WebGL2, `saveData`, ошибка и пауза до init → STATIC без импорта Three.js; ручная пауза не блокирует скролл |
| D-006 | 2026-12-26 | accepted | QualityManager: ULTRA/HIGH/MEDIUM/LOW/STATIC, DPR caps и pixel budget, адаптация по frame time с warm-up/p95/cooldown; auto только понижает tier |
| D-007 | 2026-12-26 | accepted | Один `FrameLoop`/один rAF; `elapsed` и `delta` для ambient; остановка вне вьюпорта, в скрытой вкладке и на паузе; `renderOnce()` без сдвига времени |
| D-008 | 2026-12-26 | accepted | Контент заморожен: цены, контакты, отзывы, фото и факты о мастере не меняются |
| D-009 | 2026-12-26 | accepted | Комбинированные ассеты: процедурная геометрия → собственные материалы/шейдеры → собственные Blender-модели → проверенные CC0 → иные совместимые лицензии с документированием |
| D-010 | 2026-12-26 | accepted | Явный учёт runtime-файлов; проверка статических/динамических JS-импортов и CSS `url()`; запрет dev-файлов в production |
| D-011 | 2026-12-26 | accepted | Разработка в изолированном worktree на ветке `feature/warm-serenity-3d`; production `main` не трогать |
| D-012 | 2026-12-26 | accepted | Документация на русском, компактная; агент читает только релевантные разделы |
| D-013 | 2026-12-26 | accepted | Тяжёлые QA-артефакты хранятся в архиве вне публичного пакета; в git — только сводные метрики и воспроизводимые скрипты |
| D-014 | 2026-12-26 | accepted | SPA-000 не меняет runtime, дизайн, зависимости и production; коммит только документации |
| D-015 | 2026-12-26 | accepted | Утверждённый стек: HTML5, CSS3, vanilla ES Modules, локальный Three.js 0.188.0, WebGL2, GLSL, Python-упаковка; GSAP не обязателен; Node.js — только dev-инструмент для браузерных тестов |
| D-016 | 2026-12-26 | accepted | Один `WebGLRenderer` принадлежит `SceneHost`; первый canvas — внутри Hero/Scene Lab; stage-сцены и fixed canvas со scissor откладываются до реальной необходимости |
| D-017 | 2026-12-26 | accepted | Нативный `ScrollController`: progress `0..1` из фактической позиции прокрутки, полная обратимость, без hijacking; GSAP/ScrollTrigger — только по отдельному ADR при доказанной необходимости |
| D-018 | 2026-12-26 | accepted | Scene Lab и Debug HUD — dev-only (`dev/scene-lab/**`), не входят в production-пакет и не подключаются к `index.html`; HUD обновляется ~4 раза/с |
| D-019 | 2026-12-26 | accepted | Lifecycle учитывает BFCache: `pagehide(persisted=true)` приостанавливает без dispose, `pageshow(persisted=true)` возобновляет; `pagehide(persisted=false)` и `dispose()` освобождают всё; context lost/restored восстанавливает работу или даёт fallback |
| D-020 | 2026-12-26 | accepted | Three.js зафиксирован на 0.188.0 (npm `three@0.188.0`), MIT; хранятся официальные `three.module.js`, `three.core.js`, `OrbitControls.js` (dev), LICENSE и README с sha256 |
| D-021 | 2026-12-26 | accepted | Тестирование SPA-002: Python pytest для упаковки/проверок + Playwright (devDependency 1.58.2) для реальных WebGL browser smoke tests; Node не требуется для работы сайта и GitHub Actions |

## D-001 — GitHub Pages project subpath и allowlist-упаковка

- **Контекст:** сайт опубликован по `https://makhailya.github.io/massage_site/`; `package_site.py` уже умеет подменять абсолютные URL и собирать allowlist.
- **Решение:** сохранить URL и Python-пайплайн; все runtime-ссылки относительные, абсолютные URL — только canonical/OG/sitemap и подменяются упаковщиком.
- **Последствия:** новые runtime-файлы требуют явного включения; при публикации в корне домена robots создаётся автоматически, в project subpath — нет.

## D-002 — Исходное предложение стека (заменено D-015)

- **Контекст SPA-000:** существующий сайт — статический HTML/CSS/JS; предлагались ES Modules, Three.js и GSAP/ScrollTrigger.
- **Причина замены:** SPA-001 утвердил отказ от обязательного GSAP на первом этапе и локальный Three.js с динамическим импортом. React/Vue/Next отклонены окончательно.

## D-003 — Исходное предложение SceneHost со scissor (заменено D-016)

- **Контекст SPA-000:** hero, сертификат и финальная сцена должны выглядеть единым пространством, поэтому предлагался общий fixed canvas со scissor сразу.
- **Причина замены:** до появления реальных нескольких 3D-секций достаточно одного canvas внутри Hero/Scene Lab и одного renderer; преждевременная сложность не окупается.

## D-004 — Исходное предложение ScrollTrigger (заменено D-017)

- **Контекст SPA-000:** требовалась обратимая прокрутка и отдельное ambient-время.
- **Причина замены:** принцип разделения сохранён, но GSAP/ScrollTrigger не обязателен; SPA-001 утвердил нативный ScrollController.

## D-005 — HTML-first и STATIC

- **Контекст:** без JS, WebGL, ассетов и при reduced motion сайт должен выполнять основную функцию — знакомить с услугами и давать записаться.
- **Решение:** весь контент в HTML; `prefers-reduced-motion`, отсутствие WebGL2, `saveData`, ошибка инициализации и ручная пауза до старта → статический fallback, Three.js не импортируется, canvas/контекст не создаются. При уменьшении движения во время работы приложение освобождается и показывает fallback; при возврате настройки может инициализироваться снова. Ручная пауза после старта останавливает цикл, но сохраняет последний кадр и не блокирует скролл.
- **Последствия:** STATIC — полноценный профиль качества; тесты проверяют no-JS/no-WebGL/reduced motion/`saveData`.

## D-006 — QualityManager

- **Контекст:** разброс устройств велик; определять качество только по User-Agent ненадёжно.
- **Решение:** стартовый tier по безопасным признакам (viewport, DPR, WebGL2, `hardwareConcurrency`, `deviceMemory`), pixel budget и DPR caps; адаптация по реальному frame time с warm-up, p95, окном, гистерезисом и cooldown. Авто-режим только понижает tier; ручной выбор в Scene Lab отключает авто-адаптацию. FPS headless-браузера не считается доказательством реальной GPU-производительности.
- **Последствия:** каждый визуальный модуль поддерживает `applyQuality`; пороги и замеры — в `PERFORMANCE.md`.

## D-007 — Единый цикл кадров и пауза

- **Контекст:** в production сейчас есть отдельные rAF для шапки и пара, разные механизмы паузы.
- **Решение:** в 3D-подсистеме один `FrameLoop`; `start()` идемпотентен; `delta` ограничен; `elapsed`/`delta` идут только вперёд во время работы; при скрытии вкладки цикл остановлен, возврат сбрасывает таймер; `renderOnce()` обновляет статический кадр с `delta:0`. Запуск только при видимой сцене, видимой вкладке, отсутствии паузы/suspend/context lost.
- **Последствия:** SPA-011 связывает production-эффекты с этим контроллером; дублирующиеся rAF/слушатели запрещены.

## D-008 — Контент заморожен

- **Контекст:** сайт — личный сайт массажиста с реальными ценами, отзывами и контактами.
- **Решение:** не менять цены (1500/2000/2500 ₽), длительности, контакты, пять отзывов, скриншоты, фото, факты «5 лет практики», не добавлять выдуманные достижения/отзывы.
- **Последствия:** визуальные задачи не трогают контент; проверка diff контента входит в SPA-019/020.

## D-009 — Комбинированные локальные ассеты и лицензии

- **Контекст:** сайт не должен зависеть от CDN, платных сервисов и внешних 3D-платформ.
- **Решение:** приоритет источников: собственная процедурная геометрия → собственные материалы и шейдеры → собственные Blender-модели → проверенные CC0 → другие совместимые лицензии с документированием. Runtime-вендоры и ассеты только локально; Three.js (MIT), шрифты (OFL уже в репозитории), будущие модели/текстуры — с зафиксированной лицензией; GLB оптимизируется, текстуры — KTX2/WebP/HDR, декодеры локально. Blender-исходники не публикуются.
- **Последствия:** каждый ассет имеет источник/лицензию/размер в `PERFORMANCE.md` или `DECISIONS.md`.

## D-010 — Учёт runtime-файлов и проверка зависимостей

- **Контекст:** `check_site.py` проверял только HTML-ссылки; JS-импорты и CSS `url()` могли сломаться незаметно.
- **Решение:** production-пакет формируется по явному allowlist; `package_site.py` принимает `extra_files` для будущего явного подключения runtime-модулей; `check_site.py` проверяет статические `import`/`export from`, динамические `import('…')` со строковым литералом, CSS `url()`/`@import`, относительное разрешение путей, отсутствие dev-артефактов. Неиспользуемые `js/scene/**`, `js/vendor/**` и `demo-scene.js` в production по умолчанию не входят.
- **Последствия:** SPA-011 обязан явно перечислить подключаемые runtime-файлы; тесты упаковки обязательны.

## D-011 — Ветка и worktree

- **Контекст:** `main` — production; в репозитории уже есть другие ветки и worktree владельца.
- **Решение:** SPA-000–SPA-021 ведутся в отдельном worktree на `feature/warm-serenity-3d`; существующие ветки/worktree не изменяются и не удаляются; push/merge/deploy не выполняются.
- **Последствия:** SHA коммитов и путь фиксируются в `PROGRESS.md` и отчётах.

## D-012 — Документация для агентов

- **Контекст:** работают модели с разными лимитами контекста.
- **Решение:** `AGENTS.md` — краткая точка входа; `PROGRESS.md` — актуальный статус; детали — в тематических docs; не дублировать текст.
- **Последствия:** при завершении задачи обязательно обновлять `PROGRESS.md` и следующий шаг.

## D-013 — Хранение QA-артефактов

- **Контекст:** скриншоты, видео и отчёты тяжёлые и не должны попадать в публичный пакет.
- **Решение:** артефакты — в `~/Develop/archive/agent-runs/massage_site/<date>-<task-id>/`; в репозитории — сводка в `PERFORMANCE.md` и воспроизводимые QA-скрипты.
- **Последствия:** архив не участвует в `package_site.py` и не коммитится.

## D-014 — Границы SPA-000

- **Контекст:** задача — аудит и фундамент документации, а не реализация 3D.
- **Решение:** в SPA-000 runtime-код, CSS, HTML, зависимости и production не менялись; коммит `70c9f48` содержит только документы и `AGENTS.md`.
- **Последствия:** SPA-001 стартовала с чистой ветки.

## D-015 — Утверждённый стек (заменяет D-002)

- **Контекст:** SPA-001 утвердил стек без обязательного GSAP и без тяжёлого фреймворка.
- **Решение:** HTML5, CSS3, vanilla JavaScript ES Modules, Three.js 0.188.0 локально, WebGL2, GLSL, Python для упаковки/проверок, GitHub Pages. Node.js и Playwright — только dev-инструменты для браузерных тестов; опубликованный сайт от Node.js не зависит. Runtime CDN, React/Vue/Next и платные API запрещены. GSAP на первом этапе не подключается.
- **Последствия:** Three.js загружается динамическим `import()`; production `index.html` в SPA-002 его не подключает.

## D-016 — Один renderer, первый canvas внутри Hero/Scene Lab (заменяет D-003)

- **Контекст:** нужен единый владелец WebGL-контекста, но несколько 3D-секций появятся только в SPA-015/SPA-017.
- **Решение:** `SceneHost` владеет единственным `WebGLRenderer` и canvas. В SPA-002 canvas создаётся внутри контейнера Scene Lab; в SPA-011 он будет монтироваться в `.hero`. Архитектура `SceneHost` допускает будущие stage-сцены, но StageRegistry, scissor и общий fixed canvas не реализуются до фактической необходимости. Отдельный renderer — только по новому ADR.
- **Последствия:** z-index, fallback и пауза локализованы внутри контейнера сцены; будущий общий canvas потребует ADR с замером.

## D-017 — Нативный ScrollController (заменяет D-004)

- **Контекст:** обратимость прокрутки обязательна, но зависимость GSAP/ScrollTrigger на первом этапе не нужна.
- **Решение:** scroll-driven состояние — чистая функция фактической позиции прокрутки, нормализованный `progress ∈ [0,1]`; нативная прокрутка не перехватывается, нет scroll hijacking, SmoothScroll, pin и snap. Ambient-время идёт только вперёд по `delta` и не зависит от направления прокрутки. GSAP/ScrollTrigger может быть предложен позже отдельным ADR, если сложность сценариев оправдает зависимость. Код `core/scroll.js` создаётся в SPA-010; в SPA-002 модуль-заглушка не создаётся.
- **Последствия:** SPA-010 обязана доказать совпадение состояния при цикле вниз/вверх; `SceneApp` уже разделяет `frame.delta`/`frame.elapsed` и будущий `progress`.

## D-018 — Dev-only Scene Lab и Debug HUD

- **Контекст:** для визуальной проверки форм, света, теней, качества и интерактивности нужна площадка, не влияющая на публичный сайт.
- **Решение:** `dev/scene-lab/{index.html,lab.css,lab.js,debug-hud.js}` — отдельная лаборатория с OrbitControls (только dev), ручной паузой, качеством, wireframe, HUD, auto-rotate и clean-режимом. HUD показывает реальные значения `renderer.info`, Performance API и статистики кадров, обновляется ~4 раза/с. `package_site.py` не включает `dev/**`; `package_scene_lab.py` собирает отдельный безопасный preview-пакет. Debug HUD не существует в production.
- **Последствия:** OrbitControls и свободная камера не переносятся на production автоматически; добавление `dev/**` в `pages.yml` paths запрещено.

## D-019 — Lifecycle и Back-Forward Cache

- **Контекст:** при переходе по ссылке/возврате браузер может сохранить страницу в BFCache; при `pagehide(persisted=true)` преждевременный `dispose()` уничтожил бы восстановимое состояние, а продолжение rAF в фоне расходовало бы ресурсы.
- **Решение:** `pagehide(persisted=true)` → `setSuspended(true)`: цикл остановлен, listeners/renderer/scene сохраняются. `pageshow(persisted=true)` → `setSuspended(false)`: таймер сбрасывается, цикл возобновляется при видимой сцене и отсутствии паузы. `pagehide(persisted=false)` и явный `dispose()` освобождают всё. `visibilitychange` останавливает rAF в скрытой вкладке. `webglcontextlost` останавливает рендер; `webglcontextrestored` возобновляет или переводит в fallback при ошибке; после dispose восстановление игнорируется.
- **Последствия:** lifecycle проверяется синтетическими `pagehide`/`pageshow` в Chromium; реальный BFCache зависит от браузера и учитывается как ограничение.

## D-020 — Three.js 0.188.0

- **Контекст:** нужна стабильная версия, совместимая с WebGL2 и современными API без deprecated-параметров.
- **Решение:** зафиксирован npm-пакет `three@0.188.0` (REVISION `188`, MIT, тарбол `https://registry.npmjs.org/three/-/three-0.188.0.tgz`). В `js/vendor/three/` хранятся неизменённые `build/three.module.js`, `build/three.core.js`, `examples/jsm/controls/OrbitControls.js`, `LICENSE`; `README.md` фиксирует версию, источник, sha256 и порядок обновления. Используются `SRGBColorSpace`, `ACESFilmicToneMapping`, `PCFShadowMap`/`BasicShadowMap`; удалённый в r188 `PCFSoftShadowMap` не используется.
- **Последствия:** официальная сборка не минифицирована (~2,1 МБ raw / ~433 КБ gzip для module+core); бюджет ленивого 3D-чанка обновлён в `PERFORMANCE.md`. Для production OrbitControls не требуется.

## D-021 — Стратегия тестирования SPA-002

- **Контекст:** baseline SPA-000 был внешним; для ядра нужны воспроизводимые проверки в репозитории.
- **Решение:** Python-тесты `tests/test_packaging.py` проверяют упаковку, разрешённые модули, отсутствующие JS/CSS/динамические импорты, dev-исключения и subpath. Браузерные smoke-тесты `tests/browser/scene-lab.test.mjs` (Node test runner + Playwright 1.58.2 как devDependency) проверяют реальный WebGL2-renderer, первый кадр, resize, паузу, качество, reduced motion, отключённый WebGL, context lost/restored, видимость, BFCache-события, 10+ циклов init/dispose, отсутствие дублирующихся rAF и ошибок. QA-скрипт `tests/browser/scene-lab-qa.mjs` собирает скриншоты, видео, `browser-qa.json`, `performance.json`. Если браузер/WebGL2 недоступен, тест явно фиксирует ограничение, а не подменяет WebGL проверкой наличия `<canvas>`.
- **Последствия:** `package.json` и `package-lock.json` содержат только devDependencies; `node_modules/` в `.gitignore`; сайт и GitHub Actions от Node.js не зависят.

## D-022 — Headless WebGL2 для тестов и границы production-пакета SPA-002

- **Контекст:** в этом окружении headless Chromium по умолчанию не создаёт WebGL2 (ложный STATIC `no-webgl2`), а production-страницы SPA-002 ещё не подключают 3D (D-015/D-016). Нужны реальные проверки renderer без изменения продакшена.
- **Решение:** browser smoke/QA запускают Chromium с `--use-angle=metal --ignore-gpu-blocklist --enable-gpu` (fallback `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`), печатают фактический backend и явно не выдают headless FPS за GPU-производительность. Для проверки разрешённых scene/vendor модулей используется отдельный dev-пакет `scripts/package_scene_lab.py`; production `package_site.py` содержит явный будущий allowlist `SCENE_RUNTIME` и не включает `js/scene/**`, `js/vendor/**`, `dev/**`. OrbitControls в Scene Lab загружается динамическим `import()` после готовности сцены, чтобы STATIC/reduced-motion не тянул Three.js.
- **Последствия:** `SCENE_RUNTIME` наполняется в SPA-011; `pages.yml` paths не меняются; QA-замеры в `PERFORMANCE.md` помечены как CPU/rAF pacing.
