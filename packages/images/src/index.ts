import { SITE_LIMITS, detectPhotoFormat } from "@playgrounds/shared";
import sharp from "sharp";

/** Длинная сторона сохранённого снимка (ADR 0006): окну хватает 480 px, на Retina — 1280. */
export const PHOTO_MAX_EDGE = 1280;

/** Качество WebP: снимки получаются в 150–250 КБ без заметных артефактов. */
const PHOTO_QUALITY = 82;

/** Формат снимка: JPEG, PNG или WebP. Определение по байтам — в общем пакете, им пользуется и форма. */
export type { PhotoFormat } from "@playgrounds/shared";

/** Почему снимок не принят. Код превращается в текст формы, текст — не в код. */
export type PhotoErrorCode = "photo_too_large" | "photo_type" | "photo_broken";

export class PhotoError extends Error {
  readonly code: PhotoErrorCode;

  constructor(code: PhotoErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "PhotoError";
    this.code = code;
  }
}

/** Снимок, готовый к сохранению: всегда WebP с размерами, которые хранятся в базе. */
export type ProcessedPhoto = Readonly<{
  data: Buffer;
  width: number;
  height: number;
  mime: "image/webp";
}>;

// Формат по первым байтам файла определяет общий пакет: та же проверка отсекает чужой
// файл ещё в форме, до отправки.
export { detectPhotoFormat } from "@playgrounds/shared";

/**
 * Готовит присланное фото к сохранению: поворачивает по EXIF, чтобы снимок остался
 * правильной стороной после удаления метаданных, уменьшает до 1280 px по длинной
 * стороне (маленькие не увеличивает) и перекодирует в WebP. EXIF — модель камеры,
 * геометка, время съёмки — в новый файл не переносятся.
 */
export const processPhoto = async (input: Uint8Array): Promise<ProcessedPhoto> => {
  if (input.byteLength > SITE_LIMITS.photoBytes) {
    throw new PhotoError(
      "photo_too_large",
      `The photo is larger than ${SITE_LIMITS.photoBytes} bytes.`,
    );
  }
  if (detectPhotoFormat(input) === null) {
    throw new PhotoError("photo_type", "The photo is not a JPEG, PNG or WebP image.");
  }

  try {
    const { data, info } = await sharp(
      Buffer.from(input.buffer, input.byteOffset, input.byteLength),
      // Обрезанный файл декодировался бы с серым низом — такой снимок не принимаем.
      { failOn: "truncated" },
    )
      .rotate()
      .resize({
        width: PHOTO_MAX_EDGE,
        height: PHOTO_MAX_EDGE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: PHOTO_QUALITY })
      .toBuffer({ resolveWithObject: true });

    return { data, width: info.width, height: info.height, mime: "image/webp" };
  } catch (error) {
    throw new PhotoError("photo_broken", "The photo is damaged or is not a valid image.", {
      cause: error,
    });
  }
};
