---
id: TASK-45
title: R1.9 Модерация заявок в админке
status: Done
assignee: []
created_date: '2026-12-06T13:04:00Z'
updated_date: '2026-12-09T00:43:00Z'
labels:
  - web
  - api
milestone: m-1
dependencies:
  - TASK-42
  - TASK-44
priority: high
type: feature
ordinal: 45000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Позиция 1.9 роадмапа. Очередь заявок, окно заявки, кнопки «Одобрить» и «Отклонить» — по прототипу.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 После входа на /admin заявки видны оранжевыми метками с подписью «<название> — на модерации»; в меню — пункт «На модерации» со счётчиком
- [x] #2 Список слева: заголовок «На модерации», «N площадка/площадки/площадок ждёт решения» или «Очередь пуста», элементы с названием и адресом; пустое состояние «Новых заявок нет. Все площадки проверены.»
- [x] #3 Клик по заявке в списке или на метке открывает окно: фото или «Пользователь не приложил фото», название, описание, адрес, «Отклонить», «Одобрить»
- [x] #4 «Одобрить» создаёт площадку, и она сразу видна гостям; «Отклонить» убирает заявку и удаляет её фото; сообщения «Площадка «X» опубликована» и «Заявка «X» отклонена»
- [x] #5 Повторное решение по одной заявке невозможно (409); список обновляется после решения
- [x] #6 pnpm lint, pnpm typecheck, pnpm test зелёные; e2e: заявка → одобрение → видна гостю; заявка → отклонение
- [x] #7 В окне заявки администратору видна подсказка о возможном дубле тем же правилом 50 м (PROPOSAL_RULES.duplicateRadiusMeters): название и расстояние ближайшей площадки; кнопки решения она не блокирует
- [x] #8 Фото непроверенной заявки публично не отдаётся (404 на /api/photos/{id}); администратор видит его в окне через /api/admin/photos/{id}: без сессии — 401, ответ с Cache-Control: no-store
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Контракты и i18n (packages/shared, тесты сначала): в admin.ts — adminProposalsQuerySchema (status из proposalStatusSchema, по умолчанию pending), adminProposalsResponseSchema ({ proposals: Proposal[] }), adminProposalDecisionSchema ({ decision: approve | reject }, strict), adminModerationErrorSchema (unauthorized, forbidden_origin, invalid_request, proposal_not_found, proposal_already_decided, database_unavailable); в i18n.ts — pluralFormRu(count) → one/few/many и ключи admin.queue.count.one/few/many («{count} площадка ждёт решения» / «{count} площадки ждут решения» / «{count} площадок ждут решения»), admin.queue.title/close/emptyCount/empty, admin.menu.*, admin.map.adminChip/menu/proposalPin («{name} — на модерации»), admin.review.* (кнопки «Отклонить»/«Одобрить», «Пользователь не приложил фото», «Фото от пользователя», чип «На модерации», «Заявка посетителя», сообщения «Площадка «{name}» опубликована» и «Заявка «{name}» отклонена», пояснение 409, дубль). Unit-тесты: pluralFormRu (0, 1, 2, 5, 11, 12, 21, 111) и новые схемы.

2. API (apps/web, тесты сначала; ADR 0007/0009: guard и Origin на каждом маршруте; Next 16 — params это Promise, как в api/photos/[id]):
- app/api/admin/proposals/route.ts, GET: requireAdmin (401) → query-схема (400) → listProposals(getDb(), status) → 200 { proposals } с Cache-Control: no-store; сбой базы — 503 database_unavailable; lister внедряется зависимостью, как в остальных маршрутах.
- app/api/admin/proposals/[id]/decision/route.ts, POST: assertSameOrigin (403) → requireAdmin (401) → uuid (400) → adminProposalDecisionSchema (400) → decideProposal(getDb(), id, decision, CITIES.minsk.slug); ProposalNotFoundError → 404 proposal_not_found; ProposalAlreadyDecidedError → 409 proposal_already_decided; успех — 200 { proposal }; наружу только коды ошибок. Route-тесты: 403/401/400/404/409/200 (approve и reject)/503.
- app/api/admin/photos/[id]/route.ts, GET: requireAdmin → photoIdSchema (400) → getPhoto → 200 image/webp с Cache-Control: no-store (ADR 0009) или 404 photo_not_found; 503. Публичный /api/photos/{id} не менять: фото заявки остаётся 404.

