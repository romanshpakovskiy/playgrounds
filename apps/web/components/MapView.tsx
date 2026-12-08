"use client";

import { CITIES, type Equipment, type SiteSummary, messages } from "@playgrounds/shared";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

import { GameLink } from "@/app/game/GameLink";
import {
  PIN_COLORS,
  PIN_IMAGE_IDS,
  PIN_PIXEL_RATIO,
  PIN_SIZE,
  pinDataUrl,
  pinSvg,
} from "@/app/lib/mapPins";
import { MAP_FETCH_LIMIT } from "@/app/lib/siteLinks";

import { EquipmentFilter } from "./EquipmentFilter";
import { MapControls } from "./MapControls";
import { PullUpBarIcon } from "./icons";
import { ResponsivePanel, SIDE_PANEL_WIDTH } from "./ResponsivePanel";
import { SiteCard } from "./SiteCard";
import { SiteModal } from "./SiteModal";
import styles from "./MapView.module.css";

const vectorStyleUrl = "https://tiles.openfreemap.org/styles/liberty";

type FetchState = "idle" | "loading" | "error" | "empty";

type Coordinates = { lon: number; lat: number };

/** Сколько секунд показывается сообщение о сбое геолокации. */
const GEOLOCATION_ERROR_SECONDS = 6;

/** Отступ от открытой боковой панели: верхний и нижний ряд карты обходят её стороной. */
const CARD_GAP = 16;

/**
 * Элемент площадки в источнике GeoJSON. Выбранная площадка отмечена в свойствах элемента:
 * состояние элемента (feature-state) нельзя читать в layout-свойствах — таких, как icon-image.
 */
const toFeatures = (sites: readonly SiteSummary[], selectedSiteId: string | null) =>
  sites.map((site) => ({
    type: "Feature" as const,
    geometry: {
      type: "Point" as const,
      coordinates: [site.location.lon, site.location.lat] as [number, number],
    },
    properties: { siteId: site.id, selected: site.id === selectedSiteId },
  }));

/** Класс CSS-модуля для элементов, которые создаются вне JSX (метка «Вы здесь»). */
const classOf = (name: string | undefined): string => name ?? "";

/** Загружает картинку метки из SVG-строки — без сети и без файла в `public/`. */
const loadPinImage = (svg: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The pin image did not load"));
    image.src = pinDataUrl(svg);
  });

/** Плашки состояний загрузки — по центру под верхним рядом. */
const statusStyle = {
  position: "absolute" as const,
  top: "4.5rem",
  left: "50%",
  transform: "translateX(-50%)",
  padding: "0.5rem 1rem",
  borderRadius: "20px",
  fontSize: "0.85rem",
  boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
  zIndex: 15,
};

