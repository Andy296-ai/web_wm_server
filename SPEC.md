# Проект: webOS «Tide» — веб-десктоп для удалённого управления Linux-сервером

## Цель
Полноценный web-десктоп в духе Hyprland: тайлинговый оконный менеджер в браузере,
который управляет реальным Linux-сервером — терминалы (fish/bash), файлы, редактор,
PDF, медиа, фото. Конфигурируется одним файлом webos.conf с синтаксисом Hyprland.
Работает в kiosk-режиме на тонком клиенте, захватывая клавиатуру (включая Super-комбинации),
Esc — выход из захвата.

## Стек (зафиксирован, не менять без записи в docs/decisions.md)
- TypeScript strict везде; Node.js ≥ 20; pnpm workspaces (монорепо)
- Сервер: Fastify + @fastify/websocket + node-pty + zod
- Клиент: Vite + React 18; БЕЗ тяжёлых UI-библиотек; стили — свой CSS на переменных,
  тема целиком управляется из webos.conf
- Терминал: xterm.js (+addons: fit, webgl, search)
- Редактор: CodeMirror 6
- PDF: pdf.js
- Тесты: vitest; eslint + prettier
- Шрифты: Space Grotesk / JetBrains Mono / Unbounded (Google Fonts)

## Структура монорепо
packages/shared/   — типы конфига, парсер webos.conf, протокол WS (общий код)
packages/server/   — Fastify-бэкенд
packages/web/       — фронтенд: WM + приложения
kiosk/             — скрипты запуска тонкого клиента (cage/labwc + chromium --kiosk)
docs/              — decisions.md, design-reference.html, схема API
docker/            — Dockerfile, docker-compose.yml, nginx.conf