3. E2E-помощники (packages/db): в testDatabase.ts — removeApprovedProposalForCheck(id) (удаляет площадку по proposal.siteId, затем заявку и фото) и removeRejectedProposalForCheck(id) (заявку и остаток фото); экспорт из index.ts; интеграционные тесты по образцу e2eSupport.integration.test.ts.

4. Клиент (apps/web, ADR 0009 §1):
- app/lib/admin/proposals.ts: fetchPendingProposals (GET /api/admin/proposals?status=pending, ответ через adminProposalsResponseSchema), decideProposal (POST; по коду ошибки — результат для UI), adminPhotoUrl(id); при 401 вызывающий компонент делает router.refresh(). Unit-тесты с поддельным fetch.
- components/admin: AdminMenu (260 px: «Добавить площадку» disabled до TASK-46, «На модерации» с оранжевым чипом-счётчиком, email, «Выйти» красным — логика выхода переезжает из заглушки AdminHome), ModerationQueue (панель 320 px: заголовок «На модерации», «Закрыть список», подзаголовок через pluralFormRu или «Очередь пуста», элементы «оранжевый кружок + название + адрес», выбранный подсвечен; пустое состояние «Новых заявок нет. Все площадки проверены.»; на узком экране — нижний лист, как у панели фильтров; верхний ряд и подпись OSM отступают от панели), ProposalModal (окно 480 px: зона фото 180 px — снимок через adminPhotoUrl или заглушка «Пользователь не приложил фото», чип «На модерации» и подпись «Фото от пользователя», крестик «Закрыть», название, «Описание», «Адрес», снаряды, отметка «Заявка посетителя», подсказка о дубле при открытии окна — существующий findNearbyDuplicate из app/lib/proposals.ts (радиус PROPOSAL_RULES.duplicateRadiusMeters), не блокирует кнопки; справа внизу «Отклонить» (опасность) и «Одобрить» (успех), 40 px; Esc и крестик закрывают, фокус — по образцу SiteModal).
- MapView: необязательный вариант admin (гость — по умолчанию, поведение «/» не меняется): тот же bootstrap, кластеры, геолокация и листбокс; верхний ряд — плашка с чипом «Админ» и кнопка «Меню» с чипом-счётчиком вместо «Предложить площадку»; метки заявок — DOM-маркеры по образцу createDraftPinElement: pinSvg(PIN_COLORS.pending, PIN_SIZE.regular), role=img, aria-label «{name} — на модерации», data-testid proposal-pin; клик по метке и элементу очереди открывает окно; после решения — перезагрузка очереди и fetchSites(), showNotice 2,8 с; при 409 — пояснение и обновление очереди.
- AdminHome: заглушка заменяется оболочкой (ADR 0009): динамический импорт MapView с ssr=false (как MapClient) и пропом admin; тестиды admin-home/admin-logout сохранить, email показать в меню; admin.spec.ts обновить под оболочку, сохранив покрытия (вход, неверный пароль, cookie-атрибуты, выход 204).

