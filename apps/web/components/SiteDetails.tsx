"use client";

import { type SiteSummary, messages } from "@playgrounds/shared";

type SiteDetailsProps = {
  site: SiteSummary;
};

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

      <div style={{ marginTop: "1rem", padding: "1rem", backgroundColor: "#f9f9f9", borderRadius: "8px", fontSize: "0.85rem" }}>
        <strong>{messages["map.details.coordinates"]}</strong><br />
        {site.location.lat.toFixed(5)}, {site.location.lon.toFixed(5)}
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
