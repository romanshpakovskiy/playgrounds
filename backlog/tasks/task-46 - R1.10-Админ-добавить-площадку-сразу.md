---
id: TASK-46
title: 'R1.10 Админ: добавить площадку сразу'
status: Done
assignee: []
created_date: '2026-12-06T13:04:00Z'
updated_date: '2026-12-09T12:15:00Z'
labels:
  - web
  - api
milestone: m-1
dependencies:
  - TASK-40
  - TASK-44
  - TASK-45
priority: medium
type: feature
ordinal: 46000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Позиция 1.10 роадмапа. Пункт меню «Добавить площадку»: та же форма, но площадка публикуется без модерации. Решения — ADR 0010 (docs/decisions/0010-admin-direct-site-creation.md): маршрут POST /api/admin/sites, переиспользование createOwnSite и общей формы через режим mode.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Пункт меню «Добавить площадку» активен и открывает форму: заголовок «Добавить площадку», пояснение «Площадка сразу появится на карте, без модерации.», кнопка «Добавить на карту» (недоступна без названия или точки)
- [x] #2 «Добавить на карту» отправляет форму на POST /api/admin/sites (requireAdmin + assertSameOrigin, multipart как у заявки) и создаёт площадку с источником user; показывается «Площадка добавлена на карту» (role=status); площадка сразу на карте админа, в публичном API и на карте гостя
- [x] #3 Снаряды отмечаются чипами списка фильтра; отмеченные сохраняются у площадки, и она находится фильтром по снарядам (e2e: фильтр «Турник» находит добавленную площадку)
- [x] #4 Антибот публичной формы не применяется к админу: маршрут не требует website/elapsedMs и не лимитирует; точка вне bbox Минска отклоняется (400 location/outside_city); подсказка о дубле не блокирует отправку
- [x] #5 pnpm lint, pnpm typecheck, pnpm test зелёные; e2e добавления зелёный; гостевой «/» не изменился (существующие e2e map/proposals зелёные)
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Контракты и i18n (packages/shared, тесты сначала): в admin.ts — adminSiteCreatedSchema ({ site: siteSummarySchema }, strict), adminSiteErrorsSchema ({ error: "invalid_site", errors: ProposalFieldError[] }), adminSiteErrorSchema (unauthorized, forbidden_origin, invalid_request, invalid_site, database_unavailable, internal_error) + unit-тесты в admin.test.ts. Вход — существующий siteInputSchema (новую входную схему не заводить, ADR 0010 §1). В i18n.ts — ключи admin.sites.formTitle («Добавить площадку»), admin.sites.formHint («Площадка сразу появится на карте, без модерации.»), admin.sites.formSubmit («Добавить на карту»), admin.sites.done («Площадка добавлена на карту»); убрать неиспользуемый admin.home.loggedInAs вместе с его упоминаниями в admin.test.ts (замечание критика TASK-45).

2. Общий разбор multipart (apps/web): из app/api/proposals/route.ts выделить в общий модуль (app/lib/siteForm.ts) разбор поля data (siteInputSchema + toProposalFieldErrors), константу объёма запроса и ветку фото (проверка типа и размера, вызов процессора); оба маршрута пользуются одним модулем. Контракт публичного маршрута не меняется: его route.test.ts остаётся без правок и зелёным.

3. API (apps/web, тесты сначала): app/api/admin/sites/route.ts, POST handleAdminSitePost(request, deps): assertSameOrigin (403) → requireAdmin (401) → объём → formData → siteInputSchema (400 invalid_site с ошибками полей) → isWithinPilotCity (400 location/outside_city) → фото через deps.processor (PhotoError → 400 по полю photo, прочее → 500 internal_error) → deps.saver = createOwnSite(getDb(), input, { city: CITIES.minsk.slug, photo }) → 201 { site }; все ответы Cache-Control: no-store, наружу только коды. Антибот и лимитер НЕ подключать (ADR 0010 §4). Route-тесты по образцу decision/route.test.ts + proposals/route.test.ts: 201 (site возвращён, saver вызван), 403 (без/чужой Origin), 401 (без cookie, без env), 400 (не multipart, битый JSON, пустое имя, точка вне города, ошибки фото), 500, 503 (saver падает); без elapsedMs/website — успех.

4. Клиент (apps/web): app/lib/admin/sites.ts — sendSite(input, photo, send): клиентская проверка siteInputSchema + isWithinPilotCity (как sendProposal), FormData без антибот-полей; 201 → adminSiteCreatedSchema; 400 → adminSiteErrorsSchema → ошибки полей; 401 → unauthorized (оболочка делает router.refresh); прочее → unavailable. Unit-тесты с поддельным fetch по образцу lib/admin/proposals.test.ts.

