/**
 * Внешность персонажа: всё, что можно поменять, не трогая отрисовку и механику.
 *
 * Пропорции лежат рядом, в FIGURE (figure.ts). Цвета персонажа одни и те же в светлой и
 * тёмной теме — он должен оставаться узнаваемым.
 */

export type Palette = Readonly<{
  id: string;
  skin: string;
  /** Тень на коже: под волосами и под подбородком. */
  skinShade: string;
  hair: string;
  /** Блик на волосах. */
  hairShine: string;
  nose: string;
  /** Румянец на щеках; рисуется полупрозрачным. */
  cheek: string;
  freckle: string;
  lips: string;
  /** Темнота открытого рта. */
  mouth: string;
  tongue: string;
  /** Майка, полоса на груди, светлая полоса и красная окантовка горловины и пройм. */
  top: string;
  topShade: string;
  topStripe: string;
  topStripeLight: string;
  trim: string;
  /** Штаны, лампас и его светлая канва. */
  pants: string;
  pantsShade: string;
  pantsStripe: string;
  pantsStripeEdge: string;
  shoe: string;
  sole: string;
  shoeDark: string;
}>;

export const PALETTES = {
  /** Мальчик с листа персонажа: тёмная майка с красной полосой, тёмные штаны с лампасами. */
  boy: {
    id: "boy",
    skin: "#F6CBA3",
    skinShade: "#E3A87C",
    hair: "#231E26",
    hairShine: "#4A4150",
    nose: "#EA4640",
    cheek: "#F58F86",
    freckle: "#CF8258",
    lips: "#D8382F",
    mouth: "#5A1C20",
    tongue: "#F58A9A",
    top: "#303644",
    topShade: "#232833",
    topStripe: "#DC4A44",
    topStripeLight: "#D9DCE2",
    trim: "#DC4A44",
    pants: "#2B3140",
    pantsShade: "#20242F",
    pantsStripe: "#DC4A44",
    pantsStripeEdge: "#E4E6EB",
    shoe: "#DDE0E5",
    sole: "#F5F6F8",
    shoeDark: "#3A3F4B",
  },
} as const satisfies Record<string, Palette>;

/** Цвета, общие для любой палитры. */
export const INK = {
  outline: "#2B1C18",
  eyeWhite: "#FFFFFF",
  pupil: "#1C1416",
  teeth: "#FFFFFF",
  sweat: "#9BDCFF",
  sweatLine: "#3FA9E8",
  star: "#FFD84D",
} as const;

export type Look = Readonly<{
  palette: Palette;
  /** Веснушки на щеках. */
  freckles: boolean;
}>;

/** Как персонаж выглядит в игре. Поменял здесь — поменял везде. */
export const LOOK: Look = {
  palette: PALETTES.boy,
  freckles: true,
};
