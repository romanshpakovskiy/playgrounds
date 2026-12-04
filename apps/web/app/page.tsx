import { MapClient } from "@/components/MapClient";
import { messages } from "@playgrounds/shared";

import { GameLink } from "./game/GameLink";

export default function Page() {
  return (
    <div className="app-shell">
      <main style={{ width: "100%", height: "100%", position: "relative" }}>
        {/*
          Заголовок и ссылка на игру — одним рядом поверх карты, там же, где раньше
          стоял один заголовок. Пустоты ряда карту не перекрывают: она остаётся
          перетаскиваемой вплоть до краёв плашек.
        */}
        <div
          style={{
            position: "absolute",
            top: "1rem",
            left: "1rem",
            right: "1rem",
            zIndex: 10,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "0.5rem",
            pointerEvents: "none",
          }}
        >
          <h1 className="page-title" style={{ position: "static", pointerEvents: "auto" }}>
            {messages["map.title"]}
          </h1>
          <GameLink compact />
        </div>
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