5. Форма и оболочка (apps/web): ProposalForm — проп mode: "guest" | "adminAdd" (по умолчанию guest): тексты из admin.sites.*, отправка через sendSite вместо sendProposal, ловушка website и elapsedMs только в гостевом режиме, при 401 — router.refresh(); MapView — состояние formMode: пункт меню закрывает меню и открывает форму (returnFocusTo menuButtonRef), после успеха showNotice(admin.sites.done) + fetchSites() — метка появляется сразу, как после одобрения; выбор точки, черновик и плашка — существующие, без правок. AdminMenu — включить первый пункт (onAddSite, data-testid admin-menu-add-site, начальный фокус на первый пункт), aria-label на div без role заменить на role="group" (замечание критика TASK-45). Гость «/» не меняется: mode по умолчанию, существующие e2e без правок.

6. E2E (apps/web/e2e/admin.spec.ts): обновить прежнюю проверку (пункт больше не disabled); новый сценарий в describe с stubMapStyle: вход → меню → «Добавить площадку» → форма (заголовок и пояснение; кнопка недоступна без названия и точки) → название, описание, адрес, снаряд «Турник», точка кликом по центру карты → «Добавить на карту» → «Площадка добавлена на карту» (role=status) → map-sites-list содержит площадку; публичный /api/sites отдаёт её с source "user"; page.goto("/") — гость видит её в списке; фильтр: toggle-filters → чип «Турник» → площадка остаётся (в запросе equipment=pull_up_bar). Очистка в finally: deleteSite(getDb(), siteId) — собственная площадка удаляется вместе с фото, новых помощников testDatabase не нужно. Добавить contrastOf для новых поверхностей (пункт меню, пояснение формы, кнопка) по образцу proposals.spec.ts.

7. Проверки: перед кодом прочитать node_modules/next/dist/docs (apps/web/AGENTS.md — версия Next может отличаться от известной); pnpm lint, pnpm typecheck, pnpm test (интеграционные с TEST_DATABASE_URL), pnpm test:e2e (admin + proposals + map — регрессий гостя нет); итог — --final-summary и статус In Review. ADR 0010 уже записан архитектом (docs/decisions/0010-admin-direct-site-creation.md) — перенести файл на ветку как есть.
<!-- SECTION:PLAN:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-09T11:45:00Z

---

Ветка: phase-1/task-46-admin-add-site.

Решения (ADR 0010, docs/decisions/0010-admin-direct-site-creation.md, статус Proposed — подтверждается вместе с реализацией):
1. API: POST /api/admin/sites — multipart как у заявки (поле data поверх siteInputSchema + необязательный photo), requireAdmin + assertSameOrigin, порядок Origin → сессия → объём → форма → схема → bbox → фото → сохранение. Ответы: 201 { site } (siteSummarySchema, no-store), 400 invalid_request / invalid_site (ошибки полей — та же структура ProposalFieldError, форма показывает их у полей), 401, 403, 500 internal_error, 503 database_unavailable. 409 нет: дубль — подсказка, не запрет (ADR 0008 §4). Миграций и новых запросов в packages/db нет: сохраняет существующий createOwnSite (транзакция фото + площадка, source "user", city = CITIES.minsk.slug), уже покрытый интеграционными тестами ownLayer/osmImport.
2. Форма: одна ProposalForm с пропом mode ("guest" | "adminAdd", по умолчанию guest) вместо второй компоненты — спецификация «одна форма на три режима», TASK-47 продолжит тот же проп. Антибот (website, elapsedMs) и лимит 5/час — только гостевой режим: ловушка не рендерится и не отправляется.
3. Bbox обязателен и для админа: isWithinPilotCity, отказ 400 location/outside_city с тем же текстом («Точка за пределами Минска…»), на клиенте отправка недоступна — город зашит в строку площадки (city = minsk) и общий с импортом OSM. Подсказка о дубле (findNearbyDuplicate, 50 м) остаётся в админском режиме и не блокирует.
4. Снаряды уже есть в общей форме (чипы EQUIPMENT_VALUES, спецификация §6 «дополнение»): новых констант и валидации не нужно — сохраняется через createOwnSite, ищется существующим equipment-фильтром bbox-запроса.
5. E2E-очистка — готовый deleteSite(getDb(), id) из packages/db (удаляет собственную площадку вместе с фото): новых помощников testDatabase заводить не нужно.

