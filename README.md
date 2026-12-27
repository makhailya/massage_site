# Илья Маханек — массаж

Статический сайт массажа в Балтыме и Верхней Пышме. Главная содержит услуги, цены, информацию о мастере, фото и контакты. Старый маршрут `massage/` ведёт на главную и сохраняет якорь. Страница `repair/` остаётся доступна до переключения на новый сайт ремонта.

## Локальный просмотр публичного сайта

```bash
output="$(mktemp -d)/public"
python3 scripts/package_site.py "$output"
python3 scripts/check_site.py "$output"
python3 -m http.server 8000 --bind 127.0.0.1 --directory "$output"
```

Откройте `http://127.0.0.1:8000/`. Для статической сборки используйте Python 3.9+.

[Исходный аудит](SEO_AUDIT.md) · [Семантика](SEO_KEYWORDS.md) · [Миграция](MIGRATION_REPORT.md) · [Публикация и откат](DEPLOYMENT.md) · [Подключение поисковых систем](SEARCH_CONSOLE_SETUP.md) · [Итог проверок](SEO_REPORT.md)

## Необязательный локальный FastAPI

FastAPI — отдельный компонент для локального запуска формы заявки. Его маршрут
`/` отдаёт `static/index.html`, а не корневой `index.html`, который GitHub Pages
публикует как главную. FastAPI, каталог `static/` и Docker-файлы не входят в
пакет публичного сайта.

Создайте виртуальное окружение и установите зависимости из корня репозитория:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
cp -n .env.example .env
```

Заполните в `.env` значения `TELEGRAM_BOT_TOKEN` и `TELEGRAM_CHAT_ID`. Затем
загрузите переменные в текущую оболочку и запустите приложение:

```bash
set -a
. ./.env
set +a
python -m uvicorn app:app --reload --host 127.0.0.1 --port 8000
```

Команда `. ./.env` читает файл в текущую оболочку, а `set -a` экспортирует
заданные в нём переменные для FastAPI; менять исходный код не нужно. Локальный
файл `.env` исключён из Git. Не помещайте в репозиторий реальные токены.
Если файл загружается через shell, значения со специальными символами
(например, пробелами, `$` или `#`) заключайте в одинарные кавычки или
экранируйте по правилам shell.
Переменная `CLOUDFLARED_TUNNEL_TOKEN` из `.env.example` нужна только для
необязательной конфигурации Cloudflare Tunnel в Docker. После запуска откройте
<http://localhost:8000/>. Форма отправляет заявку в Telegram через
`POST /api/lead`. Для просмотра публичного сайта и FastAPI используется один
порт 8000 — запускайте их по очереди.

## Тесты

После установки зависимостей и активации виртуального окружения запустите
существующие тесты из корня репозитория:

```bash
python -m pytest
```

## Публикация

Текущий сайт обслуживается GitHub Pages через Actions на ветке `main`. Workflow собирает статический артефакт из файлов, перечисленных в `scripts/package_site.py`. Порядок публикации и переключения старых ссылок описан в [DEPLOYMENT.md](DEPLOYMENT.md).


## Release Candidate Warm Serenity 3D 1.0

Действующая схема GitHub Pages на 27 декабря 2026: project subpath /massage_site/, Pages workflow на main, Actions variable LEGACY_REPAIR_URL указывает на https://makhailya.github.io/repair_site/. Для идентичной production-конфигурации локального артефакта:

    output="$(mktemp -d)/public"
    python3 scripts/package_site.py "$output" --repair-url https://makhailya.github.io/repair_site/
    python3 scripts/check_site.py "$output"

Текущий production подтверждён как dab9ace6fd8ae95a56f194304b71b9db4a1772e5. RC проверяется только локально; сведения о финальном QA в docs/PROGRESS.md и docs/PERFORMANCE.md. Публикация исключительно после отдельного решения владельца, физической проверки iPhone и PR/CI. Git bundles и визуальные QA-архивы находятся в приватном локальном архиве, не входят в пакет Pages.
