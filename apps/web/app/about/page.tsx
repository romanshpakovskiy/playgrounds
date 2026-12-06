import { findNearbySites, getDb } from "@playgrounds/db";
import { CITIES, messages } from "@playgrounds/shared";

import { GameLink } from "../game/GameLink";
import { equipmentLabels } from "../lib/siteLinks";

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  const center = CITIES.minsk.center;
  const sites = await findNearbySites(getDb(), {
    lon: center.lon,
    lat: center.lat,
    radius: 10_000,
    limit: 10,
  });

  return (
    <main className="text-page">
      <h1>{messages["app.title"]}</h1>
      <p>{messages["app.pilot"]}</p>
      <p>{messages["app.description"]}</p>
      <p>{messages["app.mapStatus"]}</p>

      <p>
        <GameLink />
      </p>

      <h2>{messages["app.sitesHeading"]}</h2>
      {sites.length === 0 ? (
        <p>{messages["app.empty"]}</p>
      ) : (
        <ul data-testid="sites">
          {sites.map((site) => (
            <li key={site.id} data-testid="site">
              <h3>{site.name ?? messages["app.noName"]}</h3>
              <p>
                {messages["app.equipmentLabel"]}:{" "}
                {equipmentLabels(site.equipment).join(", ") || "—"}
              </p>
              <p>
                {messages["app.distanceLabel"]}: {Math.round(site.distanceMeters)}{" "}
                {messages["app.meters"]}
              </p>
            </li>
          ))}
        </ul>
      )}

      <p>
        <a href="/">{messages["app.mapLink"]}</a>
      </p>
      <p>
        <a
          href={`/api/sites?lon=${center.lon}&lat=${center.lat}&radius=10000&limit=10`}
        >
          {messages["app.apiLink"]}
        </a>
      </p>

      <footer>
        <a href="https://www.openstreetmap.org/copyright" rel="license">
          {messages["map.attribution"]}
        </a>
        {" — "}
        {messages["map.license"]}
        <br />
        <a href="/privacy">{messages["app.privacyLink"]}</a>
        {" · "}
        <a href="/terms">{messages["app.termsLink"]}</a>
      </footer>
    </main>
  );
}