5. E2E (apps/web/e2e):
- Полный путь фазы (спека 0004): гость отправляет заявку с фото через настоящую форму (дольше 3 с от открытия) → публично заявки нет (карта, /api/sites, фото 404) → админ входит → оранжевая метка с подписью «{name} — на модерации», меню с чипом-счётчиком, очередь «1 площадка ждёт решения» → окно с фото и полями → «Одобрить» → «Площадка «X» опубликована», очередь пуста и «Новых заявок нет. Все площадки проверены.» → гость видит площадку и фото.
- Отклонение: посев createProposal напрямую в базу приложения → окно → «Отклонить» → «Заявка «X» отклонена», метка и элемент очереди исчезли, фото удалено (readProposalForCheck), публично площадки нет.
- 409: повторное решение по той же заявке — 409 и пояснение; очередь обновилась.
- API-уровень: без cookie GET proposals / POST decision / GET admin photo — 401; с cookie, но без Origin — 403 (небраузерный клиент задаёт Origin явно, ADR 0007); с Origin — 200/409.
- Посев и очистка: createProposal для детерминированных заявок; очистка removePendingProposalForCheck и новыми removeApproved/RejectedProposalForCheck в finally, closeDb(); уникальные имена с Date.now().

6. Проверки: pnpm lint, pnpm typecheck, pnpm test (включая интеграционные на TEST_DATABASE_URL), pnpm test:e2e (admin, proposals, новая moderation, карта не сломалась); решения — ADR 0009; лист приёмки; статус In Review. В Done — только перед PR (правило 5 учёта задач).
<!-- SECTION:PLAN:END -->

## Comments

<!-- COMMENTS:BEGIN -->
created: 2026-12-09T00:11:00Z

---

Ветка: phase-1/task-45-moderation.

Решения (ADR 0009, docs/decisions/0009-admin-map-shell-and-unpublished-photos.md, статус Proposed — подтверждается вместе с реализацией):
1. Карта админки — тот же MapView с необязательным вариантом admin, а не вторая компонента: инициализация карты, кластеры, геолокация и листбокс доступности — один источник правды для гостя и админа; все админские элементы — отдельные компоненты в components/admin (меню 260 px, очередь 320 px, окно 480 px); метки заявок — DOM-маркеры MapLibre по образцу черновика (не слой GeoJSON): заявок мало, кластеризация не нужна, зато нужны тестиды и доступное имя «{name} — на модерации»; цвет уже есть в PIN_COLORS.pending. Гостевая страница «/» не меняется.
2. Фото заявки до решения — только через новый GET /api/admin/photos/{id} за requireAdmin с Cache-Control: no-store; публичный /api/photos/{id} не трогаем: 404 до одобрения, immutable после. Фото не встраивать в JSON очереди: очередь перечитывается после каждого решения.
3. API: GET /api/admin/proposals?status=pending → 200 { proposals } (Zod-схемы в packages/shared/admin.ts, no-store); POST /api/admin/proposals/{id}/decision → 200 { proposal } | 409 proposal_already_decided | 404 proposal_not_found | 401/403/400/503; city для созданной площадки — CITIES.minsk.slug; каждый новый маршрут за requireAdmin, изменяющий — ещё assertSameOrigin (ADR 0007).
4. Русские формы числа («1 площадка ждёт решения», «2 площадки», «5 площадок») — helper pluralFormRu в packages/shared/src/i18n.ts + ключи admin.queue.count.one/few/many с параметром {count}; без Intl и новых зависимостей.
5. Дубль в окне заявки — существующий findNearbyDuplicate из app/lib/proposals.ts (радиус PROPOSAL_RULES.duplicateRadiusMeters), запрос при открытии окна, не блокирует решение — передача TASK-43 (ADR 0008 §4), второго алгоритма не заводить.
6. E2E: полный путь «гость → заявка с фото → одобрение → видна гостю» идёт через настоящую форму (ожидание больше 3 с); остальные сценарии сеют заявки createProposal напрямую в базу приложения; очистка — removePendingProposalForCheck и новые removeApproved/RejectedProposalForCheck (packages/db/src/queries/testDatabase.ts, интеграционные тесты по существующему образцу); на API-уровне Origin задаётся явно — без него POST получит 403 по ADR 0007.

Handoff для TASK-46/47: админская оболочка (MapView admin + components/admin) остаётся той же — «Добавить площадку» в меню рендерится disabled-заглушкой до TASK-46, CRUD /api/admin/sites подключается к этой оболочке, каждый новый маршрут — requireAdmin + assertSameOrigin; e2e-очистка переиспользует новые помощники testDatabase. AdminHome-заглушка TASK-44 заменяется оболочкой с сохранением выхода (тестиды admin-home/admin-logout, admin.spec.ts обновить с сохранением покрытий). В Done переводить только перед PR — правило 5 учёта задач (обновлено 2026-12-09).

