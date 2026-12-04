import { MapClient } from "@/components/MapClient";
import { messages } from "@playgrounds/shared";

export default function Page() {
  return (
    <div className="app-shell">
      <main style={{ width: "100%", height: "100%", position: "relative" }}>
        <MapClient />
        <footer className="map-footer">
          <a href="https://www.openstreetmap.org/copyright" rel="license">
            {messages["map.attribution"]}
          </a>
          {" — "}
          {messages["map.openfreemap"]}
          {" — "}
          {messages["map.license"]}
        </footer>
      </main>
    </div>
  );
}