## Архитектура
Клиент ⇄ сервер: REST + WebSocket (один сервер, порт из env PORT, по умолчанию 4000;
vite dev 5173 проксирует /api и /ws на сервер).
- REST: POST /api/auth/login, GET /api/config, PUT /api/config,
  /api/fs/* (list, read, write, mkdir, rename, delete, upload, download c Range),
  /api/media/:path (стриминг с Range)
- WS /ws: сообщения JSON. Протокол: {type:'pty:spawn',id,cols,rows}, {type:'pty:data',id,data},
  {type:'pty:resize',id,cols,rows}, {type:'pty:exit',id}, {type:'config:update',...}
Аутентификация: пароль из env AUTH_PASSWORD → сессия в httpOnly-cookie;
все REST и WS требуют авторизации. На клиенте — экран логина.

## webos.conf (хранится на сервере)
Путь: $WEBSOS_CONF или ~/.config/webos/webos.conf. Синтаксис Hyprland:
- секции { key = value }, вложенность, комментарии #
- переменные $name = value и подстановка
- general (layout dwindle|master, gaps_in/out, border_size, rounding, col.active_border c градиентом и deg)
- decoration (window_bg, active/inactive_opacity, blur{enabled,size})
- animations (enabled, speed), misc (wallpaper, accent, hostname)
- exec-once = <app>, bind = МОДЫ, КЛАВИША, ДЕЙСТВИЕ[, АРГ]
Действия биндов: exec, launcher, killactive, togglefloating, fullscreen, workspace,
movetoworkspace, focus/swap/resize l|r|u|d, cyclefocus, wallpaper next, reload, exit.
Парсер — в packages/shared, покрыт unit-тестами (переменные, вложенные секции, ошибки с номером строки).
PUT /api/config валидирует парсером; при ошибках — 400 со списком, файл не пишется.

## Оконный менеджер (packages/web)
Взять за основу визуальный стиль и поведение из docs/design-reference.html
(прототип в одном файле) и переписать на React качественно:
- Тайлинг: бинарное дерево dwindle + режим master; фокус/свап/ресайз по направлению;
  float (drag, resize), fullscreen, 10 воркспейсов со слайд-анимацией
- Геометрия/цвета/блюр/прозрачность/анимации — из webos.conf, применяются live
- Движок биндов полностью из конфига; preventDefault; в fullscreen вызывать
  navigator.keyboard.lock() где доступно; Esc — тумблер режима захвата клавиатуры
  (вне захвата Esc не перехватывается)
- Бар (воркспейсы, заголовок окна, часы, сеть/батарея), лаунчер с поиском,
  уведомления, быстрые настройки (пишут изменения обратно в webos.conf через PUT),
  обои на canvas (waves/grid/peaks/dots/flat), контекстное меню, boot-экран

## Приложения (окна WM)
1. Терминал: несколько инстансов; shell из env WEBSOS_SHELL (по умолчанию fish,
   fallback bash если нет); xterm.js; resize; несколько сессий живут на сервере,
   переподключение при обрыве WS; kill по закрытию окна
2. Файлы: дерево/список поверх /api/fs; скрытые файлы; создание/переименование/
   удаление/загрузка/скачивание; двойной клик открывает файл нужным приложением
   (*.conf/*.txt/*.md → редактор, *.pdf → PDF, аудио/видео → плеер, картинки → фото);
   кнопка «открыть терминал здесь»
3. Редактор: CodeMirror 6, табы, открытие/сохранение через /api/fs, Ctrl+S,
   подсветка синтаксиса (js/ts/json/markdown + подсветка webos.conf как ini)
4. PDF: pdf.js, открытие из файлового менеджера, навигация страниц
5. Медиа: <audio>/<video> + /api/media с Range; если env TRANSCODE=1 и контейнер/
   кодек не поддерживается браузером — транскод ffmpeg в HLS на лету (этап 5)
6. Фото: просмотр с зумом/панорамой, листание

## Безопасность (обязательно)
- FS API jail: корень из env WEBSOS_ROOT (по умолчанию $HOME); каждый путь через
  path.resolve + проверку префикса; ../ и symlink-выход — отклонять
- Никаких exec-эндпоинтов кроме PTY-терминала
- rate-limit на логин, helmet, валидация zod на всех ручках
- В README: запускать не под root, за TLS-прокси

## Kiosk (kiosk/)
- start.sh: запуск cage (или labwc) с chromium --kiosk --noerrdialogs URL сервера
- Документация: как настроить выход по Esc (скрипт-демон или бинд композитора),
  автозапуск через systemd, вариант для Windows (Edge Assigned Access) — кратко

## Этапы (выполнять строго по порядку, git-коммит после каждого)
0. Скаффолд монорепо: pnpm workspaces, tsconfig strict, eslint, prettier, vitest,
   дев-скрипт (сервер + vite одновременно). Критерий: pnpm dev поднимает оба пакета
1. Сервер-каркас: Fastify, auth, чтение/парсинг/отдача webos.conf. Парсер + тесты
   в shared. Критерий: pnpm test зелёный, GET /api/config работает
2. Терминал: WS-протокол PTY, несколько сессий, клиент на xterm.js.
   Критерий: fish/bash работает, resize корректен
3. WM: перенос прототипа на React, бинды из конфига, воркспейсы, dwindle/master,
   float/fullscreen, бар/лаунчер/уведомления. Критерий: все хоткеи из дефолтного
   webos.conf работают, конфиг меняет UI live
4. Приложения: файлы, редактор, PDF, медиа, фото. Критерий: двойной клик в файлах
   открывает нужный тип; редактор сохраняет на сервер
5. Полировка: keyboard.lock, быстрые настройки пишут конфиг, TRANSCODE, kiosk/,
   docker-compose + nginx (TLS, WS upgrade), README с инструкцией деплоя

## Правила работы
- Начинай с плана через TodoWrite; после каждого этапа — pnpm build && pnpm test
  зелёные, затем коммит
- Не мокай реальную функциональность (PTY, FS) в финальном коде; моки допустимы
  только в тестах
- Неоднозначные решения принимай сам и фиксируй в docs/decisions.md
- Язык интерфейса и уведомлений — русский; код, коммиты и комментарии — английский
- Не добавляй функции вне SPEC без записи в decisions.md
