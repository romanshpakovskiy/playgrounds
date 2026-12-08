/** Формат снимка, который принимает форма: JPEG, PNG или WebP (ADR 0006). */
export type PhotoFormat = "jpeg" | "png" | "webp";

const startsWith = (input: Uint8Array, signature: readonly number[]): boolean =>
  signature.every((byte, index) => input[index] === byte);

const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** `RIFF....WEBP`: четыре байта размера между signatures. */
const RIFF_SIGNATURE = [0x52, 0x49, 0x46, 0x46];
const WEBP_SIGNATURE = [0x57, 0x45, 0x42, 0x50];

/**
 * Формат по первым байтам файла. Заявленному типу и расширению доверять нельзя, а без этой
 * проверки декодер принял бы SVG, GIF и другие форматы, которые проект не показывает.
 * Достаточно первых 12 байт: клиент проверяет выбранный файл до отправки, сервер — до декодирования.
 */
export const detectPhotoFormat = (input: Uint8Array): PhotoFormat | null => {
  if (startsWith(input, JPEG_SIGNATURE)) {
    return "jpeg";
  }
  if (startsWith(input, PNG_SIGNATURE)) {
    return "png";
  }
  if (startsWith(input, RIFF_SIGNATURE) && startsWith(input.subarray(8), WEBP_SIGNATURE)) {
    return "webp";
  }
  return null;
};
