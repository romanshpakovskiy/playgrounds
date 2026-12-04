"use client";

import { type SiteSummary, messages } from "@playgrounds/shared";

import { osmObjectUrl, reportUrl } from "@/app/lib/siteLinks";

/**
 * Шаблон адреса для сообщений об ошибке — переменная окружения NEXT_PUBLIC_REPORT_URL,
 * например `https://github.com/owner/repo/issues/new?title={title}&body={body}`.
 * Без переменной кнопки нет: сообщение должно уходить в настоящее место.
 */
const REPORT_TEMPLATE = process.env.NEXT_PUBLIC_REPORT_URL;

type SiteDetailsProps = {
  site: SiteSummary;
};

/** Текстовая ссылка в карточке. */
const linkStyle = { color: "var(--accent-color, #ff6b35)", fontWeight: "bold" };

export function SiteDetails({ site }: SiteDetailsProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <h2 style={{ margin: 0, fontSize: "1.5rem" }}>
        {site.name || messages["app.noName"]}
      </h2>

      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        <div style={{ fontSize: "0.9rem", opacity: 0.7 }}>{messages["map.popup.equipment"]}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          {site.equipment.length > 0 ? (
            site.equipment.map((eq) => (
              <span
                key={eq}
                style={{
                  padding: "0.2rem 0.6rem",
                  backgroundColor: "#f0f0f0",
                  borderRadius: "4px",
                  fontSize: "0.8rem",
                  border: "1px solid #ddd"
                }}
              >
                {messages[`map.filter.${eq}` as keyof typeof messages]}
              </span>
            ))
          ) : (
            <span>—</span>
          )}
        </div>
      </div>

      <div
        style={{
          margin: 0,
          padding: "0.75rem 1rem",
          backgroundColor: "var(--soft-color, #f9f9f9)",
          borderRadius: "8px",
          fontSize: "0.85rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.5rem",
        }}
      >
        <div>
          <strong>{messages["map.details.coordinates"]}</strong>
          <br />
          {site.location.lat.toFixed(5)}, {site.location.lon.toFixed(5)}
        </div>
        <a
          href={osmObjectUrl(site.externalId)}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="osm-link"
          style={linkStyle}
        >
          {messages["map.details.openInOsm"]}
        </a>
        {REPORT_TEMPLATE && (
          <a
            href={reportUrl(REPORT_TEMPLATE, site)}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="report-link"
            style={linkStyle}
          >
            {messages["map.details.report"]}
          </a>
        )}
      </div>

      <a
        href={`https://www.google.com/maps/search/?api=1&query=${site.location.lat},${site.location.lon}`}
        target="_blank"
        rel="noopener noreferrer"
        style={{
          display: "block",
          textAlign: "center",
          padding: "0.8rem",
          backgroundColor: "var(--accent-color, #ff6b35)",
          color: "white",
          textDecoration: "none",
          borderRadius: "8px",
          fontWeight: "bold",
          marginTop: "1rem"
        }}
      >
        {messages["map.details.openInMaps"]}
      </a>
    </div>
  );
}
