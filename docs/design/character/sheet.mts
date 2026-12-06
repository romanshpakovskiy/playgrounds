/**
 * Лист персонажа игры «Подтягивания» — из работающего компонента, а не от руки.
 *
 * Рисует все состояния и мины персонажа (apps/web/app/game/CharacterFigure.tsx) в одну
 * картинку: так сверяют вид с листом-образцом (reference-sheet.jpeg). Запуск из корня
 * проекта:
 *
 *   pnpm exec tsx --tsconfig apps/web/tsconfig.json docs/design/character/sheet.mts [каталог для картинок]
 *
 * По умолчанию картинки кладутся рядом со скриптом: character-sheet-light и
 * character-sheet-dark (PNG и SVG). Это документация, а не код игры.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { CharacterFigure } from "../../../apps/web/app/game/CharacterFigure.tsx";
import type { Expression } from "../../../apps/web/app/game/expression.ts";
import { figurePose } from "../../../apps/web/app/game/figure.ts";
import { LOOK } from "../../../apps/web/app/game/look.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const out = process.argv[2] === undefined ? here : resolve(process.argv[2]);

/** Состояние для панели листа. */
type State = {
  title: string;
  expression: Expression;
  /** Высота корпуса и ног. */
  lift?: [number, number];
  exhaustion?: number;
  blink?: boolean;
  tremble?: boolean;
};

const STATES: State[] = [
  { title: "Вис", expression: "idle" },
  { title: "Подъём", expression: "effort", lift: [0.5, 0.25] },
  { title: "Вершина", expression: "top", lift: [1, 1] },
  { title: "Сбой", expression: "stumble", lift: [0.6, 0.3], exhaustion: 0.1 },
  { title: "Падение", expression: "falling", lift: [0.3, 0.1] },
  { title: "На земле", expression: "fallen" },
  { title: "Рекорд", expression: "record" },
  { title: "Свежий", expression: "idle" },
  { title: "Устал", expression: "idle", exhaustion: 0.6 },
  { title: "На пределе", expression: "idle", exhaustion: 0.92, tremble: true },
  { title: "Моргает", expression: "idle", blink: true },
];

const FACES: State[] = [
  { title: "Вис", expression: "idle" },
  { title: "Подъём", expression: "effort" },
  { title: "Вершина", expression: "top" },
  { title: "Сбой", expression: "stumble", exhaustion: 0.1 },
  { title: "Падение", expression: "falling" },
  { title: "На земле", expression: "fallen" },
  { title: "Рекорд", expression: "record" },
  { title: "Устал", expression: "idle", exhaustion: 0.6 },
  { title: "На пределе", expression: "idle", exhaustion: 0.92 },
];

type Page = {
  setContent(html: string): Promise<void>;
  screenshot(options: { path: string }): Promise<void>;
};
type Browser = { newPage(): Promise<Page>; close(): Promise<void> };

const webRequire = createRequire(resolve(root, "apps/web/package.json"));
const React = webRequire("react") as {
  createElement: (component: unknown, props: unknown) => unknown;
};
const { renderToStaticMarkup } = webRequire("react-dom/server") as {
  renderToStaticMarkup: (element: unknown) => string;
};

