# Решения по неоднозначным вопросам

Формат записи: дата, что решено, почему.

## 2026-08-12 — версия TypeScript зафиксирована на 5.9.3, а не latest (7.x)

На момент старта проекта `npm view typescript version` отдаёт 7.0.2 (новый компилятор на Go).
`typescript-eslint@8.x` пока объявляет peer-диапазон `>=4.8.4 <6.1.0` и не поддерживает TS 7 —
`pnpm peers check` показывал unmet peer при TS 7.0.2. Зафиксировали `typescript@5.9.3` (последний
стабильный 5.x) во всём монорепо, чтобы eslint/typescript-eslint работали корректно. Пересмотреть,
когда typescript-eslint объявит поддержку TS 7.

## 2026-08-12 — React зафиксирован на 18.x, а не latest (19.x)

`SPEC.md` явно требует «Vite + React 18». `pnpm add react react-dom` без указания версии
резолвит latest (19.2.8) — переустановили с явным `react@18 react-dom@18`
(`@types/react@18`, `@types/react-dom@18`).
