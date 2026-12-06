"use client";

import { CITIES, type Equipment, type SiteSummary, messages } from "@playgrounds/shared";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useEffect, useRef, useState } from "react";

import { EquipmentFilter } from "./EquipmentFilter";
import { ResponsivePanel, SIDE_PANEL_WIDTH } from "./ResponsivePanel";
import { SiteDetails } from "./SiteDetails";
import { MapControls } from "./MapControls";
import { GameLink } from "@/app/game/GameLink";
import { MAP_FETCH_LIMIT, equipmentLabels } from "@/app/lib/siteLinks";

const vectorStyleUrl = "https://tiles.openfreemap.org/styles/liberty";

type FetchState = "idle" | "loading" | "error" | "empty";

const escapeHtml = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
        })[char] ?? char,
  );

/** Пояснение в центре пустой карты: подложка не загрузилась, карта бесполезна. */
const styleErrorStyle = {
  position: "absolute" as const,
  top: "50%",
  left: "50%",
  transform: "translate(-50%, -50%)",
  zIndex: 15,
  boxSizing: "border-box" as const,
  // Ширина по тексту: без неё карточка сжимается до половины экрана (от left: 50% до края).
  width: "max-content",
  maxWidth: "min(80vw, 28rem)",
  padding: "1rem 1.25rem",
  borderRadius: "12px",
  textAlign: "center" as const,
  fontSize: "0.95rem",
  lineHeight: 1.5,
  backgroundColor: "var(--bg-color, white)",
  color: "var(--error-text, #c0392b)",
  boxShadow: "0 2px 12px rgba(0,0,0,0.15)",
};

