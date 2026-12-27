# Прогресс разработки

Обновлено: 2026-12-27, SPA-012–014 — кинематографические услуги, видеовизитка и портрет.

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
- **SPA-005/006:** база `5324de9187435308ee14b6ff8ff5c62b6e1bd10c`; Living Flame & Water, локальная ветка, production неизменён.
- **SPA-007:** база 647c5ff802ab72c3c42a4f6afe7c7e9cc0b95574, три пространственных слоя пара, preset и ранний pointer interaction.
- **SPA-008–011:** база `9a96846`, runtime commit `b459b4b87eadf6ab80c1a65e588f4761e75a0173`; интеграция в реальный Hero, локальная ветка, без push/merge/deployment.
- **SPA-011A:** базовый SHA `f042a4c`, runtime commit `4120e7df5d78d680cfa6e34bd98636d86ca082ed`; бюджет startup достигнут, визуальная неизменность доказана. Техническая приёмка SPA-011A владельцем получена.
- **SPA-012–014:** база `fa9e9fc`, runtime commit `46f858feff79594238644cee5b2a8a350c7fed80`; реализованы, ждут визуальной приёмки. SPA-015–017 не начинали.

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

- **SPA-005/006 (2026-12-27):** Astra 6.2: четыре художественные итерации с реальными reference/accepted PNG, восковая lathe-геометрия с чашей расплава, отдельный изогнутый фитиль, объёмная GLSL-оболочка пламени, процедурный FlameState (детерминированные частоты), тёплый point light, свечение воска. Проверены 32/32 контрольных луча у основания свечи на сланце. Вода: макро/средние/микроволны, Fresnel, аналитическое отражение + ограниченный planar proxy pass через тот же renderer, буфер кругов на 4,5 с; нажатия и слабый hover с проверкой реальной видимой воды. ULTRA/HIGH — planar target по умолчанию, MEDIUM/LOW — analytic без дополнительного pass, STATIC — fallback.
  - Основной агент: Scene Lab CANDLE/WATER, 4 композиции эффектов, URL/JSON, диагностический HUD, touch tap/scroll/pinch, lifecycle, context restore, защита от рекурсивного renderOnce внутри FrameLoop; 50 браузерных тестов и 23 pytest проходят; WebKit реальный WebGL2; старый тест touch-action обновлён на новый контракт (pan-y pinch-zoom вне ORBIT). Оба packaging check проходят, production byte-identical. При отключённых эффектах frozen baseline SPA-004B совпал пиксель-в-пиксель (0/1 573 352); 8 профилей/DPR — около 60 FPS, GPU p95 полного кадра 7,25–13,31 мс, HIGH/DPR2 с кругами 12,76 мс.
  - Предпросмотр подготовленной статической сборки, Mac `http://127.0.0.1:8148/massage_site/dev/scene-lab/`, LAN `http://192.168.3.244:8149/massage_site/dev/scene-lab/?camera=MOBILE&clean=1&quality=HIGH` (локально 12 ч, LAN 6 ч; 8/8 URL HTTP200 + ready в Chromium на Mac, физический iPhone нет).
  - Артефакты и фактические GPU/rAF измерения: `~/Develop/archive/agent-runs/massage_site/2026-12-27-spa-006/`. Подробности и caveats в PERFORMANCE.md/SPA-006_REPORT.md. Визуал не фото-идентичен: воск и отражения процедурные, пар специально отсутствует.

- **SPA-007 (2026-12-27):** GPT-6.2-Astra, несколько художественных итераций и реальные последовательности кадров, пространственные деформируемые оболочки и ограниченные аналитические лобы; общая R8 32³ noise tile, shared FlameState, три слоя hot stone / thermal water / ambient haze. Основной агент: контракты, presets/URL/JSON, QualityManager integration, STEAM detail, отдельные hit-test событий, pause/visibility/context restore, проверка 6 targeted tests и полный regression 56/56 browser + 23/23 pytest, Ruff. Рекомендуется NATURAL; для воды THERMAL + WATER. SPA-006 художественно не менялся, baseline при steam=0 и зафиксированном нулевом времени совпал пиксель-в-пиксель (0/1 573 352). Все 8 tier/DPR ~60 FPS, GPU p95 10,62–13,91 мс; HIGH/DPR2 off→all +1,93 median/+1,73 p95 мс. Полные замеры/QA в PERFORMANCE.md и внешнем отчёте. Артефакты: ~/Develop/archive/agent-runs/massage_site/2026-12-27-spa-007/. 12/12 preview URL HTTP200/ready; Mac 127.0.0.1:8158, LAN 192.168.3.244:8159 до 23:04 (27 декабря, UTC+5), физический iPhone не проверен. Шесть MP4 H.264 без аудио, полный ZIP и lite. Production не изменён.

