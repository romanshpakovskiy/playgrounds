"use client";

import { type SiteSummary, messages } from "@playgrounds/shared";

import { isOsmSite, osmObjectUrl, reportUrl, routeLinks } from "@/app/lib/siteLinks";

import styles from "./MapView.module.css";

/**
 * Шаблон адреса для сообщений об ошибке — переменная окружения NEXT_PUBLIC_REPORT_URL,
 * например `https://github.com/owner/repo/issues/new?title={title}&body={body}`.
 * Без переменной кнопки нет: сообщение должно уходить в настоящее место.
 */
const REPORT_TEMPLATE = process.env.NEXT_PUBLIC_REPORT_URL;

type SiteDetailsProps = {
  site: SiteSummary;
};

/** Снаряды, маршруты, координаты и объект OpenStreetMap — дополняют окно «Подробнее». */
export function SiteDetails({ site }: SiteDetailsProps) {
  return (
    <>
      <div className={styles.section}>
        <div className={styles.sectionLabel}>{messages["map.details.equipment"]}</div>
        {site.equipment.length > 0 ? (
          <div className={styles.chips}>
            {site.equipment.map((equipment) => (
              <span key={equipment} className={styles.chip}>
                {messages[`map.filter.${equipment}` as keyof typeof messages]}
              </span>
            ))}
          </div>
        ) : (
          <p className={styles.sectionText}>{messages["map.details.noEquipment"]}</p>
        )}
      </div>

      <div className={styles.section}>
        <div className={styles.sectionLabel}>{messages["map.details.route"]}</div>
        <div className={styles.routeLinks} data-testid="route-links">
          {routeLinks(site).map((link) => (
            <a
              key={link.id}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`route-${link.id}`}
              className={styles.routeLink}
            >
              {messages[`map.details.route.${link.id}`]}
            </a>
          ))}
        </div>
      </div>

      <div className={styles.section}>
        <div className={styles.sectionLabel}>{messages["map.details.coordinates"]}</div>
        <p className={styles.coordinates}>
          {site.location.lat.toFixed(5)}, {site.location.lon.toFixed(5)}
        </p>
        {/* Ссылка на объект и обращение об ошибке — только у площадок из OpenStreetMap. */}
        {isOsmSite(site) && (
          <div className={styles.textLinks}>
            <a
              href={osmObjectUrl(site.externalId)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="osm-link"
              className={styles.textLink}
            >
              {messages["map.details.openInOsm"]}
            </a>
            {REPORT_TEMPLATE && (
              <a
                href={reportUrl(REPORT_TEMPLATE, site)}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="report-link"
                className={styles.textLink}
              >
                {messages["map.details.report"]}
              </a>
            )}
          </div>
        )}
      </div>
    </>
  );
}
