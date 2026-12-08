"use client";

import { messages } from "@playgrounds/shared";

import { LocateIcon, SlidersIcon } from "./icons";
import styles from "./MapView.module.css";

type MapControlsProps = {
  /** Местоположение показано на карте: кнопка в нажатом состоянии. */
  isMyLocationOn: boolean;
  onMyLocation: () => void;
  onToggleFilters: () => void;
};

/** Кнопки справа сверху: местоположение и фильтры по снарядам, 48×48. */
export function MapControls({
  isMyLocationOn,
  onMyLocation,
  onToggleFilters,
}: MapControlsProps) {
  return (
    <div className={styles.controls}>
      <button
        type="button"
        className={styles.controlButton}
        onClick={onMyLocation}
        title={messages["map.controls.myLocation"]}
        aria-label={messages["map.controls.myLocation"]}
        aria-pressed={isMyLocationOn}
        data-testid="my-location"
      >
        <LocateIcon />
      </button>
      <button
        type="button"
        className={styles.controlButton}
        onClick={onToggleFilters}
        title={messages["map.controls.filters"]}
        aria-label={messages["map.controls.filters"]}
        data-testid="toggle-filters"
      >
        <SlidersIcon />
      </button>
    </div>
  );
}
