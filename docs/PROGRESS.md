# Прогресс разработки

Обновлено: 2026-12-27, SPA-003 и SPA-004 завершены, следующая — SPA-005.

## Состояние

- **Ветка:** `feature/warm-serenity-3d` (изолированный worktree OpenCode).
- **Рабочий каталог:** `/Users/makhailya/.local/share/opencode/worktree/27276e/feature/warm-serenity-3d`.
- **Исходный commit:** `dab9ace6fd8ae95a56f194304b71b9db4a1772e5` (`main` == `origin/main`).
- **Production `main`:** не изменён, не запушен, не задеплоен.
- **SPA-000:** `70c9f485c06e7cc894d6b3d6333cf7d9ca5a1398`.
- **SPA-001:** `7fb54ef47a1587c52d1503cedc69e57125068adc`.
- **SPA-002:** `53fa46a9739b39b650c0c9ab338c6ed835b0d75b` + docs `1e6aa79`.
- **SPA-004 (модули камней):** `99112ba` (`feat: SPA-004 basalt stones, procedural materials and compositions (modules)`).
- **SPA-003 (свет/камера/интеграция):** `35f5931` (`feat: SPA-003 cinematic lighting, camera rig, hero scene and Scene Lab integration`); HEAD.
- **Следующая задача:** SPA-005 — свеча и пламя.

## Завершено

- **SPA-000:** аудит 30 пунктов, baseline (Lighthouse, Playwright Chromium/WebKit, axe, no-JS, reduced motion, pause, subpath), документация, `AGENTS.md`.
- **SPA-001:** утверждены D-015…D-021; D-002/D-003/D-004 заменены, D-005…D-010 актуализированы.
- **SPA-002:** вендор Three.js 0.188.0, `boot/app/config + core/{host,loop,quality,lifecycle}`, Scene Lab, упаковка/проверки, 26 браузерных тестов + 23 pytest, QA в `~/Develop/archive/agent-runs/massage_site/2026-12-26-spa-002/`.
- **SPA-003 (35f5931):**
  - `world/camera.js`: 6 режимов (CINEMATIC/ORBIT/DETAIL/TOP/SIDE/MOBILE, FOV 32–38), переходы 1,15 с, ambient-цикл 24 с (гаснет в ORBIT), чистый обратимый `setProgress`, desktop/mobile-фрейминг; для портретов группа поднята и наклон уменьшен до 13,5°, чтобы тёплый фон оставался в кадре;
  - `world/lighting.js`: тёплый key 2,35 (PCF-тени 2048/1024/1024/512 по tier), холодный fill 1,35, золотой rim 2,0, hemi 0,42, процедурная PMREM-студия из 7 панелей (один `fromScene`), `setFocus` по кадру композиции;
  - `world/hero-scene.js`: процедурный градиентный фон с виньеткой (без горизонта, `Fog` #100E0C 9,5–24), slate-плоскость 90×90 вместо пьедестала, ACES/AgX/Neutral + exposure на рендерере, sanitize/reset/dispose;
  - Scene Lab: панели LIGHTING (key/fill/rim/env/exposure/tone/shadows), CAMERA (6 режимов + сброс), пресеты JSON (экспорт/импорт/копирование), чистый режим сохранён.
- **SPA-004 (99112ba):**
  - `world/stones.js`: 5 детерминированных асимметричных базальтовых камней (icosphere со сваренными вершинами, seeded FBM, фасетки, плоское основание y=0), LOD 180/320/500/720 граней на камень (tier), 3 композиции (zen-stack/natural-spa/editorial-hero), raycast-посадка (центр + 4 точки), объёмная raycast-проверка проникновений (0 глубоких пересечений; опоры «камень на камне» — легальный контакт), капли InstancedMesh 72/48/24/10 (верхние поверхности, IOR 1,33, статичные);
  - `world/materials.js`: процедурный PBR-базальт (`onBeforeCompile`): 4 масштаба шума, минеральные вкрапления, влажная маска с clearcoat, dry roughness 0,45–0,75 / wet 0,12–0,24, metalness 0; вариация камней через атрибут `aStoneSeed`;
  - визуальные итерации (5 проходов с пиксельными метриками): кадрирование DETAIL, свет v1/v2 (пол не пересвечен, фон читается), мобильный горизонт (верх кадра 14,3→41,6 lum), материалы (bumpScale 0,016→0,055, минералы 0,62–0,88×0,72; dry p95 94,6 → soaked p95 135,1);
  - D-023: полностью процедурные камни/материалы/окружение — без GLB/текстур/HDR.

## Проверки SPA-003/SPA-004 (итог)

- `package_site.py` + `check_site.py`: `OK: 4 HTML pages, 2 sitemap URLs, 0 JS imports…` — production без 3D (интеграция — SPA-011).
- `package_scene_lab.py` + `check_site.py --allow-dev`: `OK: 5 HTML pages, 2 sitemap URLs, 37 JS imports…`.
- `pytest -q`: 23 passed; `ruff check .`: clean.
- `node --test tests/browser/*.test.mjs`: **36 passed** (8 core + 19 scene-lab + 9 hero-world; backend `angle-metal`).
- Производительность (CPU/rAF pacing, 1280×800 DPR1 ULTRA): 60 fps, avg ~16,6 / p95 18,7 мс, 13 draw calls, 12 964 треугольников, 8 geometries/8 textures; DPR2 1440×900 → ratio 1,8, buffer 4 199 040 px ≤ 4,2 Мп; 12 циклов init/dispose — 0 активных контекстов/0 rAF; 10 циклов «композиция × качество» — счётчики стабильны.
- Видимость: все 5 камней в кадре (NDC 8/8 углов) на 1440×900 и 390×844 во всех композициях и режимах, кроме осознанного макро-DETAIL (верхний камень целиком, соседние частично).
- QA-артефакты: `~/Develop/archive/agent-runs/massage_site/2026-12-26-spa-004/` (tone-mapping/ 3, quality-comparison/ 4 + metrics, compositions/ 5, material-iterations/ 5, 3 видео, performance.json, browser-qa.json, SPA-004_REPORT.md, SPA-004-review.zip ≈ 16 МБ).
- Локальный предпросмотр: `http://127.0.0.1:8132/massage_site/dev/scene-lab/` (LAN: `http://192.168.3.201:8132/…`), свежая сборка.

## Известные проблемы и ограничения

- FPS headless — CPU/rAF pacing, не GPU-таймер; реальные устройства — SPA-018.
- `PCFSoftShadowMap` удалён в r188 — используются `PCFShadowMap`/`BasicShadowMap`.
- Визуальная приёмка в этой сессии выполнена программным PIL-анализом скриншотов (яркость/контраст/зоны); ручной просмотр владельцем — при ревью по ссылкам предпросмотра.
- `assets.js`, `StageRegistry`/scissor не создавались (D-016, D-023): процедурные ассеты не требуют манифеста.
- Production `index.html` 3D не подключает — интеграция в SPA-011; `pages.yml` paths не менялись.
- Ambient-цикл камеры 24 с намеренно медленный; scroll-driven камера — SPA-010.

## Следующий шаг

SPA-005: свеча и пламя (`world/candle.js`, шейдер пламени, мерцающий тёплый свет, влияние на камни; без пересвета; pause останавливает пламя; reduced motion → static).