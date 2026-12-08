import { describe, expect, it } from "vitest";

import { PIN_COLORS, PIN_IMAGE_IDS, PIN_PIXEL_RATIO, PIN_SIZE, pinDataUrl, pinSvg } from "./mapPins";

describe("pinSvg", () => {
  it("draws a teardrop in the token colour with a white outline and a white centre", () => {
    const svg = pinSvg(PIN_COLORS.regular, PIN_SIZE.regular);

    expect(svg).toContain('fill="#E5484D"');
    expect(svg).toContain('stroke="#FFFFFF"');
    // Внутри капли — белый кружок, как в прототипе.
    expect(svg).toMatch(/<circle[^>]*fill="#FFFFFF"/);
    // Фигура рисуется вдвое крупнее логического размера: изображение регистрируется с pixelRatio 2.
    expect(svg).toContain('width="72"');
    expect(svg).toContain('height="90"');
    expect(svg).toContain('viewBox="0 0 36 45"');
  });

  it("makes the selected pin green and larger: 44×55 against 36×45", () => {
    const svg = pinSvg(PIN_COLORS.selected, PIN_SIZE.selected);

    expect(svg).toContain('fill="#15803D"');
    expect(svg).toContain('width="88"');
    expect(svg).toContain('height="110"');
    expect(PIN_SIZE.selected.width).toBeGreaterThan(PIN_SIZE.regular.width);
    expect(PIN_SIZE.selected.height).toBeGreaterThan(PIN_SIZE.regular.height);
  });

  it("keeps the tip of the pin at the bottom centre, so the icon anchors there", () => {
    const { width, height } = PIN_SIZE.regular;
    const svg = pinSvg(PIN_COLORS.regular, PIN_SIZE.regular);
    const path = /<path d="([^"]+)"/.exec(svg)?.[1] ?? "";

    // Контур не выходит за логическую рамку, остриё — посередине нижней грани.
    const numbers = path.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    expect(numbers.length).toBeGreaterThan(0);
    expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...numbers)).toBe(height);
    expect(path).toContain(` ${width / 2} ${height}`);
  });

  it("pinDataUrl encodes the picture as a data url that needs no network", () => {
    const url = pinDataUrl(pinSvg(PIN_COLORS.regular, PIN_SIZE.regular));

    expect(url.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    expect(decodeURIComponent(url.split(",", 2)[1] ?? "")).toContain("<svg");
  });

  it("names the two images and the pixel ratio the map registers them with", () => {
    expect(PIN_IMAGE_IDS).toEqual({
      regular: "playgrounds-pin",
      selected: "playgrounds-pin-selected",
    });
    expect(PIN_PIXEL_RATIO).toBe(2);
    // Цвета — из таблицы токенов спецификации 0004.
    expect(PIN_COLORS).toEqual({
      regular: "#E5484D",
      selected: "#15803D",
      outline: "#FFFFFF",
      pending: "#D97706",
    });
  });
});
