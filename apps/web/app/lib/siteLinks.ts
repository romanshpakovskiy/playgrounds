import type { SiteSummary } from "@playgrounds/shared";

/** Объект в OpenStreetMap по внешнему идентификатору: node/123 → страница объекта. */
export const osmObjectUrl = (externalId: string): string =>
  `https://www.openstreetmap.org/${externalId}`;

/**
 * Адрес обращения об ошибке по шаблону из настроек: {title}, {body} и {text}
 * заменяются закодированным текстом. В обращении только публичные факты о площадке —
 * идентификатор и ссылка в OSM; положение устройства в него не попадает.
 */
export const reportUrl = (template: string, site: SiteSummary): string => {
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