- **SPA-008–011 (2026-12-27):** Astra 6.2: самостоятельная мобильная композиция, кадрирование реальной сцены, оптимизированные responsive WebP и JPEG fallback, типографика, навигация, чистые камеры и художественная интеграция без растений/лишних частиц. Основной агент: нативный ScrollController, раздельные scroll/ambient/pointer/reveal, NATURAL после ~5,6 с, единая пауза, отложенная инициализация/компиляция, ограничение мобильного профиля и частоты, fallback, packaging. Старый Canvas-пар удалён. H1 и все 34 href сохранены. Scene Lab остаётся отдельной сборкой. Финальный регресс 66/66 browser + 23/23 pytest, Ruff clean; axe 0 нарушений, 14/14 preview URL; GPU p95 8,16–11,48 ms. Lighthouse median Performance mobile 78/desktop 73, A11y/BP/SEO 100, CLS 0: целевой TBT и Performance не достигнуты, релизный барьер открыт. См. PERFORMANCE.md и SPA-011_REPORT.md; визуальная приёмка ещё впереди.

- **SPA-011A (2026-12-27):** без субагентов. Raycast размещения 12 стандартных сочетаний сегментов/композиций перенесён в воспроизводимый 11 KB JS-артефакт (`node scripts/bake-stone-layouts.mjs --check`); сама геометрия, освещение, материалы, кадрирование и эффекты сохранены. Website world создаётся по тем же стадиям с `scheduler.yield()`/fallback и LIFO cleanup на отмене; Scene Lab синхронный. 20 Lighthouse-аудитов: медианы mobile 78→99, desktop 72→100; TBT 997→116,5 и 878→3,47 ms, CLS 0, A11y/BP/SEO 100. Pixel diff desktop/mobile 0 изменённых пикселей при фиксированном времени; 69/69 browser + 23/23 pytest, Ruff clean, axe 0 после штатной CSS-анимации (одинаковое краткое early contrast замечание до/после). GPU ~60/30 FPS. Offline PMREM не принят: 1,06 MB gzip против небольшого тёплого startup. Подробности и артефакты: PERFORMANCE.md, SPA-011A_REPORT.md. Не опубликовано.

- **SPA-012–014 (2026-12-27):** один GPT-6.2-Astra — две художественные итерации и 27 живых кадров, 9 viewport. Тёплая переходная дымка Hero→Services, компактные строки прайса с плоскими каменными SVG-метками, обратимое раскрытие портретного видео 9:16 без обрезки, естественный оригинальный портрет 3:4 и многослойный параллакс. Основной агент: общий ScrollController + одно событие/rAF для progress, tilt ±3°, пауза/static/reduced, offscreen video и scoped modal scroll containment (WebKit fallback, CDP: три слушателя снимаются после закрытия). CTA transform-only, контраст 10,43:1 на всех проверенных фазах. Все 34 href в исходном порядке, видимый текст, цены, исходные медиа и SEO совпадают. 80/80 browser + 23/23 pytest, Ruff clean, axe 0 нарушений, 136 инструментальных проб контраста новых секций выше WCAG порога; три символьных кнопки проверены по accessible name/focus. Lighthouse 5+5: 99/100, TBT 144,5/0 ms, LCP 1052/282 ms, A11y/BP/SEO 100, CLS 0; один холодный мобильный выброс сохранён. Основные WebGL-модули SPA-011A не изменены. Никаких push/merge/deployment. Артефакты и preview в SPA-014_REPORT.md.

- **SPA-015–017 (2026-12-27):** один GPT-6.2-Astra — физическая CSS 3D карточка из настоящего изображения (неизменный QR, декоративный оборот и увеличенный оригинал), пять реальных отзывов Cover Flow (±8°, scale .92, отдельный неподвижный snap-слот), A/B/C камеры с выбором Zen Return и два WebP-постера из существующего Zen Ritual. Основной агент — единый SceneHost переносит тот же canvas/renderer между Hero и Finale, без повторного world init; прямой #contact HTML/poster-first, вне обеих секций loop остановлен. Нативные swipe/keyboard/manual pause, доступные диалоги, focus race исправлен. 10 циклов: 24→24 геометрий, 8→8 текстур, 18→18 программ, один активный WebGL. 90/90 browser (80 ранее +10 новых), 23/23 pytest, Ruff clean, live Chromium и WebKit на 9 viewport, axe 0 нарушений в 16 фазах и 4 диалогах, 72 пробы финала и 80 светлых секций прошли. QR из оригинального JPEG/WebP и двух скриншотов окна декодирован одинаково. Все 34 прежних href, 29 исходных медиа и тексты/SEO сохранены; package production/Lab успешно проверен. Lighthouse 5+5: 99/100, TBT 105,5/0 ms, LCP 1052/282 ms, A11y/BP/SEO 100, CLS 0; выброс SPA-014 не повторился. GPU 48 samples/stage/profile ~60/30 FPS. Runtime dbfed76. Артефакты: ~/Develop/archive/agent-runs/massage_site/2026-12-27-spa-017/, 14 PNG, 6 silent H.264 MP4, 2 ZIP; Mac/LAN preview. Ветка не опубликована; SPA-018–021 не начинались.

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

Остановиться после SPA-017 на финальной художественной приёмке Gate C. SPA-018–021 только по следующему поручению. Не push/merge/deploy.
