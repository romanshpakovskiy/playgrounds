---
id: TASK-40
title: 'R1.4 Приём фото: проверка, сжатие, удаление метаданных'
status: To Do
assignee: []
created_date: '2026-12-06T13:04:00Z'
updated_date: '2026-12-07T18:15:00Z'
labels:
  - api
milestone: m-1
dependencies:
  - TASK-37
priority: high
type: feature
ordinal: 40000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Позиция 1.4 роадмапа, ADR 0006. Серверная обработка загруженного снимка до сохранения.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Принимаются JPEG, PNG и WebP до 8 МБ; прочие типы и превышение размера дают 400 с пояснением
- [ ] #2 Перед сохранением снимок перекодируется в WebP с длинной стороной не более 1280 px; метаданные EXIF, включая геометку, не сохраняются — проверено тестом на снимке с EXIF
- [ ] #3 Файлы, которые не являются изображением или повреждены, отклоняются; записи в базе не остаётся
- [ ] #4 Новая зависимость (`sharp`) объяснена в задаче; обработка вынесена в модуль без привязки к Next.js и покрыта unit-тестами
- [ ] #5 pnpm lint, pnpm typecheck, pnpm test зелёные
<!-- AC:END -->
