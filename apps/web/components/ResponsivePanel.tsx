"use client";

import React, { type ReactNode } from "react";

type PanelMode = "mobile" | "desktop";

/** Ширина боковой панели на широком экране — карта уступает ей столько же слева. */
export const SIDE_PANEL_WIDTH = 350;

type ResponsivePanelProps = {
  children: ReactNode;
  isOpen: boolean;
  onClose: () => void;
  mode: PanelMode;
  title?: string;
};

export function ResponsivePanel({
  children,
  isOpen,
  onClose,
  mode,
  title,
}: ResponsivePanelProps) {
  if (!isOpen) return null;

  if (mode === "desktop") {
    return (
      // Панель накрывает карту слева. Без абсолютного позиционирования она вставала
      // в поток под картой — за нижним краем экрана, где её никто не видел.
      <aside
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: `${SIDE_PANEL_WIDTH}px`,
          height: "100%",
          boxSizing: "border-box",
          backgroundColor: "var(--bg-color, white)",
          borderRight: "1px solid var(--border-color)",
          display: "flex",
          flexDirection: "column",
          zIndex: 20,
          boxShadow: "2px 0 8px rgba(0,0,0,0.05)",
        }}
      >
        {title && (
          <div style={{
            padding: "1.5rem",
            borderBottom: "1px solid var(--border-color)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontWeight: "bold",
            fontSize: "1.1rem"
          }}>
            {title}
            <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: "1.2rem" }}>×</button>
          </div>
        )}
        <div style={{ padding: "1.5rem", overflowY: "auto", flex: 1 }}>
          {children}
        </div>
      </aside>
    );
  }

  return (
    <div
      style={{
        position: "fixed",
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 100,
        transition: "transform 0.3s ease-out",
        transform: "translateY(0)", // Simplified for now, could add state-based height
      }}
    >
      <div
        style={{
          backgroundColor: "var(--bg-color, white)",
          borderTopLeftRadius: "20px",
          borderTopRightRadius: "20px",
          boxShadow: "0 -4px 16px rgba(0,0,0,0.1)",
          maxHeight: "80vh",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            width: "40px",
            height: "4px",
            backgroundColor: "var(--border-color)",
            borderRadius: "2px",
            margin: "12px auto",
            cursor: "pointer"
          }}
          onClick={onClose}
        />
        {title && (
          <div style={{
            padding: "0 1.5rem 1rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontWeight: "bold",
            fontSize: "1.1rem"
          }}>
            {title}
            <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", fontSize: "1.2rem" }}>×</button>
          </div>
        )}
        <div style={{ padding: "0 1.5rem 1.5rem", overflowY: "auto" }}>
          {children}
        </div>
      </div>
    </div>
  );
}
