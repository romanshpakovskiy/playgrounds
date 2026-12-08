/**
 * Метки площадок на карте — капли, как в прототипе (спецификация 0004, таблица токенов).
 */

/** Цвета меток. */
export const PIN_COLORS = {
  /** Обычная площадка. */
  regular: "#E5484D",
  /** Выбранная площадка. */
  selected: "#15803D",
  /** Обводка и кружок внутри капли. */
  outline: "#FFFFFF",
  /** Заявка на модерации — видна только администратору. */
  pending: "#D97706",
} as const;

/** Логический размер метки в CSS-пикселях. */
export const PIN_SIZE = {
  regular: { width: 36, height: 45 },
  selected: { width: 44, height: 55 },
} as const;

/**
 * Изображения рисуются вдвое крупнее логического размера и регистрируются с этим
 * коэффициентом: на экране с плотностью 2 метки остаются чёткими.
 */
export const PIN_PIXEL_RATIO = 2;

/** Имена изображений в стиле карты. */
export const PIN_IMAGE_IDS = {
  regular: "playgrounds-pin",
  selected: "playgrounds-pin-selected",
} as const;

type PinSize = (typeof PIN_SIZE)[keyof typeof PIN_SIZE];

/** Размер метки-черновика — как у выбранной: новую площадку видно сразу. */
export const DRAFT_PIN_SIZE = { width: 44, height: 55 } as const;

/**
 * Контур капли: круг, сужающийся к острию в середине нижней грани. Задан в логических
 * пикселях, поэтому острие попадает точно в точку площадки, когда карта ставит
 * изображение якорем «низ».
 */
const teardropPath = (size: PinSize): string => {
  const { width, height } = size;
  const center = width / 2;
  const radius = center - 1;
  // Точки управления боков: капля сужается плавно и заканчивается острием.
  const shoulder = radius * 0.62;
  const waist = radius * 0.36;
  const waistY = height - 15;

  return (
    `M ${center - radius} ${center} ` +
    `A ${radius} ${radius} 0 1 1 ${center + radius} ${center} ` +
    `C ${center + radius} ${center + shoulder}, ${center + waist} ${waistY}, ${center} ${height} ` +
    `C ${center - waist} ${waistY}, ${center - radius} ${center + shoulder}, ${center - radius} ${center} Z`
  );
};

/** Капля с белой обводкой; что внутри — круг или плюс — добавляет вызывающий. */
const pinShell = (size: PinSize, fill: string, scale: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width * scale}" ` +
  `height="${size.height * scale}" viewBox="0 0 ${size.width} ${size.height}">` +
  `<path d="${teardropPath(size)}" ` +
  `fill="${fill}" stroke="${PIN_COLORS.outline}" stroke-width="2" stroke-linejoin="round"/>`;

/** Метка площадки: капля с белым кружком внутри. */
export const pinSvg = (color: string, size: PinSize): string => {
  const center = size.width / 2;
  const radius = center - 1;
  return (
    pinShell(size, color, PIN_PIXEL_RATIO) +
    `<circle cx="${center}" cy="${center}" r="${radius * 0.38}" fill="${PIN_COLORS.outline}"/>` +
    `</svg>`
  );
};

/**
 * Метка-черновик новой площадки: капля с плюсом. Цвет берёт от элемента страницы,
 * в который вставлена (currentColor), — от переменной акцента.
 */
export const draftPinSvg = (): string => {
  const center = DRAFT_PIN_SIZE.width / 2;
  const arm = 7;
  return (
    pinShell(DRAFT_PIN_SIZE, "currentColor", 1) +
    `<path d="M ${center} ${center - arm} V ${center + arm} M ${center - arm} ${center} H ${center + arm}" ` +
    `stroke="${PIN_COLORS.outline}" stroke-width="3" stroke-linecap="round"/>` +
    `</svg>`
  );
};

/** Картинка как data URL: метке не нужна ни сеть, ни файл в `public/`. */
export const pinDataUrl = (svg: string): string =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