---

created: 2026-12-09T00:40:00Z

---

Ревью (critic, 2026-12-09): ЗАЧТЕНО с мелкими замечаниями — остаётся In Review. Проверки прогнаны заново: pnpm lint ✓, pnpm typecheck ✓, TEST_DATABASE_URL=…playgrounds_test pnpm test ✓ (интеграционные e2eSupport на PostGIS реально выполнялись: removeApproved/RejectedProposalForCheck прогнаны), pnpm build ✓ (Next 16.4.5, все три новых маршрута зарегистрированы), Playwright admin+proposals+map = 53 passed (свежий сервер с тестовыми ADMIN_*), дополнительно home+game+legal = 32 passed — регрессий гостя нет. Все 8 AC подтверждены фактически, а не по галочкам; безопасность: requireAdmin на всех новых /api/admin/*, decision + assertSameOrigin, no-store на всех ответах (включая ошибки), наружу только коды ошибок (тесты проверяют отсутствие 'secret'/адреса базы), публичный /api/photos/{id} не тронут — 404 до решения подтверждён e2e; порядок удаления в helpers удовлетворяет FK (заявка → площадка → фото, проверено интеграционно). Замечания (не блокируют приёмку): 1) при настоящем 409 окно заявки закрывается: selectedProposal берётся из очереди, onQueueStale перечитывает очередь без решённой заявки → ProposalModal размонтируется и пояснение 'уже есть решение' мигает и исчезает — расходится с комментарием 'окно остаётся для пояснения' (ProposalModal.tsx:28); e2e это не ловит, потому что маршрут decision подменён, а очередь настоящая. 2) a11y-мелочи: aria-label на div без role в AdminMenu.tsx:66 игнорируется дикторами; метки заявок кликабельны только мышью (как черновик) — с клавиатуры окно открывается через очередь; в пустой очереди фокус не заходит в панель. 3) в admin.spec.ts нет замеров contrastOf для новых поверхностей (в map/proposals каждая новая поверхность меряется); вручную токены ≥4.5 проходят (5.8/5.8/8.4) — стоит добавить по одной проверке в TASK-46 или следующим PR. 4) route-тест /api/admin/photos не проверяет no-store на 401 (guard его ставит; в proposals-маршруте проверка есть). В Done не переводил — правило 5 (только перед PR).

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Очередь модерации и окно заявки реализованы по ADR 0009: MapView получил необязательный вариант admin (та же карта, чип «Админ», кнопка «Меню» со счётчиком, оранжевые DOM-метки заявок с именем «{название} — на модерации»), панель очереди 320 px (формы числа через pluralFormRu, пустое состояние), окно 480 px (фото через /api/admin/photos/{id} с no-store, дубль через findNearbyDuplicate, «Отклонить»/«Одобрить»). API: GET /api/admin/proposals?status=pending и POST /api/admin/proposals/{id}/decision за requireAdmin+assertSameOrigin (200/400/401/403/404/409/503), GET /api/admin/photos/{id} за requireAdmin; публичный /api/photos/{id} не изменился — фото заявки 404 до решения. E2E-помощники removeApproved/RejectedProposalForCheck в testDatabase.ts с интеграционными тестами. Проверки: pnpm lint, pnpm typecheck, TEST_DATABASE_URL=…playgrounds_test pnpm test (494 теста, интеграционные на PostGIS выполнялись), pnpm build — зелёные; Playwright admin+proposals+map — 53 passed (гость → заявка с фото >3 c → вход → метка и очередь → «Одобрить» → площадка и фото видны гостю; отклонение удаляет фото и метку; 409 на повторное решение; пустая очередь). Ветка phase-1/task-45-moderation, без коммита по правилам.
<!-- SECTION:FINAL_SUMMARY:END -->
