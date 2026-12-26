# Прогресс разработки

Обновлено: 2026-12-26, SPA-001 и SPA-002 завершены, следующая — SPA-003.

## Состояние

- **Ветка:** `feature/warm-serenity-3d` (изолированный worktree OpenCode).
- **Рабочий каталог:** `/Users/makhailya/.local/share/opencode/worktree/27276e/feature/warm-serenity-3d`.
- **Исходный commit:** `dab9ace6fd8ae95a56f194304b71b9db4a1772e5` (`main` == `origin/main`).
- **Production `main`:** не изменён, не запушен, не задеплоен.
- **SPA-000:** `70c9f485c06e7cc894d6b3d6333cf7d9ca5a1398`.
- **SPA-001:** `7fb54ef47a1587c52d1503cedc69e57125068adc`.
- **SPA-002:** `53fa46a9739b39b650c0c9ab338c6ed835b0d75b` (`feat: SPA-002 Three.js foundation, Scene Lab and packaging checks`); production-пакет по-прежнему без 3D.
- **Следующая задача:** SPA-003 — камера и освещение.

## Завершено

- **SPA-000:** аудит 30 пунктов, baseline (Lighthouse, Playwright Chromium/WebKit, axe, no-JS, reduced motion, pause, subpath), документация, `AGENTS.md`.
- **SPA-001:** утверждены D-015…D-021; D-002/D-003/D-004 заменены, D-005…D-010 актуализированы.
- **SPA-002:**
  - вендорен Three.js 0.188.0 (`three.module.js`, `three.core.js`, dev-only `OrbitControls.js`, `LICENSE`, `README.md` с sha256);
  - реализованы `js/scene/{boot,app,config}.js`, `core/{host,loop,quality,lifecycle}.js`, `world/demo-scene.js` (3 процедурных камня, slab, свет, тени, PMREM, тёплый фон);
  - `boot`: feature gate до импорта Three.js (reduced motion, paused-before-init, Save-Data, WebGL2 probe с освобождением временного контекста), динамический `import('./app.js')`, гонки dispose/reduced-motion во время импорта, `ready` не отклоняется, BFCache;
  - `SceneHost`: один `WebGLRenderer`/canvas, sRGB, ACES Filmic, PCF/Basic тени, DPR cap + pixel budget, resize, context lost/restored, `reveal()` после первого кадра;
  - `FrameLoop`: один rAF, clamp delta, `renderOnce()` с delta 0, пауза/visibility/скрытая вкладка, сброс таймера;
  - `QualityManager`: ULTRA/HIGH/MEDIUM/LOW/STATIC, профили, адаптация по p95 (warm-up 90, окно 60, 2 плохих окна, cooldown 12 с), ручной tier отключает авто;
  - `DisposableRegistry`/lifecycle: идемпотентный dispose, suspend/resume BFCache, context lost/restored;
  - dev-only Scene Lab (`dev/scene-lab/**`) с OrbitControls, панелью, clean-режимом, параметрами URL и Debug HUD (~4 Гц, честная пометка CPU/rAF timing);
  - упаковка/проверки: `package_site.py` (allowlist production + `SCENE_RUNTIME` + `extra_files`), `package_scene_lab.py` (dev preview), `check_site.py` (HTML/JSON-LD/JS imports/import map/CSS/root-absolute/dev-запрет/`--allow-dev`);
  - тесты: `tests/test_packaging.py` (15), `tests/browser/core.test.mjs` (8), `tests/browser/scene-lab.test.mjs` (18, реальный WebGL2 Chromium через ANGLE Metal, WebKit smoke);
  - QA: `tests/browser/scene-lab-qa.mjs`, артефакты и ZIP в `~/Develop/archive/agent-runs/massage_site/2026-12-26-spa-002/`.

## Проверки SPA-002 (итог)

- `package_site.py` + `check_site.py`: `OK: 4 HTML pages, 2 sitemap URLs, 0 JS imports, 5 CSS resources…`, 40 файлов; `js/scene/**`, `js/vendor/**`, `dev/**` в production отсутствуют.
- `package_scene_lab.py` + `check_site.py --allow-dev`: `OK: 5 HTML pages, 2 sitemap URLs, 22 JS imports…`, 56 файлов.
- `pytest -q`: 23 passed (8 существующих + 15 упаковки); `ruff check .`: clean.
- `node --test tests/browser/*.test.mjs`: 26 passed (Chromium headless, backend `angle-metal`; WebKit smoke — реальный WebGL2).
- QA: 60 fps по CPU/rAF pacing на M4/headless (не GPU-таймер), 12 циклов init/dispose — 0 активных контекстов и 0 незавершённых rAF, listeners возвращаются к baseline; скриншоты desktop/mobile/clean/wireframe/HUD и quality-матрица сняты.
- Локальный предпросмотр из подготовленного пакета: `http://127.0.0.1:8130/massage_site/dev/scene-lab/` (LAN: `http://192.168.3.201:8131/massage_site/dev/scene-lab/`), только статический пакет, без доступа к репозиторию.

## Известные проблемы и ограничения

- Default headless Chromium без GPU-флагов не даёт WebGL2; тесты используют `--use-angle=metal` (fallback `swiftshader`) и явно фиксируют backend. FPS headless не доказывает GPU-производительность и не заменяет замер на iPhone.
- `PCFSoftShadowMap` удалён в r188; используются `PCFShadowMap`/`BasicShadowMap`.
- `World` пока демо-сцена; `assets.js`, `StageRegistry`/scissor не создавались (D-016, SPA-004+).
- Production `index.html` 3D не подключает — интеграция в SPA-011; `pages.yml` paths не менялись.
- Реальный BFCache проверен синтетическими событиями; полевые метрики и реальные устройства — позже.

## Следующий шаг

SPA-003: камера и освещение hero-сцены (`world/camera.js`, `world/lighting.js`, `world/hero-scene.js`), ключевые кадры desktop/mobile, `setProgress` без собственного rAF, тёплый свет/PMREM/тени по tier, скриншоты и замеры.
