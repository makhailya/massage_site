# Прогресс разработки

Обновлено: 2026-12-27, SPA-004B проверена; остановка на визуальной приёмке владельцем.

## Состояние

- **Ветка:** `feature/warm-serenity-3d` (изолированный worktree OpenCode).
- **Рабочий каталог:** `/Users/makhailya/.local/share/opencode/worktree/27276e/feature/warm-serenity-3d`.
- **Исходный commit:** `dab9ace6fd8ae95a56f194304b71b9db4a1772e5` (`main` == `origin/main`).
- **Production `main`:** не изменён, не запушен, не задеплоен.
- **SPA-000:** `70c9f485c06e7cc894d6b3d6333cf7d9ca5a1398`.
- **SPA-001:** `7fb54ef47a1587c52d1503cedc69e57125068adc`.
- **SPA-002:** `53fa46a9739b39b650c0c9ab338c6ed835b0d75b` + docs `1e6aa79`.
- **SPA-004 (модули камней):** `99112ba` (`feat: SPA-004 basalt stones, procedural materials and compositions (modules)`).
- **SPA-003 (свет/камера/интеграция):** `35f5931`; HEAD до выполнения SPA-004A.
- **SPA-004A:** текущая реализация в `feature/warm-serenity-3d`, локальный коммит; production/main не изменён, push/merge/deploy не выполнялись.
- **SPA-004B:** реализована на базе `d67001b`, проверена локально; мердж/push/deploy запрещены до отдельного решения.
- **Следующая задача:** визуальная приёмка SPA-004B владельцем; к SPA-005 не переходили.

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
- **SPA-004A (2026-12-27):**
  - основная композиция заменена на 4 процедурных уплощённых камня: три stacked и малый front-right; `zen-stack` сохранён как ID, label — Zen Ritual;
  - обновлены камни/посадка/LOD, базальт/сланец, свет и desktop/mobile camera; support gap/penetration считаются по независимой 7×7 сетке фактической нижней поверхности и ожидаемой опоры, нижние образцы кешируются на геометрию tier; мелкие водяные линзы используют один InstancedMesh; Fresnel default, transmission оставлен для сравнения;
  - Scene Lab поддерживает локальный reference upload и режимы reference/render/side-by-side/overlay без второго canvas/context; production-пакет остаётся без Scene Lab и reference;
  - full browser suite 43/43; пакетные проверки production и Scene Lab проходят; pytest 23 passed и ruff clean на существующей `.venv` основного checkout;
  - визуально близок силуэт/раскладка, но процедурный базальт остаётся более гладким и темнее референса; свеча и пар — вне scope.

- **SPA-004B (2026-12-27):** Astra 6.2: 5 итераций по референсу, нейтральный графитовый базальт с общим детерминированным mipmapped 64³ RGBA volume density/gradient, неоднородные влажные зоны/PBR, слоистая кромка сланца, контактные тени по опорам, Fresnel-капли и увеличенная композиция. 3D остаётся процедурным, без внешних ассетов; референс не включён в runtime. Основной агент: тест общей текстуры и регрессия прямого ORBIT (исправлено начальное положение камеры), 45 browser tests + 23 pytest, Ruff clean, production-пакет побайтно совпадает с d67001b, WebKit реальный WebGL2; GPU timer и rAF матрица 8 tier/DPR (см. PERFORMANCE.md).
  - Артефакты: `~/Develop/archive/agent-runs/massage_site/2026-12-27-spa-004b/`, ZIP и русскоязычный отчёт, кадры 1672×941, два видео. Предпросмотр Mac `http://127.0.0.1:8138/massage_site/dev/scene-lab/`, LAN `http://192.168.3.244:8139/massage_site/dev/scene-lab/?camera=MOBILE&clean=1&quality=HIGH` (по разрешению владельца; с Mac HTTP 200, физический iPhone не проверен).
  - Не достигнут фотографический один-в-один результат: меньше капель, кромка ровнее, текстура на мобильном слабее; Fresnel не моделирует оптическую рефракцию. Свеча, вода, пар и production не изменялись.

## Проверки SPA-003/SPA-004A (исторический итог)

- `package_site.py` + `check_site.py`: `OK: 4 HTML pages, 2 sitemap URLs, 0 JS imports…` — production без 3D (интеграция — SPA-011).
- `package_scene_lab.py` + `check_site.py --allow-dev`: `OK: 5 HTML pages, 2 sitemap URLs, 37 JS imports…`.
- `node --test tests/browser/*.test.mjs`: **43 passed**, 0 failed; Chromium `angle-metal`, WebKit WebGL2 smoke passed. Core dispose-тест выводит ожидаемые injected-error diagnostics; browser QA зафиксировал 0 page/console errors.
- `pytest -q`: 23 passed (одно предупреждение Starlette/httpx deprecation); `ruff check .`: clean. Использована существующая `.venv` основного checkout, без установки зависимостей.
- ULTRA/DPR1: 60 fps, avg 16.67 / p95 18.6 ms, 17 calls, 212 500 renderer triangles, 10 geometries / 5 textures. ULTRA/DPR2: buffer 4 096 000 px ≤ 4.2 Mp. Все tier/DPR замеры и caveats — в `docs/PERFORMANCE.md` и внешнем отчёте.
- Сравнение линз (ULTRA, DPR1, DETAIL): Fresnel 16 calls / 187 444 triangles; transmission 23 / 263 318. FPS — короткая CPU/rAF выборка, GPU timer не измерен.
- QA-артефакты: `~/Develop/archive/agent-runs/massage_site/2026-12-27-spa-004a/` (14+ screenshot variants, 3 videos, `performance.json`, `browser-qa.json`, `SPA-004A_REPORT.md`, `SPA-004A-review.zip`).
- Локальный предпросмотр: `http://127.0.0.1:8135/massage_site/dev/scene-lab/?composition=zen-stack&quality=HIGH`; iPhone (та же LAN): `http://192.168.3.244:8135/massage_site/dev/scene-lab/?composition=zen-stack&quality=HIGH`. Проверены HTTP 200, ready, render default, один canvas, четыре independently sampled contacts, ширины 390/1280 без overflow и без console/page errors.

## Известные проблемы и ограничения

- FPS headless — CPU/rAF pacing, не GPU-таймер; реальные устройства — SPA-018.
- `PCFSoftShadowMap` удалён в r188 — используются `PCFShadowMap`/`BasicShadowMap`.
- Визуальные captures SPA-004A вручную проверены вместе с локальным референсом; владелец может провести финальную приёмку по preview-ссылкам. Метрики не заменяют реальный device/GPU perf-тест SPA-018.
- `assets.js`, `StageRegistry`/scissor не создавались (D-016, D-023): процедурные ассеты не требуют манифеста.
- Production `index.html` 3D не подключает — интеграция в SPA-011; `pages.yml` paths не менялись.
- Ambient-цикл камеры 24 с намеренно медленный; scroll-driven камера — SPA-010.

## Следующий шаг

Остановиться на SPA-004B: визуальная приёмка владельцем. SPA-005 (свеча и пламя) не начиналась.