/** Панель с персонажем в позе и с миной состояния — целиком svg, чтобы React знал, что это SVG. */
function panel(
  state: State,
  index: number,
  x: number,
  y: number,
  size: [number, number],
  view: string,
  scale: number,
  bar: boolean,
): string {
  const [width, height] = size;
  const [vx, , vw] = view.split(" ").map(Number);
  const [body, legs] = state.lift ?? [0, 0];
  const character = renderToStaticMarkup(
    React.createElement(
      "svg",
      {
        x: (width - vw * scale) / 2,
        y: 30,
        width: vw * scale,
        height: height - 30 - 4,
        viewBox: view,
        overflow: "hidden" as const,
      },
      bar
        ? React.createElement("line", {
            x1: vx,
            y1: 0,
            x2: vx + vw,
            y2: 0,
            stroke: "var(--bar)",
            strokeWidth: 2.6,
            strokeLinecap: "round",
          })
        : null,
      React.createElement(CharacterFigure, {
        pose: figurePose(body, legs),
        expression: state.expression,
        exhaustion: state.exhaustion ?? 0,
        blink: state.blink === true,
        tremble: state.tremble === true,
        look: LOOK,
        clipPrefix: `sheet-${index}`,
      }),
    ),
  );
  return (
    `<g transform="translate(${x} ${y})">` +
    `<rect width="${width}" height="${height}" rx="10" fill="var(--panel)" stroke="var(--line)"/>` +
    character +
    `<text x="12" y="20" class="title">${state.title}</text>` +
    `</g>`
  );
}

/** Ряд панелей; возвращает разметку и высоту ряда. */
function row(
  states: State[],
  startIndex: number,
  y: number,
  perRow: number,
  size: [number, number],
  view: string,
  scale: number,
  bar: boolean,
): { svg: string; height: number } {
  const gap = 14;
  const lines = Math.ceil(states.length / perRow);
  const svg = states
    .map((state, index) =>
      panel(
        state,
        startIndex + index,
        40 + (index % perRow) * (size[0] + gap),
        y + Math.floor(index / perRow) * (size[1] + gap),
        size,
        view,
        scale,
        bar,
      ),
    )
    .join("");
  return { svg, height: lines * size[1] + (lines - 1) * gap };
}

function sheet(theme: "light" | "dark"): string {
  const light = theme === "light";
  const colours = light
    ? { bg: "#F6F4EE", panel: "#FFFFFF", line: "#D8D3C8", text: "#1E1A17", sub: "#5C554D", bar: "#7C838C" }
    : { bg: "#15181F", panel: "#1D2129", line: "#333944", text: "#F1EDE7", sub: "#A9A39A", bar: "#8B929B" };
  const states = row(STATES, 0, 96, 6, [200, 364], "-44 -62 88 166", 2, true);
  const facesTop = 96 + states.height + 58;
  const faces = row(FACES, STATES.length, facesTop, 5, [214, 224], "-34 -37 68 70", 2.6, false);
  const width = 40 + 6 * 200 + 5 * 14 + 40;
  const height = facesTop + faces.height + 40;
  const vars = Object.entries(colours)
    .map(([name, value]) => `--${name}:${value}`)
    .join(";");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="${vars}">` +
    `<style>text{font-family:-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;fill:var(--text)} .title{font-size:16px;font-weight:700} .head{font-size:24px;font-weight:800} .sub{font-size:15px;fill:var(--sub)}</style>` +
    `<rect width="${width}" height="${height}" fill="var(--bg)"/>` +
    `<text x="40" y="46" class="head">Состояния и усталость</text>` +
    `<text x="40" y="72" class="sub">Персонаж игры «Подтягивания» из работающего кода. Тема: ${light ? "светлая" : "тёмная"}; эталон вида — reference-sheet.jpeg.</text>` +
    states.svg +
    `<text x="40" y="${facesTop - 22}" class="head">Мордочка крупно</text>` +
    faces.svg +
    `</svg>`
  );
}

async function toPng(svg: string, file: string): Promise<void> {
  const { chromium } = createRequire(resolve(root, "apps/web/package.json"))("@playwright/test") as {
    chromium: { launch(): Promise<Browser> };
  };
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(
    `<style>html,body{margin:0;padding:0;background:transparent}svg{display:block}</style>${svg}`,
  );
  await page.screenshot({ path: file });
  await browser.close();
}

mkdirSync(out, { recursive: true });
for (const theme of ["light", "dark"] as const) {
  const svg = sheet(theme);
  writeFileSync(resolve(out, `character-sheet-${theme}.svg`), svg);
  await toPng(svg, resolve(out, `character-sheet-${theme}.png`));
}
console.log(`Лист персонажа: ${out}`);
