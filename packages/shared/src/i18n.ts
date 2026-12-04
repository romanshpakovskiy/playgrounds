export const defaultLocale = "ru" as const;

export const messages = {
  "app.title": "Playgrounds",
  "app.pilot": "Пилотный город — Минск",
  "app.description":
    "Карта турников и workout-площадок. Сейчас проект на начальной фазе: данные OpenStreetMap, поиск площадок рядом и открытый API.",
  "app.phase": "Интерактивная карта появится в следующей фазе.",
  "app.apiLink": "Открыть API площадок рядом с центром Минска",
  "app.mapLink": "Открыть карту площадок",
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
  "map.popup.equipment": "Оборудование",
  "map.popup.noName": "Без названия",
  "map.attribution": "© OpenStreetMap contributors",
  "map.openfreemap": "OpenFreeMap",
  "map.license": "Лицензия ODbL",
  "map.controls.filters": "Фильтры",
  "map.controls.myLocation": "Моё местоположение",
  "map.details.title": "Детали площадки",
  "map.details.openInMaps": "Открыть в картах",
  "map.details.coordinates": "Координаты",
  "map.details.empty": "Выберите площадку на карте, чтобы увидеть детали.",
  "map.state.loading": "Загрузка площадок…",
  "map.state.error": "Не удалось загрузить площадки. Попробуйте позже.",
  "map.state.empty": "Площадки в этом районе не найдены. Измените область карты или фильтры.",
  "map.geolocation.unsupported": "Геолокация не поддерживается браузером",
  "map.geolocation.denied": "Не удалось получить ваше местоположение",
  "map.geolocation.reset": "Сбросить",
} as const;

export type MessageKey = keyof typeof messages;

export const translate = (key: MessageKey): string => messages[key];

