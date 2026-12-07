---
id: TASK-44
title: R1.8 Вход администратора
status: To Do
assignee: []
created_date: '2026-12-06T13:04:00Z'
labels:
  - web
  - api
  - security
milestone: m-1
dependencies: []
priority: high
type: feature
ordinal: 44000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Позиция 1.8 роадмапа. Маршрут /admin: email и пароль из переменных окружения, сессия в cookie. Демо-вход из прототипа в приложение не переносится.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Без сессии /admin показывает форму «Вход для администратора»: email, пароль с «Показать»/«Скрыть», сообщения «Введите корректный email.», «Введите пароль.», «Неверный email или пароль.»
- [ ] #2 Учётные данные берутся из ADMIN_EMAIL и ADMIN_PASSWORD_HASH; без них вход закрыт
- [ ] #3 Сессия — HttpOnly cookie с SameSite=Strict на 12 часов; «Выйти» удаляет сессию; все /api/admin/* без сессии отвечают 401
- [ ] #4 Не более 5 неудачных попыток за 15 минут, затем «Слишком много попыток. Попробуйте позже.»; пароль проверяется через scrypt с сравнением, не зависящим от времени
- [ ] #5 Запросы к админке, меняющие данные, отвергаются при чужом Origin (защита от CSRF)
- [ ] #6 Есть команда получения хеша пароля (pnpm admin:hash); .env.example и README описывают настройку
- [ ] #7 pnpm lint, pnpm typecheck, pnpm test зелёные; e2e: вход, неверный пароль, выход
<!-- AC:END -->