Handoff для developer. Переиспользовать: requireAdmin/assertSameOrigin (apps/web/lib/admin), createOwnSite + insertPhoto (@playgrounds/db), processPhoto (@playgrounds/images), siteInputSchema + toProposalFieldErrors, findNearbyDuplicate, ProposalForm и picking-состояния MapView (isPicking, черновик-метка, плашка «Нажмите на карту…»), showNotice 2,8 с, contrastOf (e2e/support/map.ts). Новое: route + route.test (app/api/admin/sites), клиент app/lib/admin/sites.ts + тесты, выделенный из proposals/route.ts модуль разбора multipart (app/lib/siteForm.ts — публичный маршрут меняет только импорт, его тесты без правок), mode-проп формы, wiring AdminMenu → MapView, сценарии admin.spec.ts, ключи admin.sites.* в i18n. Вне объёма: PATCH/DELETE площадок (TASK-47), поведение окна заявки при настоящем 409, клавиатурный доступ к меткам заявок, no-store-проверка 401 у /api/admin/photos (замечания критика TASK-45 — отдельные follow-ups). В задачу входят только тривиальные замечания критика: role="group" в AdminMenu, contrastOf для новых поверхностей admin.spec.ts, удаление неиспользуемого admin.home.loggedInAs. Перед кодом прочитать node_modules/next/dist/docs (apps/web/AGENTS.md). Гостевая «/» не меняется — существующие e2e map/proposals должны остаться зелёными без правок.

---

created: 2026-12-09T12:08:00Z

---

Ревью (critic, 2026-12-09): ЗАЧТЕНО — остаётся In Review. Проверки прогнаны заново на ветке phase-1/task-46-admin-add-site: pnpm lint ✓; pnpm typecheck ✓; TEST_DATABASE_URL=postgresql://pullup:pullup@localhost:5432/playgrounds_test pnpm test ✓ (519: shared 82, images 10, db 72 — интеграционные реально выполнялись на PostGIS: контейнер healthy, e2eSupport.integration.test.ts запущен отдельно = 6 passed, при выключенной базе этот же набор падает ECONNREFUSED — механизма пропуска нет; etl 40, web 315); pnpm build ✓ (маршрут /api/admin/sites зарегистрирован); порт 3000 перед Playwright свободен (проверено lsof, устаревшего сервера не было); Playwright admin+proposals+map = 54 passed; home+game+legal = 32 passed — гостевых регрессий нет, файлы гостевых спек не менялись. После e2e в базе 0 остаточных площадок и заявок (проверено SQL).

Все 5 AC подтверждены фактически: #1 пункт активен, окно с точными текстами «Добавить площадку»/«Площадка сразу появится на карте, без модерации.»/«Добавить на карту», кнопка недоступна без названия и без точки (проверено на обоих состояниях); #2 POST /api/admin/sites → 201, площадка source "user" (публичный API отдаёт её сразу), плашка role=status «Площадка добавлена на карту», метка сразу на карте админа и в списке гостя «/»; #3 чипы снарядов в форме, площадка находится фильтром «Турник» (equipment=pull_up_bar в запросе, e2e зелёный); #4 антибот не применяется (route-тест: успех без elapsedMs/website; клиент шлёт только data+photo), точка вне bbox → 400 location/outside_city (route+клиент), подсказка о дубле появляется (подменённый ответ поиска) и не блокирует отправку; #5 все проверки зелёные, гостевая «/» не тронута.

Безопасность: порядок Origin → сессия → объём → multipart → схема → bbox → фото → createOwnSite ✓; no-store на всех ответах, включая 401/403 (маршрут-тест проверяет заголовок у 401) ✓; наружу только коды, утечек секретов/IP нет (тесты 503/500 проверяют отсутствие строк) ✓; лимитер заявок не импортируется — связи с публичной защитой нет ✓; фото тем же конвейером processPhoto, фото опубликованной площадки отдаётся только публичным маршрутом — непроверенных фото маршрут не касается ✓; лимит объёма срабатывает до чтения тела (тест с никогда не отдающим данные потоком) ✓.