export default function MapView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const equipmentRef = useRef<Equipment[]>([]);
  const sitesRef = useRef<SiteSummary[]>([]);
  const fetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sites, setSites] = useState<SiteSummary[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [activePanel, setActivePanel] = useState<"filters" | "details" | null>(null);
  const [selectedSite, setSelectedSite] = useState<SiteSummary | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [fetchState, setFetchState] = useState<FetchState>("idle");
  const [isStyleFailed, setIsStyleFailed] = useState(false);

  useEffect(() => {
    sitesRef.current = sites;
  }, [sites]);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const fetchSites = useCallback(async () => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    setFetchState("loading");

    const bounds = map.getBounds();
    const params = new URLSearchParams({
      west: bounds.getWest().toFixed(4),
      south: bounds.getSouth().toFixed(4),
      east: bounds.getEast().toFixed(4),
      north: bounds.getNorth().toFixed(4),
      limit: String(MAP_FETCH_LIMIT),
    });

    if (equipmentRef.current.length > 0) {
      params.set("equipment", equipmentRef.current.join(","));
    }

    try {
      const response = await fetch(`/api/sites/within?${params.toString()}`);
      if (!response.ok) {
        setFetchState("error");
        return;
      }

      const data = (await response.json()) as { sites: SiteSummary[] };
      setSites(data.sites);
      setFetchState(data.sites.length === 0 ? "empty" : "idle");
    } catch {
      setFetchState("error");
    }
  }, []);

  useEffect(() => {
    equipmentRef.current = equipment;
    if (mapRef.current) {
      void fetchSites();
    }
  }, [equipment, fetchSites]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    maplibregl.setWorkerUrl("/maplibre-gl-worker.js");

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: vectorStyleUrl,
      center: [CITIES.minsk.center.lon, CITIES.minsk.center.lat],
      zoom: 12,
      pitch: 45,
      minZoom: 10,
      maxZoom: 18,
      maxPitch: 85,
      attributionControl: false,
    });
    mapRef.current = map;
    map.addControl(
      new maplibregl.NavigationControl({ visualizePitch: true }),
      "top-right",
    );

    // Ошибки отдельных тайлов и шрифтов карта переживает. Стиль без единого слоя — нет:
    // карта остаётся пустой, и пользователь без пояснения не понимает, что случилось.
    let isStyleLoaded = false;
    map.on("error", (event: maplibregl.ErrorEvent & { tile?: unknown }) => {
      if (isStyleLoaded || event.tile) {
        return;
      }
      // Пока стиль не получен, getStyle() возвращает undefined.
      const styleLayers = map.getStyle()?.layers ?? [];
      if (styleLayers.length === 0) {
        setIsStyleFailed(true);
      }
    });

    const scheduleFetch = () => {
      if (fetchTimerRef.current) {
        clearTimeout(fetchTimerRef.current);
      }
      fetchTimerRef.current = setTimeout(() => {
        void fetchSites();
      }, 300);
    };

    map.on("load", () => {
      isStyleLoaded = true;
      map.addSource("sites", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 40,
      });

      map.addLayer({
        id: "sites-cluster",
        type: "circle",
        source: "sites",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": "#ff6b35",
          "circle-radius": ["step", ["get", "point_count"], 18, 10, 24, 50, 32],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
        },
      });

      map.addLayer({
        id: "sites-cluster-count",
        type: "symbol",
        source: "sites",
        filter: ["has", "point_count"],
        layout: {
          "text-field": ["get", "point_count_abbreviated"],
          "text-size": 13,
        },
        paint: {
          "text-color": "#ffffff",
        },
      });

      map.addLayer({
        id: "sites",
        type: "circle",
        source: "sites",
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-radius": 7,
          "circle-color": "#ff6b35",
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
        },
      });

      map.on("click", "sites-cluster", (event: maplibregl.MapLayerMouseEvent) => {
        const feature = event.features?.[0];
        const source = map.getSource("sites") as maplibregl.GeoJSONSource | undefined;
        if (!feature || !source) {
          return;
        }

        const geometry = feature.geometry as
          | { type: "Point"; coordinates: [number, number] }
          | undefined;
        if (!geometry || geometry.type !== "Point") {
          return;
        }

        void source.getClusterExpansionZoom(feature.id as number).then((zoom) => {
          map.easeTo({ center: geometry.coordinates, zoom });
        });
      });

      map.on("click", "sites", (event: maplibregl.MapLayerMouseEvent) => {
        const feature = event.features?.[0];
        if (!feature) {
          return;
        }

        const geometry = feature.geometry as
          | { type: "Point"; coordinates: [number, number] }
          | undefined;
        if (!geometry || geometry.type !== "Point") {
          return;
        }

        // Идентификатор ищем в свойствах: строковые id GeoJSON-элементов в векторном слое
        // не сохраняются (у всех элементов feature.id равен 0).
        const externalId = feature.properties?.externalId;
        const site =
          typeof externalId === "string"
            ? sitesRef.current.find((s) => s.externalId === externalId)
            : undefined;
        if (!site) {
          return;
        }

        // Название площадки и снаряды — словами, как в карточке.
        const readableEquipment = equipmentLabels(site.equipment).join(", ");

        // Быстрый попап для мгновенной идентификации
        new maplibregl.Popup({ closeButton: false, closeOnClick: true })
          .setLngLat(geometry.coordinates)
          .setHTML(
            `<div style="font-size: 0.9rem">
              <strong style="display: block">${escapeHtml(site.name || messages["map.popup.noName"])}</strong>
              <span style="opacity: 0.8">${escapeHtml(readableEquipment || "—")}</span>
            </div>`,
          )
          .addTo(map);

        setSelectedSite(site);
        setActivePanel("details");
      });

      map.on("moveend", scheduleFetch);
      void fetchSites();

      setTimeout(() => {
        try {
          if (map.getLayer("building-3d")) {
            map.setLayoutProperty("building-3d", "visibility", "visible");
          }
        } catch {
          // 3D-здания опциональны: сбой стиля не должен ломать карту.
        }
      }, 1000);
    });

    return () => {
      if (fetchTimerRef.current) {
        clearTimeout(fetchTimerRef.current);
      }
      map.remove();
      mapRef.current = null;
    };
  }, [fetchSites]);

  useEffect(() => {
    const map = mapRef.current;
    const source = map?.getSource("sites") as maplibregl.GeoJSONSource | undefined;
    if (!map || !source) {
      return;
    }

    source.setData({
      type: "FeatureCollection",
      features: sites.map((site) => ({
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [site.location.lon, site.location.lat],
        },
        properties: {
          externalId: site.externalId,
          name: site.name,
          equipment: site.equipment.join(", "),
        },
      })),
    });
  }, [sites]);

  const handleMyLocation = () => {
    if (!navigator.geolocation) {
      alert(messages["map.geolocation.unsupported"]);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { longitude, latitude } = pos.coords;
        mapRef.current?.flyTo({
          center: [longitude, latitude],
          zoom: 15,
        });
      },
      () => {
        // Координаты не логируем (приватность). Сообщение единое для denied/failed.
        alert(messages["map.geolocation.denied"]);
      },
      { enableHighAccuracy: true },
    );
  };

  const sidePanelOpen = activePanel !== null && !isMobile;

  return (
    <div style={{ position: "relative", width: "100vw", height: "100vh" }}>
      {/*
        Заголовок и ссылка на игру — одним рядом поверх карты. Пустоты ряда карту не
        перекрывают: она остаётся перетаскиваемой вплоть до краёв плашек. Когда на широком
        экране слева открыта панель, ряд отступает вправо — иначе панель его накрывает;
        заодно он не заезжает на кнопки масштаба в правом верхнем углу.
      */}
      <div
        style={{
          position: "absolute",
          top: "1rem",
          left: sidePanelOpen ? `${SIDE_PANEL_WIDTH + 16}px` : "1rem",
          right: sidePanelOpen ? "3.5rem" : "1rem",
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

      <div ref={containerRef} style={{ width: "100%", height: "100%" }} data-testid="map" />

      <MapControls
        onMyLocation={handleMyLocation}
        onToggleFilters={() => setActivePanel(activePanel === "filters" ? null : "filters")}
      />

      {fetchState === "loading" && (
        <div
          data-testid="map-status-loading"
          role="status"
          aria-live="polite"
          style={{
            position: "absolute",
            top: "4.5rem",
            left: "50%",
            transform: "translateX(-50%)",
            backgroundColor: "var(--bg-color, white)",
            padding: "0.5rem 1rem",
            borderRadius: "20px",
            fontSize: "0.85rem",
            boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
            zIndex: 15,
          }}
        >
          {messages["map.state.loading"]}
        </div>
      )}

      {fetchState === "error" && (
        <div
          data-testid="map-status-error"
          role="alert"
          style={{
            position: "absolute",
            top: "4.5rem",
            left: "50%",
            transform: "translateX(-50%)",
            backgroundColor: "var(--error-bg)",
            color: "var(--error-text, #c0392b)",
            padding: "0.5rem 1rem",
            borderRadius: "20px",
            fontSize: "0.85rem",
            boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
            zIndex: 15,
          }}
        >
          {messages["map.state.error"]}
        </div>
      )}

      {fetchState === "empty" && (
        <div
          data-testid="map-status-empty"
          role="status"
          style={{
            position: "absolute",
            top: "4.5rem",
            left: "50%",
            transform: "translateX(-50%)",
            backgroundColor: "var(--bg-color, white)",
            padding: "0.5rem 1rem",
            borderRadius: "20px",
            fontSize: "0.85rem",
            boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
            zIndex: 15,
            maxWidth: "80vw",
            textAlign: "center",
          }}
        >
          {messages["map.state.empty"]}
        </div>
      )}

      {isStyleFailed && (
        <div role="alert" data-testid="map-status-map-error" style={styleErrorStyle}>
          {messages["map.state.mapError"]}{" "}
          <a href="/" style={{ color: "inherit", fontWeight: "bold" }}>
            {messages["map.state.reload"]}
          </a>
        </div>
      )}

      <ResponsivePanel
        mode={isMobile ? "mobile" : "desktop"}
        isOpen={activePanel === "filters"}
        onClose={() => setActivePanel(null)}
        title={messages["map.controls.filters"]}
      >
        <EquipmentFilter selected={equipment} onChange={setEquipment} />
      </ResponsivePanel>

      <ResponsivePanel
        mode={isMobile ? "mobile" : "desktop"}
        isOpen={activePanel === "details"}
        onClose={() => {
          setActivePanel(null);
          setSelectedSite(null);
        }}
        title={messages["map.details.title"]}
      >
        {selectedSite ? (
          <SiteDetails site={selectedSite} />
        ) : (
          <p style={{ opacity: 0.7 }}>{messages["map.details.empty"]}</p>
        )}
      </ResponsivePanel>

      {/*
        Атрибуция обязательна: OpenStreetMap (ODbL), OpenMapTiles и OpenFreeMap. Встроенная
        плашка MapLibre выключена: на сенсорных устройствах она разворачивается на всю ширину
        и закрывала эту подпись.
      */}
      <footer
        className="map-footer"
        style={
          sidePanelOpen
            ? {
                left: `${SIDE_PANEL_WIDTH + 16}px`,
                // Правый край — до кнопок управления (44 px у правого края).
                right: "4.25rem",
                // Плашка центрируется и не выходит за пределы места правее панели.
                maxWidth: `calc(100% - ${SIDE_PANEL_WIDTH + 16}px - 4.25rem)`,
              }
            : undefined
        }
      >
        <a href="https://www.openstreetmap.org/copyright" rel="license">
          {messages["map.attribution"]}
        </a>
        {" ("}
        <a href="https://www.openstreetmap.org/copyright" rel="license">
          {messages["map.license"]}
        </a>
        {") · "}
        <a href="https://www.openmaptiles.org/">{messages["map.openmaptiles"]}</a>
        {" · "}
        <a href="https://openfreemap.org/">{messages["map.openfreemap"]}</a>
      </footer>
    </div>
  );
}
