# Прогресс разработки

Обновлено: 2026-12-26, SPA-000.

## Состояние

- **Ветка:** `feature/warm-serenity-3d` (изолированный worktree OpenCode).
- **Рабочий каталог:** `/Users/makhailya/.local/share/opencode/worktree/27276e/feature/warm-serenity-3d`.
- **Исходный commit:** `dab9ace6fd8ae95a56f194304b71b9db4a1772e5` (`main` == `origin/main`).
- **Production `main`:** не изменён, не запушен, не задеплоен.
- **Коммит SPA-000:** HEAD ветки после завершения задачи; содержит только `docs/**` и `AGENTS.md`.
- **Текущая задача:** SPA-000 завершена; SPA-001 не начата.
- **Следующая задача:** SPA-001 — утверждение технической архитектуры.

## Завершено

- **SPA-000:** аудит 30 пунктов, baseline (Lighthouse, Playwright Chromium/WebKit, axe, no-JS, reduced motion, pause, subpath), документация, `AGENTS.md`.
- Baseline: Lighthouse mobile/desktop 100/100/100/100; LCP 1,50/0,46 с; CLS 0; TBT 0; Chromium 1440×900 — 60,3 fps; 0 ошибок консоли и 0 горизонтального переполнения на 320–1920 в Chromium и WebKit; pytest 8 passed.
- Runtime-код, HTML, CSS, JS, зависимости и production не менялись.

## Известные проблемы и ограничения baseline

- Обратимой scroll-анимации нет: `[data-reveal]` одноразовый, `unobserve` после срабатывания.
- Canvas-пар — 2D и не объёмный; 3D/Three.js отсутствуют.
- Пауза есть только у пара и превью видео; общей паузы и `MotionController` нет.
- `js/warm-serenity.js` — монолитный IIFE; 3D-код туда добавлять нельзя.
- `check_site.py` не проверяет JS-импорты и CSS `url()`; новые файлы легко пропустить в allowlist.
- Новые каталоги нужно добавлять в `package_site.py` и path-фильтр `pages.yml`.
- Автотестов вёрстки/JS в репозитории нет; baseline-скрипт внешний.
- `robots.txt` в project subpath отсутствует по архитектуре Pages; Yandex-верификации и аналитики нет.
- Полевые метрики, реальные мобильные устройства, WebKit fps и Firefox не проверены.
- В headless WebKit автопревью видео не запускалось автоматически (проверять на реальном Safari).

## Важные решения (кратко)

- D-001: GitHub Pages project subpath, существующий Python allowlist-пайплайн.
- D-002 (proposed): vanilla ES Modules + локальные Three.js и GSAP/ScrollTrigger, без крупных фреймворков.
- D-003 (proposed): один `WebGLRenderer`/`SceneHost` со scissor-stages.
- D-004 (proposed): scroll-driven `progress 0..1` (`scrub: true`) и независимый ambient по `delta`.
- D-005 (proposed): HTML-first; reduced motion/no-WebGL/ошибка ассета → STATIC fallback.
- D-006 (proposed): QualityManager ULTRA…STATIC с адаптацией по frame time.
- D-007 (proposed): один rAF, остановка вне вьюпорта/вкладки/на паузе.
- D-008: контент, цены, контакты, отзывы и фото заморожены.
- D-011: работа только в `feature/warm-serenity-3d`, без push/merge/deploy.

Полные формулировки — в `DECISIONS.md`, архитектура — в `ARCHITECTURE.md`, baseline — в `PERFORMANCE.md`.

## Следующий шаг

SPA-001: утвердить D-002…D-010 и открытые вопросы раздела 4 `ARCHITECTURE.md`; после отдельного задания — SPA-002.
