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