Отклонения оценены: (a) siteForm.ts в apps/web/lib/ — верно, это каталог серверных хелперов (рядом с proposals/rateLimit), публичный маршрут byte-идентичен по поведению, его 20 тестов без правок зелёные, дублирования разбора не осталось; (b) битый/отсутствующий JSON в data → invalid_site с ошибкой псевдополя form (а не invalid_request) — согласовано с семантикой публичного маршрута и со второй половиной того же пункта ADR, у клиента это видимый «Проверьте заполнение формы.»; (c) клик на 200 px левее центра детерминирован: площадка ранжируется позади десятков постоянных в findIsolatedSite, координаты читаются из data-draft-point, клик вне bbox заблокировал бы отправку на клиенте — отказ был бы громким, а не тихим.

Замечания (не блокируют приёмку): 1) LOW, документация: в ADR 0010 §1 скобка «(не multipart, не JSON)» у invalid_request неточна — фактически invalid_request только для не-multipart тела, битый JSON уходит в invalid_site по псевдополю form; стоит поправить одну строку ADR при коммите (или оставить — комментарий маршрута и финальная сводка это фиксируют). 2) INFO, вне задачи: ключ admin.home.back тоже не используется (наследие TASK-44; в замечании TASK-45 был только loggedInAs) — убрать при случае. 3) Файлы гостевых спек не менялись — регрессионный барьер честный.

Follow-ups вне объёма (без изменений): TASK-47 — PATCH/DELETE /api/admin/sites/[id] и режим редактирования на том же пропе mode; замечания критика TASK-45, не вошедшие и сюда (реальное-409 окно заявки, клавиатура у меток заявок, no-store-проверка 401 у /api/admin/photos), остаются отдельными задачами. В Done не переводил — правило 5 (только перед PR).

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Реализовано по ADR 0010. API: POST /api/admin/sites (multipart как у заявки: data поверх siteInputSchema + необязательный photo) за assertSameOrigin + requireAdmin, порядок Origin → сессия → объём → форма → схема → isWithinPilotCity → фото (processPhoto) → createOwnSite(getDb(), …, { city: minsk, photo }); ответы 201 { site } / 400 invalid_request|invalid_site (ошибки полей ProposalFieldError) / 401 / 403 / 500 internal_error / 503 database_unavailable, все с no-store; антибот и лимит НЕ применяются. Разбор multipart выделен из proposals/route.ts в общий apps/web/lib/siteForm.ts (план называл app/lib — фактическое место серверных хелперов; контракт публичного маршрута не изменился, его 20 route-тестов без правок зелёные). Схемы adminSiteCreatedSchema/adminSiteErrorsSchema/adminSiteErrorSchema в packages/shared + ключи admin.sites.formTitle/formHint/formSubmit/done; неиспользуемый admin.home.loggedInAs удалён вместе с тестами. Клиент app/lib/admin/sites.ts (sendSite: без антибот-полей, 401 → router.refresh у оболочки). UI: ProposalForm получил mode "guest" | "adminAdd" (по умолчанию guest — «/» не изменился), админский режим меняет тексты и отправку, ловушка только у гостя; AdminMenu включает первый пункт (onAddSite, data-testid admin-menu-add-site, фокус на первый пункт, role="group" — замечание критика TASK-45); MapView: formMode, после успеха showNotice 2,8 с + fetchSites(). E2E admin.spec.ts: прежняя проверка заглушки заменена на активный пункт; новый сценарий — вход → меню → форма (кнопка недоступна без названия/точки) → поля + снаряд «Турник» → точка кликом → подсказка о дубле подменённым ответом (не блокирует) → «Добавить на карту» → 201 → «Площадка добавлена на карту» → карта админа, публичный API (source "user"), гость на «/», фильтр «Турник» находит; contrastOf на новых поверхностях; очистка deleteSite(getDb(), id) в finally. Замечание по стабильности: точка в e2e ставится на ~200 px левее центра — площадка у самого центра опережала бы постоянные данные в findIsolatedSite (выбор «одинокой» площадки по близости к центру) и ломала параллельные спеки, что и проявилось на первом прогоне; после смещения и чтения data-draft-point для API-запроса — стабильно зелёный. Проверки: pnpm lint ✓, pnpm typecheck ✓, TEST_DATABASE_URL=postgresql://pullup:pullup@localhost:5432/playgrounds_test pnpm test ✓ (519: shared 82, images 10, db 72 — интеграционные на PostGIS выполнялись, etl 40, web 315), pnpm build ✓ (маршрут /api/admin/sites зарегистрирован), Playwright admin+proposals+map = 54 passed, с home+game+legal = 86 passed — регрессий гостя нет; после e2e в базе не осталось площадок и фото (проверено запросами). Ветка phase-1/task-46-admin-add-site, без коммита по правилам.
<!-- SECTION:FINAL_SUMMARY:END -->
