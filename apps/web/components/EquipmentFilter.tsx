"use client";

import { EQUIPMENT_VALUES, type Equipment, messages } from "@playgrounds/shared";

type EquipmentFilterProps = {
  selected: Equipment[];
  onChange: (selected: Equipment[]) => void;
};

export function EquipmentFilter({ selected, onChange }: EquipmentFilterProps) {
  const toggle = (value: Equipment) => {
    onChange(
      selected.includes(value)
        ? selected.filter((item) => item !== value)
        : [...selected, value],
    );
  };

  const clearAll = () => onChange([]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }} data-testid="equipment-filter">
      <div style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        fontSize: "0.9rem",
        fontWeight: "bold"
      }}>
        <span>{messages["map.filter.title"]}</span>
        {selected.length > 0 && (
          <button
            onClick={clearAll}
            style={{
              background: "none",
              border: "none",
              color: "var(--accent-color, #ff6b35)",
              cursor: "pointer",
              fontSize: "0.8rem",
              padding: 0
            }}
          >
            {messages["map.geolocation.reset"]}
          </button>
        )}
      </div>
      <div style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "0.5rem"
      }}>
        {EQUIPMENT_VALUES.map((value) => {
          const isActive = selected.includes(value);
          return (
            <button
              key={value}
              onClick={() => toggle(value)}
              style={{
                padding: "0.4rem 0.8rem",
                borderRadius: "20px",
                border: `1px solid ${isActive ? "var(--accent-strong-color, #b84d26)" : "#ccc"}`,
                backgroundColor: isActive ? "var(--accent-strong-color, #b84d26)" : "transparent",
                color: isActive ? "white" : "inherit",
                cursor: "pointer",
                fontSize: "0.85rem",
                transition: "all 0.2s ease",
                outline: "none"
              }}
            >
              {messages[`map.filter.${value}` as keyof typeof messages]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
