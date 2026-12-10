export const defaultLocale = "ru" as const;

export const messages = {
  "app.title": "Playgrounds",
  "app.pilot": "Пилотный город — Минск",
  "app.description":
    "Открытая карта уличных площадок для тренировок: турники, брусья, кольца. Данные — OpenStreetMap; начинаем с Минска.",
  "app.mapStatus":
    "Карта работает: фильтруйте площадки по снарядам, открывайте детали и стройте маршрут.",
  "app.apiLink": "Открыть API площадок рядом с центром Минска",
  "app.mapLink": "Открыть карту площадок",
  "app.privacyLink": "Политика конфиденциальности",
  "app.termsLink": "Условия использования",
  "app.privacyTitle": "Политика конфиденциальности",
  "app.termsTitle": "Условия использования",
  "app.backLink": "Обратно",
  "app.legalDraft": "Черновик от 4 декабря 2026 года: текст проверит юрист перед публикацией.",
  "app.sitesHeading": "Площадки рядом с центром Минска",
  "app.empty": "Площадки пока не найдены.",
  "app.noName": "Без названия",
  "app.equipmentLabel": "Оборудование",
  "app.distanceLabel": "Расстояние",
  "app.meters": "м",
  "map.title": "Карта площадок Минска",
  "map.filter.title": "Оборудование",
  "map.filter.all": "Все",
  "map.filter.pull_up_bar": "Турник",
  "map.filter.parallel_bars": "Брусья",
  "map.filter.monkey_bars": "Рукоход",
  "map.filter.rings": "Кольца",
  "map.filter.wall_bars": "Шведская стенка",
  "map.filter.dip_bars": "Брусья для отжиманий",
  "map.filter.sit_up_bench": "Скамья для пресса",
  "map.attribution": "© OpenStreetMap contributors",
  "map.openfreemap": "OpenFreeMap",
  "map.openmaptiles": "© OpenMapTiles",
  "map.license": "Лицензия ODbL",
  "map.controls.filters": "Фильтры",
  "map.controls.myLocation": "Показать моё местоположение",
  "map.youAreHere": "Вы здесь",
  "map.sitesList": "Площадки на карте",
  "map.close": "Закрыть",
  "map.card.details": "Подробнее",
  "map.card.noDescription": "Описание не указано.",
  "map.details.photoAlt": "Фото площадки",
  "map.details.photoMissing": "Фото пока нет",
  "map.details.description": "Описание",
  "map.details.address": "Адрес",
  "map.details.noAddress": "Адрес не указан",
  "map.details.equipment": "Снаряды",
  "map.details.noEquipment": "Снаряды не указаны",
  "map.details.route": "Маршрут",
  "map.details.openInOsm": "Открыть в OpenStreetMap",
  "map.details.route.yandex": "Маршрут в Яндекс Картах",
  "map.details.route.twogis": "Маршрут в 2ГИС",
  "map.details.route.google": "Google Карты",
  "map.details.report": "Сообщить об ошибке",
  "map.details.coordinates": "Координаты",
  "map.state.loading": "Загрузка площадок…",
  "map.state.error": "Не удалось загрузить площадки. Попробуйте позже.",
  "map.state.empty": "Площадки в этом районе не найдены. Измените область карты или фильтры.",
  "map.state.mapError": "Карта не загрузилась. Проверьте подключение к интернету.",
  "map.state.reload": "Обновить страницу",
  "map.geolocation.unsupported": "Геолокация не поддерживается этим браузером",
  "map.geolocation.denied": "Не удалось получить местоположение. Разрешите браузеру доступ к геолокации.",
  "map.geolocation.reset": "Сбросить",
  "form.suggest": "Предложить площадку",
  "form.title": "Предложить площадку",
  "form.hint": "После проверки администратором она появится на карте.",
  "form.submit": "Отправить на проверку",
  "form.done": "Спасибо! Площадка отправлена на проверку",
  "form.name": "Название",
  "form.namePlaceholder": "Например, турники у школы",
  "form.description": "Описание",
  "form.descriptionPlaceholder": "Что есть на площадке: турники, брусья, покрытие, освещение",
  "form.photo": "Фото",
  "form.photoPick": "Загрузить фото",
  "form.photoRemove": "Убрать",
  "form.photoRule": "Без крупных планов посторонних людей — такие заявки отклоняются.",
  "form.address": "Адрес",
  "form.addressPlaceholder": "Улица и дом или ориентир",
  "form.pointAsAddress": "Точка на карте",
  "form.pointLabel": "Точка на карте",
  "form.point": "Указать точку на карте",
  "form.pointPicked": "Точка выбрана · изменить",
  "form.equipment": "Снаряды",
  "form.requiredHint": "Чтобы отправить, укажите название и точку на карте.",
  "form.legalNote": "Отправляя заявку, вы соглашаетесь с",
  "form.legalTerms": "условиями использования",
  "form.legalPrivacy": "политикой конфиденциальности",
  "form.addressLooking": "Определяем адрес…",
  "form.pick.hint": "Нажмите на карту, чтобы поставить точку",
  "form.pick.cancel": "Отмена",
  "form.pick.draftPin": "Новая площадка",
  "form.error.limit": "Слишком много заявок с вашего адреса. Попробуйте через час.",
  "form.error.unavailable": "Не удалось отправить. Попробуйте ещё раз.",
  "form.error.invalid": "Проверьте заполнение формы.",
  "form.error.required": "Заполните это поле.",
  "form.error.too_long": "Слишком длинное значение.",
  "form.error.unknown_value": "Выберите снаряды из списка.",
  "form.error.invalid_value": "Укажите точку на карте.",
  "form.error.outside_city": "Точка за пределами Минска. Выберите точку на карте в пределах города.",
  "form.error.photo_too_large": "Файл больше 8 МБ.",
  "form.error.photo_type": "Нужно изображение JPEG, PNG или WebP.",
  "form.error.photo_broken": "Файл повреждён или не является изображением.",
  "form.duplicateHint":
    "Похоже, здесь уже есть площадка: «{name}» — {meters} м. Проверьте, не дубль ли это. Отправить всё равно можно.",
  "game.title": "Подтягивания",
  "game.description":
    "Мини-игра: подтяни человечка на турнике как можно больше раз.",
  "game.howToPlay":
    "Нажми на сцену или на пробел, чтобы подтянуться. Нажатие до конца движения — сбой: минус единица хвата.",
  "game.backToMap": "← На карту",
  "game.hint.start": "Кликни, чтобы подтянуться",
  "game.scene.label": "Сцена с турником: нажмите, чтобы человечек подтянулся",
  "game.score.label": "Подтягиваний",
  "game.score.value": "Подтягиваний: {count}",
  "game.grip.label": "Хват",
  "game.grip.value": "Хват: {grip} из {total}",
  "game.best.label": "Рекорд",
  "game.best.value": "Рекорд: {count}",
  "game.stumble.text": "Сбой!",
  "game.stumble.announcement": "Сбой! {grip}",
  "game.roundOver.title": "Раунд окончен",
  "game.roundOver.announcement": "Сорвался! Раунд окончен. {score}.",
  "game.roundOver.announcementNewBest": "Сорвался! Раунд окончен. {score}. Новый рекорд!",
  "game.roundOver.newBest": "Новый рекорд!",
  "game.roundOver.restart": "Ещё раз",
  "game.link.play": "Играть",
  "game.link.full": "Играть в «Подтягивания»",
  "admin.login.title": "Вход для администратора",
  "admin.login.hint": "Управление площадками и заявками пользователей.",
  "admin.login.email": "Email",
  "admin.login.emailPlaceholder": "admin@example.com",
  "admin.login.password": "Пароль",
  "admin.login.passwordPlaceholder": "••••••••",
  "admin.login.show": "Показать",
  "admin.login.hide": "Скрыть",
  "admin.login.submit": "Войти",
  "admin.login.back": "← К карте",
  "admin.login.error.email": "Введите корректный email.",
  "admin.login.error.password": "Введите пароль.",
  "admin.login.error.credentials": "Неверный email или пароль.",
  "admin.login.error.rateLimit": "Слишком много попыток. Попробуйте позже.",
  "admin.login.error.disabled": "Вход администратора не настроен на сервере.",
  "admin.login.error.unavailable": "Не удалось войти. Попробуйте ещё раз.",
  "admin.home.logout": "Выйти",
  "admin.logout.done": "Вы вышли из аккаунта",
  "admin.menu.title": "Меню",
  "admin.menu.addSite": "Добавить площадку",
  "admin.menu.moderation": "На модерации",
  "admin.menu.logoutError": "Не удалось выйти. Попробуйте ещё раз.",

  "admin.sites.formTitle": "Добавить площадку",
  "admin.sites.formHint": "Площадка сразу появится на карте, без модерации.",
  "admin.sites.formSubmit": "Добавить на карту",
  "admin.sites.done": "Площадка добавлена на карту",
  "admin.sites.edit": "Редактировать",
  "admin.sites.editTitle": "Редактировать площадку",
  "admin.sites.editHint": "Изменения сразу появятся у всех пользователей.",
  "admin.sites.save": "Сохранить",
  "admin.sites.saved": "Изменения сохранены",
  "admin.sites.movePoint": "Переместить точку на карте",
  "admin.sites.currentPhoto": "Текущее фото",
  "admin.sites.replacePhoto": "Загрузить другое",
  "admin.sites.delete": "Удалить",
  "admin.sites.deleteConfirm": "Удалить площадку с карты навсегда?",
  "admin.sites.deleteCancel": "Отмена",
  "admin.sites.deleteDone": "Площадка удалена",
  "admin.queue.title": "На модерации",
  "admin.queue.close": "Закрыть список",
  "admin.queue.count.one": "{count} площадка ждёт решения",
  "admin.queue.count.few": "{count} площадки ждут решения",
  "admin.queue.count.many": "{count} площадок ждут решения",
  "admin.queue.emptyCount": "Очередь пуста",
  "admin.queue.empty": "Новых заявок нет. Все площадки проверены.",
  "admin.map.adminChip": "Админ",
  "admin.map.menu": "Меню",
  "admin.map.proposalPin": "{name} — на модерации",
  "admin.review.reject": "Отклонить",
  "admin.review.approve": "Одобрить",
  "admin.review.noPhoto": "Пользователь не приложил фото",
  "admin.review.photoCaption": "Фото от пользователя",
  "admin.review.photoAlt": "Фото от пользователя",
  "admin.review.statusChip": "На модерации",
  "admin.review.source": "Заявка посетителя",
  "admin.review.approved": "Площадка «{name}» опубликована",
  "admin.review.rejected": "Заявка «{name}» отклонена",
  "admin.review.alreadyDecided": "По этой заявке уже есть решение. Список обновлён.",
  "admin.review.error": "Не удалось сохранить решение. Попробуйте ещё раз.",
  "admin.review.duplicate": "Рядом уже есть площадка: «{name}» — {meters} м. Возможно, это дубль.",
} as const;

