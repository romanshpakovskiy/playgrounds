"use client";

import { messages } from "@playgrounds/shared";

type MapControlsProps = {
  onMyLocation: () => void;
  onToggleFilters: () => void;
};

export function MapControls({ onMyLocation, onToggleFilters }: MapControlsProps) {
  return (
    <div style={{
      position: "absolute",
      bottom: "2rem",
      right: "1rem",
      display: "flex",
      flexDirection: "column",
      gap: "0.75rem",
      zIndex: 20
    }}>
      <button
        onClick={onToggleFilters}
        title={messages["map.controls.filters"]}
        aria-label={messages["map.controls.filters"]}
        data-testid="toggle-filters"
        style={{
          width: "44px",
          height: "44px",
          borderRadius: "50%",
          backgroundColor: "white",
          border: "1px solid #ddd",
          boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
          cursor: "pointer",
          fontSize: "1.2rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "center"
        }}
      >
        ⚙️
      </button>
      <button
        onClick={onMyLocation}
        title={messages["map.controls.myLocation"]}
        aria-label={messages["map.controls.myLocation"]}
        data-testid="my-location"
        style={{
          width: "44px",
          height: "44px",
          borderRadius: "50%",
          backgroundColor: "white",
          border: "1px solid #ddd",
          boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
          cursor: "pointer",
          fontSize: "1.2rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "center"
        }}
      >
        📍
      </button>
    </div>
  );
}
