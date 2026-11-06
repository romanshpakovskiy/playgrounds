export const defaultLocale = "ru" as const;

export const messages = {
  "app.title": "Playgrounds",
  "app.pilot": "Пилотный город — Минск",
  "app.description":
    "Карта турников и workout-площадок. Сейчас проект на начальной фазе: данные OpenStreetMap, поиск площадок рядом и открытый API.",
  "app.phase": "Интерактивная карта появится в следующей фазе.",
  "app.apiLink": "Открыть API площадок рядом с центром Минска",
  "app.sitesHeading": "Площадки рядом с центром Минска",
  "app.empty": "Площадки пока не найдены.",
  "app.noName": "Без названия",
  "app.equipmentLabel": "Оборудование",
  "app.distanceLabel": "Расстояние",
  "app.meters": "м",
  "map.attribution": "© OpenStreetMap contributors",
  "map.license": "Лицензия ODbL",
} as const;

export type MessageKey = keyof typeof messages;

export const translate = (key: MessageKey): string => messages[key];
