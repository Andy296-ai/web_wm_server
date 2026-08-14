# webOS «Tide»

Tiling веб-десктоп в духе Hyprland для удалённого управления Linux-сервером из браузера:
терминалы (fish/bash), файловый менеджер, редактор, PDF, медиа, фото — всё поверх реального
сервера, не эмуляция. Конфигурируется одним `webos.conf` в синтаксисе Hyprland.

Визуальный/поведенческий референс: `docs/design-reference.html` (прототип на vanilla JS).
Архитектурные и неоднозначные решения по мере реализации — `docs/decisions.md`.

## Стек

TypeScript strict everywhere · pnpm workspaces · Fastify + node-pty + zod (сервер) ·
Vite + React 18 (клиент) · xterm.js · CodeMirror 6 · pdf.js · vitest

## Структура

```
packages/shared/   типы конфига, парсер webos.conf, WS/REST-протокол
packages/server/    Fastify-бэкенд: auth, /api/fs, /api/media, /api/transcode, /ws
packages/web/       фронтенд: оконный менеджер + приложения
kiosk/              запуск на тонком клиенте (cage/labwc + chromium --kiosk)
docker/             Dockerfile, docker-compose.yml, nginx.conf
docs/               decisions.md, design-reference.html
```

## Быстрый старт (разработка)

```sh
pnpm install
AUTH_PASSWORD=dev pnpm dev
```

Поднимает сервер (`:4000`) и Vite dev-сервер (`:5173`, проксирует `/api` и `/ws` на сервер)
параллельно. Откройте `http://localhost:5173`.

```sh
pnpm build        # shared → server → web, в этом порядке
pnpm test         # vitest по всем пакетам
pnpm typecheck
pnpm lint
```

## Переменные окружения

| Переменная      | По умолчанию                 | Смысл                                                                                |
| --------------- | ---------------------------- | ------------------------------------------------------------------------------------ |
| `PORT`          | `4000`                       | порт сервера                                                                         |
| `AUTH_PASSWORD` | _(обязательна)_              | пароль входа в веб-UI                                                                |
| `WEBSOS_CONF`   | `~/.config/webos/webos.conf` | путь к конфигу                                                                       |
| `WEBSOS_ROOT`   | `$HOME`                      | корень файлового джейла (`/api/fs`, `/api/media`)                                    |
| `WEBSOS_SHELL`  | `fish`                       | шелл для терминала; автопадение на `bash`, если не найден                            |
| `TRANSCODE`     | `0`                          | `1` включает ffmpeg→HLS транскод для не поддерживаемых браузером контейнеров/кодеков |
| `COOKIE_SECURE` | `true`                       | атрибут `Secure` у cookie сессии; `false` — только для локальной разработки по http  |

## Продакшен-деплой

**Через Docker (рекомендуется)** — см. [`docker/README.md`](docker/README.md): собранный
`docker compose up` с TLS-терминацией на nginx, сервер — от непривилегированного пользователя.

**Без Docker** — соберите (`pnpm build`) и запустите `node packages/server/dist/index.js`, либо
`AUTH_PASSWORD=... ./start.sh` (обёртка: проверяет `pnpm`, ставит зависимости при необходимости,
собирает и запускает тем же способом — остальные переменные вроде `PORT`/`WEBSOS_ROOT`
прокидывайте через окружение перед вызовом):

- **Не от root.** Сервер спавнит реальные PTY-шеллы и пишет на файловую систему в пределах
  `$WEBSOS_ROOT` — компрометация процесса не должна означать компрометацию всей машины. Заведите
  выделенного системного пользователя и systemd-юнит (`User=`, `Group=`) — тот же принцип, что
  `kiosk/webos-tide-kiosk.service` и `docker/Dockerfile`'s `USER node`.
- **За TLS-прокси.** Сервер сам TLS не терминирует. Перед ним — nginx/caddy с `proxy_pass` на
  `127.0.0.1:$PORT` для `/api/*` и `/ws` (с `Upgrade`/`Connection: upgrade` для WS-апгрейда —
  см. `docker/nginx.conf` за рабочим примером, включая нюанс с резолвером upstream-хоста) и
  `COOKIE_SECURE=true` (по умолчанию и так) — иначе пароль и сессионная cookie идут в открытом
  виде по сети.
- **`WEBSOS_ROOT`** — то, что реально доступно через файловый менеджер/редактор/медиа с
  проверкой на выход из джейла (`../`, symlink-побег). Терминал же после спавна — обычный шелл,
  им не ограниченный: параметр определяет только видимость через FS API, не привилегии шелла.

## Kiosk-режим

Тонкий клиент на весь экран, без браузерного chrome — см. [`kiosk/README.md`](kiosk/README.md)
(`cage`/`labwc` + `chromium --kiosk`, автозапуск через systemd, выход из kiosk-режима, кратко
про Windows Edge Assigned Access).

## Импорт из Caelestia/Hyprland

`pnpm import:hypr` переносит биндит/геометрию/акцент из существующего дерева `~/.config/hypr`
(Caelestia-style, с `source =`, `$var`-переменными и т.д.) в `webos.conf` — best-effort, не
1:1: что не имеет аналога в webOS Tide, пропускается с объяснением в stderr, не переписывается
молча. `pnpm import:hypr --help` — все флаги; не перезаписывает существующий `webos.conf` без
`--force`. Детали маппинга — `docs/decisions.md`.

## Безопасность

- Файловый джейл: `path.resolve` + проверка префикса + `realpath`-проверка на symlink-выход
  (`packages/server/src/services/fsJail.ts`)
- Единственная exec-поверхность — PTY-терминал; никаких отдельных exec-эндпоинтов
- `helmet`, rate-limit на `/api/auth/login`, zod-валидация на всех ручках
- Пароль → httpOnly cookie-сессия (in-memory), `Secure` по умолчанию

# web_wm_server
