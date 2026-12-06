import { MapClient } from "@/components/MapClient";

export default function Page() {
  return (
    <div className="app-shell">
      <main style={{ width: "100%", height: "100%", position: "relative" }}>
        {/* Заголовок, ссылка на игру и подпись атрибуции рисует MapView — рядом с панелями, которые они обходят. */}
        <MapClient />
      </main>
    </div>
  );
}