export type MessageKey = keyof typeof messages;

export const translate = (key: MessageKey): string => messages[key];

/** Параметры подстановки: имя в фигурных скобках → значение. */
export type MessageParams = Readonly<Record<string, string | number>>;

/**
 * Сообщение с подставленными параметрами:
 * formatMessage("game.grip.value", { grip: 2, total: 3 }) → "Хват: 2 из 3".
 * Параметр, которого не передали, остаётся плейсхолдером — так ошибку видно в интерфейсе.
 */
export const formatMessage = (key: MessageKey, params: MessageParams): string =>
  messages[key].replace(/\{(\w+)\}/g, (placeholder: string, name: string) => {
    const value = params[name];
    return value === undefined ? placeholder : String(value);
  });

/** Форма русского множественного числа: одна, несколько, много. */
export type PluralForm = "one" | "few" | "many";

/**
 * Русская форма числа без Intl и зависимостей: 1 площадка, 2 площадки, 5 площадок.
 * Считает по двум последним цифрам, как в русском языке: 21 — «одна», 11 — «много».
 */
export const pluralFormRu = (count: number): PluralForm => {
  const ones = Math.abs(count) % 10;
  const hundreds = Math.abs(count) % 100;
  if (ones === 1 && hundreds !== 11) {
    return "one";
  }
  if (ones >= 2 && ones <= 4 && (hundreds < 12 || hundreds > 14)) {
    return "few";
  }
  return "many";
};