/** Пояснение в центре пустой карты: подложка не загрузилась, карта бесполезна. */
const styleErrorStyle = {
  ...statusStyle,
  top: "50%",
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
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const equipmentRef = useRef<Equipment[]>([]);
  const sitesRef = useRef<SiteSummary[]>([]);
  const selectedSiteIdRef = useRef<string | null>(null);
  const fetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Элемент, с которого фокус перешёл в карточку: туда он вернётся при закрытии. */
  const cardTriggerRef = useRef<HTMLElement | null>(null);

  const [sites, setSites] = useState<SiteSummary[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [isCardOpen, setIsCardOpen] = useState(false);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [activeSiteIndex, setActiveSiteIndex] = useState(0);
  const [myLocation, setMyLocation] = useState<Coordinates | null>(null);
  const [geolocationError, setGeolocationError] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [fetchState, setFetchState] = useState<FetchState>("idle");
  const [isStyleFailed, setIsStyleFailed] = useState(false);

  useEffect(() => {
    sitesRef.current = sites;
  }, [sites]);

  useEffect(() => {
    selectedSiteIdRef.current = selectedSiteId;
  }, [selectedSiteId]);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  /** Передаёт карте список площадок и то, какая из них выбрана: метки рисуются из этих данных. */
  const syncPins = useCallback(() => {
    const source = mapRef.current?.getSource("sites") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (!source) {
      return;
    }
    source.setData({
      type: "FeatureCollection",
      features: toFeatures(sitesRef.current, selectedSiteIdRef.current),
    });
  }, []);

  /** Открывает карточку площадки; фокус вернётся к `trigger`, когда её закроют. */
  const openCard = useCallback((site: SiteSummary, trigger?: HTMLElement | null) => {
    cardTriggerRef.current = trigger ?? null;
    setIsDetailsOpen(false);
    setSelectedSiteId(site.id);
    setIsCardOpen(true);
  }, []);

  const closeCard = useCallback(() => {
    setSelectedSiteId(null);
    setIsCardOpen(false);
    setIsDetailsOpen(false);
    const trigger = cardTriggerRef.current;
    cardTriggerRef.current = null;
    // Фокус возвращается туда, откуда пришёл, — если элемент ещё на странице.
    if (trigger?.isConnected) {
      trigger.focus();
    }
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
      // Площадка, которой нет в новом списке (карта сдвинулась или сменился фильтр),
      // теряет выделение и карточку: метки её уже нет.
      const selectedId = selectedSiteIdRef.current;
      if (selectedId && !data.sites.some((site) => site.id === selectedId)) {
        closeCard();
      }
      setSites(data.sites);
      setFetchState(data.sites.length === 0 ? "empty" : "idle");
    } catch {
      setFetchState("error");
    }
  }, [closeCard]);

  useEffect(() => {
    equipmentRef.current = equipment;
    if (mapRef.current) {
      void fetchSites();
    }
  }, [equipment, fetchSites]);

  // Данные меток обновляются вслед за списком площадок и за выбором.
  useEffect(() => {
    syncPins();
  }, [sites, selectedSiteId, syncPins]);

  const showGeolocationError = (text: string) => {
    if (errorTimerRef.current) {
      clearTimeout(errorTimerRef.current);
    }
    setGeolocationError(text);
    errorTimerRef.current = setTimeout(
      () => setGeolocationError(null),
      GEOLOCATION_ERROR_SECONDS * 1000,
    );
  };

  /** Элемент метки «Вы здесь»: точка с пульсом и подпись. */
  const createYouAreHereElement = () => {
    const element = document.createElement("div");
    element.className = classOf(styles.youAreHere);
    element.setAttribute("role", "img");
    element.setAttribute("aria-label", messages["map.youAreHere"]);
    element.dataset.testid = "you-are-here";

    const dot = document.createElement("span");
    dot.className = classOf(styles.youAreHereDot);
    const pulse = document.createElement("span");
    pulse.className = classOf(styles.youAreHerePulse);
    dot.append(pulse);

    const label = document.createElement("span");
    label.className = classOf(styles.youAreHereLabel);
    label.textContent = messages["map.youAreHere"];

    element.append(dot, label);
    return element;
  };

  const removeMyLocation = () => {
    markerRef.current?.remove();
    markerRef.current = null;
    setMyLocation(null);
  };

  const handleMyLocation = () => {
    // Повторное нажатие убирает метку — координаты больше не запрашиваются.
    if (myLocation) {
      removeMyLocation();
      return;
    }

    const map = mapRef.current;
    if (!map) {
      return;
    }
    if (!navigator.geolocation) {
      showGeolocationError(messages["map.geolocation.unsupported"]);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!mapRef.current) {
          return;
        }
        // Координаты устройства остаются в браузере: в логи и на сервер они не уходят.
        const location = {
          lon: position.coords.longitude,
          lat: position.coords.latitude,
        };
        markerRef.current?.remove();
        markerRef.current = new maplibregl.Marker({ element: createYouAreHereElement() })
          .setLngLat([location.lon, location.lat])
          .addTo(map);
        map.flyTo({ center: [location.lon, location.lat], zoom: Math.max(map.getZoom(), 15) });
        setMyLocation(location);
      },
      // Сообщение единое для отказа и сбоя: браузер причину не сообщает.
      () => showGeolocationError(messages["map.geolocation.denied"]),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  };

  /** Список площадок для клавиатуры и экранных дикторов: одна остановка Tab, стрелки листают. */
  const handleSitesKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const count = sites.length;
    if (count === 0) {
      return;
    }

    let nextIndex: number | null = null;
    switch (event.key) {
      case "ArrowDown":
        nextIndex = Math.min(activeSiteIndex + 1, count - 1);
        break;
      case "ArrowUp":
        nextIndex = Math.max(activeSiteIndex - 1, 0);
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = count - 1;
        break;
      case "Enter":
      case " ": {
        const site = sites[activeSiteIndex];
        if (site) {
          openCard(site, event.currentTarget);
        }
        event.preventDefault();
        return;
      }
      case "Escape":
        closeCard();
        return;
      default:
        return;
    }

    event.preventDefault();
    setActiveSiteIndex(nextIndex);
    // Активная площадка подсвечивается на карте: метка зеленеет, карта переносится к ней.
    const site = sites[nextIndex];
    if (site) {
      setSelectedSiteId(site.id);
      mapRef.current?.easeTo({ center: [site.location.lon, site.location.lat], duration: 400 });
    }
  };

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

      // Кластеры — того же цвета, что и метки: карта читается как одна система.
      map.addLayer({
        id: "sites-cluster",
        type: "circle",
        source: "sites",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": PIN_COLORS.regular,
          "circle-radius": ["step", ["get", "point_count"], 18, 10, 24, 50, 32],
          "circle-stroke-color": PIN_COLORS.outline,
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

      void Promise.all([
        loadPinImage(pinSvg(PIN_COLORS.regular, PIN_SIZE.regular)),
        loadPinImage(pinSvg(PIN_COLORS.selected, PIN_SIZE.selected)),
      ])
        .then(([regular, selected]) => {
          map.addImage(PIN_IMAGE_IDS.regular, regular, { pixelRatio: PIN_PIXEL_RATIO });
          map.addImage(PIN_IMAGE_IDS.selected, selected, { pixelRatio: PIN_PIXEL_RATIO });

          // Два слоя меток: обычные и выбранная. Выбранная крупнее, зелёная и всегда видна —
          // не прячется за соседями.
          map.addLayer({
            id: "sites",
            type: "symbol",
            source: "sites",
            filter: ["all", ["!", ["has", "point_count"]], ["!=", ["get", "selected"], true]],
            layout: {
              "icon-image": PIN_IMAGE_IDS.regular,
              // Остриё капли стоит в точке площадки.
              "icon-anchor": "bottom",
              "icon-allow-overlap": false,
            },
          });
          map.addLayer({
            id: "sites-selected",
            type: "symbol",
            source: "sites",
            filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "selected"], true]],
            layout: {
              "icon-image": PIN_IMAGE_IDS.selected,
              "icon-anchor": "bottom",
              "icon-allow-overlap": true,
            },
          });
          // MapLibre отбрасывает слой с недопустимым свойством молча — только событие error.
          // Без меток карта бесполезна, как без стиля.
          if (!map.getLayer("sites") || !map.getLayer("sites-selected")) {
            setIsStyleFailed(true);
            return;
          }
          syncPins();

          // Один обработчик клика по карте: метка, кластер или пустое место.
          map.on("click", (event: maplibregl.MapMouseEvent) => {
            const current = mapRef.current;
            if (!current) {
              return;
            }
            // Идентификатор ищем в свойствах: строковые id GeoJSON-элементов в векторном слое
            // не сохраняются (у всех элементов feature.id равен 0).
            const [pin] = current.queryRenderedFeatures(event.point, {
              layers: ["sites", "sites-selected"],
            });
            const siteId = pin?.properties?.siteId;
            const site =
              typeof siteId === "string"
                ? sitesRef.current.find((item) => item.id === siteId)
                : undefined;
            if (site) {
              openCard(site);
              return;
            }

            const [cluster] = current.queryRenderedFeatures(event.point, {
              layers: ["sites-cluster"],
            });
            const geometry = cluster?.geometry as
              | { type: "Point"; coordinates: [number, number] }
              | undefined;
            if (cluster && geometry?.type === "Point") {
              const source = current.getSource("sites") as maplibregl.GeoJSONSource;
              void source
                .getClusterExpansionZoom(cluster.id as number)
                .then((zoom) => {
                  map.easeTo({ center: geometry.coordinates, zoom });
                });
              return;
            }

            // Клик по пустому месту закрывает карточку.
            closeCard();
          });
        })
        .catch(() => {
          // Без изображений меток площадки не видны — карта бесполезна, как без стиля.
          setIsStyleFailed(true);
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
      if (errorTimerRef.current) {
        clearTimeout(errorTimerRef.current);
      }
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [fetchSites, syncPins, openCard, closeCard]);

  const sidePanelOpen = isFiltersOpen && !isMobile;
  const selectedSite = sites.find((site) => site.id === selectedSiteId) ?? null;
  const isCardShown = selectedSite !== null && isCardOpen && !isDetailsOpen;

  return (
    <div
      className={styles.map}
      data-testid="map-root"
      data-selected-site={selectedSiteId ?? ""}
      data-my-location={myLocation ? "on" : "off"}
    >
      <h1 className={styles.srOnly}>{messages["map.title"]}</h1>

      {/*
        Плашка и ссылка на игру — одним рядом поверх карты. Пустоты ряда карту не
        перекрывают: она остаётся перетаскиваемой вплоть до краёв плашек. Когда на широком
        экране слева открыта панель фильтров, ряд отступает вправо — иначе панель его накрывает.
      */}
      <div
        className={styles.topRow}
        style={
          sidePanelOpen
            ? { left: `${SIDE_PANEL_WIDTH + CARD_GAP}px`, right: "3.5rem" }
            : undefined
        }
      >
        <div className={styles.brand} data-testid="map-brand">
          <span className={styles.brandIcon}>
            <PullUpBarIcon />
          </span>
          <span>{messages["app.title"]}</span>
        </div>
        <GameLink compact />
      </div>

      <div ref={containerRef} style={{ width: "100%", height: "100%" }} data-testid="map" />

      <MapControls
        isMyLocationOn={myLocation !== null}
        onMyLocation={handleMyLocation}
        onToggleFilters={() => setIsFiltersOpen(!isFiltersOpen)}
      />

      {geolocationError && (
        <div
          role="alert"
          className={styles.geolocationError}
          data-testid="map-geolocation-error"
        >
          {geolocationError}
        </div>
      )}

      {fetchState === "loading" && (
        <div
          data-testid="map-status-loading"
          role="status"
          aria-live="polite"
          style={{
            ...statusStyle,
            backgroundColor: "var(--bg-color, white)",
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
            ...statusStyle,
            backgroundColor: "var(--error-bg)",
            color: "var(--error-text, #c0392b)",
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
            ...statusStyle,
            backgroundColor: "var(--bg-color, white)",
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
        isOpen={isFiltersOpen}
        onClose={() => setIsFiltersOpen(false)}
        title={messages["map.controls.filters"]}
      >
        <EquipmentFilter selected={equipment} onChange={setEquipment} />
      </ResponsivePanel>

      {/*
        Метки рисуются на холсте и для вспомогательных технологий невидимы. Список площадок
        даёт к ним доступ с клавиатуры и экранным диктором: одна остановка Tab, стрелки
        листают площадки, Enter открывает карточку.
      */}
      <div
        role="listbox"
        aria-label={messages["map.sitesList"]}
        tabIndex={0}
        className={styles.srOnly}
        data-testid="map-sites-list"
        onKeyDown={handleSitesKeyDown}
      >
        {sites.map((site, index) => (
          <div
            key={site.id}
            role="option"
            aria-selected={index === activeSiteIndex}
          >
            {site.name || messages["app.noName"]}
          </div>
        ))}
      </div>

      {/*
        Атрибуция обязательна: OpenStreetMap (ODbL), OpenMapTiles и OpenFreeMap. Встроенная
        плашка MapLibre выключена: на сенсорных устройствах она разворачивается на всю ширину
        и закрывала эту подпись.
      */}
      <div
        className={styles.dock}
        style={
          sidePanelOpen
            ? {
                left: `${SIDE_PANEL_WIDTH + CARD_GAP}px`,
                // Правый край — до кнопок управления (44 px у правого края).
                paddingRight: "4.25rem",
              }
            : undefined
        }
      >
        {isCardShown && (
          <SiteCard
            key={selectedSite.id}
            site={selectedSite}
            onDetails={() => setIsDetailsOpen(true)}
            onClose={closeCard}
          />
        )}

        <div className={styles.dockFooter}>
          <footer className="map-footer">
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
      </div>

      {selectedSite && isDetailsOpen && (
        <SiteModal site={selectedSite} onClose={() => setIsDetailsOpen(false)} />
      )}
    </div>
  );
}
