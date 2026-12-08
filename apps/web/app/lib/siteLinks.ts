import {
  CITIES,
  cityKeySchema,
  messages,
  type Equipment,
  type SiteSummary,
} from "@playgrounds/shared";

/**
 * Сколько площадок карта запрашивает за раз. Равно пределу схемы запроса (500) и
 * хватает на весь город — при отдалении ни одна площадка не выпадает.
 */
export const MAP_FETCH_LIMIT = 500;

/** Названия снарядов — те же, что в фильтре и в карточке; неизвестный ключ выводится как есть. */
export const equipmentLabels = (equipment: readonly Equipment[]): string[] =>
  equipment.map((value) => messages[`map.filter.${value}` as keyof typeof messages] || value);

/** Объект в OpenStreetMap по внешнему идентификатору: node/123 → страница объекта. */
export const osmObjectUrl = (externalId: string): string =>
  `https://www.openstreetmap.org/${externalId}`;

/** Площадка, загруженная из OpenStreetMap: у неё есть объект, на который можно сослаться. */
export type OsmSite = SiteSummary & { externalId: string };

export const isOsmSite = (site: SiteSummary): site is OsmSite =>
  site.externalId !== null;

export type RouteLink = Readonly<{
  /** Он же — ключ подписи в i18n: map.details.route.<id>. */
  id: "yandex" | "twogis" | "google";
  href: string;
}>;

/** Маршрут пешком до площадки в картах, популярных в Беларуси, и точка в Google Картах. */
export const routeLinks = (site: SiteSummary): readonly RouteLink[] => {
  const { lon, lat } = site.location;
  // Город площадки задан в базе строкой; неизвестный городу не должен ломать карточку.
  const city = cityKeySchema.safeParse(site.city);
  return [
    // Яндекс: «~» — от текущего положения, точка — широта, долгота; rtt=pd — пешком.
    { id: "yandex", href: `https://yandex.ru/maps/?rtext=~${lat}%2C${lon}&rtt=pd` },
    // 2ГИС: точка — долгота, широта — и масштаб; домен белорусский.
    {
      id: "twogis",
      href: `https://2gis.by/${city.success ? CITIES[city.data].slug : "minsk"}?m=${lon}%2C${lat}%2C17`,
    },
    { id: "google", href: `https://www.google.com/maps/search/?api=1&query=${lat},${lon}` },
  ];
};

/**
 * Адрес обращения об ошибке по шаблону из настроек: {title}, {body} и {text}
 * заменяются закодированным текстом. В обращении только публичные факты о площадке —
 * идентификатор и ссылка в OSM; положение устройства в него не попадает.
 */
export const reportUrl = (template: string, site: OsmSite): string => {
  const label = site.name ?? site.externalId;
  const title = site.name
    ? `Ошибка в данных: ${site.name} (${site.externalId})`
    : `Ошибка в данных: ${site.externalId}`;
  const body =
    `Площадка: ${label}\nОбъект OSM: ${osmObjectUrl(site.externalId)}\n\nЧто неточно:\n`;
  const text = `${title}\n\n${body}`;

  return template
    .replaceAll("{title}", encodeURIComponent(title))
    .replaceAll("{body}", encodeURIComponent(body))
    .replaceAll("{text}", encodeURIComponent(text));
};
