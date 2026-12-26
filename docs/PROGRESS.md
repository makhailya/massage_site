# Прогресс разработки

Обновлено: 2026-12-26, SPA-001 завершена, SPA-002 в работе.

## Состояние

- **Ветка:** `feature/warm-serenity-3d` (изолированный worktree OpenCode).
- **Рабочий каталог:** `/Users/makhailya/.local/share/opencode/worktree/27276e/feature/warm-serenity-3d`.
- **Исходный commit:** `dab9ace6fd8ae95a56f194304b71b9db4a1772e5` (`main` == `origin/main`).
- **Production `main`:** не изменён, не запушен, не задеплоен.
- **SPA-000:** `70c9f485c06e7cc894d6b3d6333cf7d9ca5a1398`.
- **SPA-001:** завершена, отдельный локальный коммит документации.
- **Текущая задача:** SPA-002 — Three.js foundation, Scene Lab, тесты и упаковка.
- **Следующая задача:** SPA-003 — камера и освещение (после приёмки SPA-002).

## Завершено

- **SPA-000:** аудит 30 пунктов, baseline (Lighthouse, Playwright Chromium/WebKit, axe, no-JS, reduced motion, pause, subpath), документация, `AGENTS.md`.
- **SPA-001:** утверждены D-015…D-021; D-002/D-003/D-004 заменены (GSAP не обязателен, scissor-мультисцена отложена, нативный ScrollController); D-005…D-010 актуализированы. Архитектура приведена к утверждённому стеку.

## Ключевые утверждённые решения

- D-015: vanilla ES Modules + локальный Three.js 0.188.0 + WebGL2/GLSL; GSAP не обязателен; Node.js — только dev-инструмент.
- D-016: один `WebGLRenderer` в `SceneHost`; первый canvas внутри Hero/Scene Lab; stage/scissor — при реальной необходимости.
- D-017: нативный `ScrollController` с `progress 0..1` из позиции прокрутки; полная обратимость; ambient отдельно.
- D-005: reduced motion/no-WebGL2/`saveData`/ошибка → STATIC без импорта Three.js.
- D-018: Scene Lab и Debug HUD только в `dev/scene-lab/**`, не в production.
- D-019: BFCache: `pagehide(persisted=true)` не уничтожает сцену, `pageshow` возобновляет.
- D-020: Three.js 0.188.0 (MIT), официальные файлы локально.

## Известные проблемы и ограничения (на момент SPA-001)

- Обратимой scroll-анимации пока нет: `[data-reveal]` одноразовый; нативный `ScrollController` — SPA-010.
- Canvas-пар в production — 2D; 3D к `index.html` пока не подключён (SPA-011).
- Полевые метрики, реальные мобильные устройства, WebKit fps и Firefox не проверены в SPA-000.

## Следующий шаг

SPA-002: реализовать `boot/app/config`, `core/{host,loop,quality,lifecycle}`, `world/demo-scene`, локальный Three.js, Scene Lab с Debug HUD, расширить упаковку/проверки и тесты, собрать артефакты и обновить документацию.
