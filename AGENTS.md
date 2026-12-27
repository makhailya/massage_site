# AGENTS.md — Warm Serenity 3D

Краткая точка входа для AI-агентов. Не читай все docs сразу: открой только нужное для задачи.

## Проект

- Личный сайт массажиста Ильи Маханека: `https://makhailya.github.io/massage_site/`.
- Хостинг: только GitHub Pages (project subpath). Runtime: статические HTML/CSS/JS, ES Modules, Three.js/WebGL2/GLSL, нативная прокрутка, локальные ассеты. Без backend, платных API, CDN и крупных фреймворков.
- Ветка разработки 3D: `feature/warm-serenity-3d`. `main` — production: не пушить, не мержить, не деплоить без прямого решения владельца.
- Не трогать существующие ветки/worktree владельца; не делать `reset --hard`, `clean -fd`, force push, удаление веток/worktree.

## Что читать под задачу

1. Всегда: `docs/PROGRESS.md`, затем своё задание в `docs/TASKS.md`.
2. Архитектура/контракты модулей: `docs/ARCHITECTURE.md` (раздел 3 и нужный модуль).
3. Визуальная задача: `docs/DESIGN_SYSTEM.md`.
4. Спорное решение/лицензия/стек: `docs/DECISIONS.md`.
5. Производительность/бюджеты/QA: `docs/PERFORMANCE.md`.
6. План и зависимости: `docs/ROADMAP.md`.

## Инварианты контента и доступности

- Не менять без прямого задания: цены (1500/2000/2500 ₽), длительности, контакты (MAX, Telegram, WhatsApp, телефон), 5 реальных отзывов, скриншоты, фото, факты о мастере.
- Не выдумывать отзывы, достижения, услуги, адреса и цены.
- Весь значимый контент — в HTML; сайт должен работать без JS, WebGL, 3D-ассетов, при reduced motion и при ошибке рендера.
- Canvas/3D не перекрывает кнопки, ссылки, навигацию, контакты, плеер и текст. Клавиатура и фокус не ломаются.
- Ручная пауза анимаций и `prefers-reduced-motion` обязательны.

## Технические правила

- Новый 3D-код — только в `js/scene/**` (ES Modules); `js/warm-serenity.js` не разрастается 3D-логикой.
- Один `WebGLRenderer`/один контекст, один rAF, явный `dispose()`. Отдельный контекст — только через ADR в `DECISIONS.md`.
- Scroll-driven и ambient — разные механизмы: прогресс `0..1` обратим, пламя/пар/вода/частицы не откатываются при скролле вверх. Никакого scroll hijacking и SmoothScroll-библиотек.
- Все runtime-ссылки относительные (project subpath). Новые файлы/каталоги: обновить `scripts/package_site.py`, `.github/workflows/pages.yml`, при необходимости `scripts/check_site.py` и тесты.
- Runtime-вендоры и ассеты — только локально, с лицензией и версией. Никаких CDN, неизвестных бинарников и платных сервисов.
- Не создавать пустые модули и большие комментарии; не дублировать документацию.

## Команды

```bash
# собрать и проверить публичный артефакт (Python 3.9+)
out="$(mktemp -d)/public"
python3 scripts/package_site.py "$out"
python3 scripts/check_site.py "$out"

# локальный просмотр
python3 -m http.server 8000 --bind 127.0.0.1 --directory "$out"

# dev-превью Scene Lab (не публикуется, раздаётся под /massage_site/)
lab="$(mktemp -d)/preview"
python3 scripts/package_scene_lab.py "$lab"
python3 scripts/check_site.py --allow-dev "$lab"
python3 -m http.server 8130 --bind 127.0.0.1 --directory "$(dirname "$lab")"
# → http://127.0.0.1:8130/massage_site/dev/scene-lab/?debug=1

# браузерные тесты ядра и Scene Lab (Playwright, dev-only; npm install уже нужен)
node --test tests/browser/*.test.mjs
node tests/browser/scene-lab-qa.mjs   # артефакты в ~/Develop/archive/agent-runs/massage_site/

# существующие тесты FastAPI: .venv в worktree может отсутствовать
# (создайте `python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt`
# или используйте .venv основного checkout, не коммитя его)
.venv/bin/python -m pytest -q

# линтер Python
.venv/bin/python -m ruff check .
```

Команды и ограничения QA SPA-002 зафиксированы в `docs/PERFORMANCE.md` (раздел 11). В headless Chromium без GPU-флагов WebGL2 нет — тесты сами выбирают `angle-metal`/`swiftshader`.

## Definition of Done

- Критерии и проверки из задания в `TASKS.md` выполнены; собраны доказательства (лог/скриншот/метрика).
- `package_site.py` + `check_site.py` проходят; затронутые тесты зелёные.
- Проверены нужные ширины (минимум 390 и 1280, для вёрстки — 320–1920), консоль без ошибок, нет горизонтального переполнения.
- Для 3D/анимаций: no-JS, no-WebGL/STATIC, reduced motion, пауза, resize, visibility, dispose/context lost — в объёме задачи.
- Обновлены `docs/PROGRESS.md` (ветка, статус, следующий шаг, проблемы) и при необходимости `DECISIONS.md`/`PERFORMANCE.md`.
- Коммит локальный, атомарный, без push/merge/deploy; тяжёлые QA-артефакты — в `~/Develop/archive/agent-runs/massage_site/<date>-<task>/`, не в публичном пакете.

## Память между сессиями

`docs/PROGRESS.md` — единственный краткий источник текущего статуса. Если задача прервана, запиши в него: что сделано, что не сделано, где артефакты, какой следующий шаг. Не полагайся на исторические SHA из старых отчётов — проверяй `git status`, `git rev-parse HEAD`, `git worktree list`.
