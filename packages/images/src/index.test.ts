import { SITE_LIMITS } from "@playgrounds/shared";
import sharp, { type Color } from "sharp";
import { beforeAll, describe, expect, it } from "vitest";

import { PHOTO_MAX_EDGE, PhotoError, detectPhotoFormat, processPhoto } from "./index";

/** Однотонный снимок заданного размера — быстрее настоящей фотографии, а для кодирования то же. */
const solidImage = (
  width: number,
  height: number,
  background: Color,
  channels: 3 | 4 = 3,
) => sharp({ create: { width, height, channels, background } });

const jpeg = async (width = 8, height = 8) =>
  solidImage(width, height, "#333333").jpeg().toBuffer();

describe("detectPhotoFormat", () => {
  it("recognises JPEG, PNG and WebP by the file contents, not by the declared type", async () => {
    expect(detectPhotoFormat(await jpeg())).toBe("jpeg");
    expect(detectPhotoFormat(await solidImage(8, 8, "#480").png().toBuffer())).toBe("png");
    expect(detectPhotoFormat(await solidImage(8, 8, "#480").webp().toBuffer())).toBe("webp");
  });

  it("returns null for other formats and for files that are not images", async () => {
    const gif = await solidImage(8, 8, "#480").gif().toBuffer();
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8"/></svg>',
    );

    for (const input of [gif, svg, Buffer.from("hello"), Buffer.alloc(0)]) {
      expect(detectPhotoFormat(input)).toBeNull();
    }
  });
});

describe("processPhoto", () => {
  /** Снимок «с телефона»: 4000×3000, EXIF с моделью камеры и геоточкой, поворот 6 (снят вертикально). */
  let cameraShot: Buffer;
  let sameShotWithoutGeotag: Buffer;

  beforeAll(async () => {
    const base = solidImage(4000, 3000, "#c83c1e");
    cameraShot = await base
      .clone()
      .jpeg()
      .withMetadata({
        orientation: 6,
        exif: {
          IFD0: { Make: "TestCam", Model: "TestPhone 12" },
          IFD3: {
            GPSLatitudeRef: "N",
            GPSLatitude: "53/1 54/1 183/10",
            GPSLongitudeRef: "E",
            GPSLongitude: "27/1 34/1 121/10",
          },
        },
      })
      .toBuffer();
    sameShotWithoutGeotag = await base.clone().jpeg().withMetadata({
      orientation: 6,
      exif: { IFD0: { Make: "TestCam", Model: "TestPhone 12" } },
    }).toBuffer();
  });

  it("turns a camera shot into an upright WebP with a long edge of at most 1280 px", async () => {
    const photo = await processPhoto(cameraShot);

    expect(photo.mime).toBe("image/webp");
    // Поворот 6: файл лежит на боку (4000×3000), после обработки стоит вертикально.
    expect([photo.width, photo.height]).toEqual([960, PHOTO_MAX_EDGE]);
    const meta = await sharp(photo.data).metadata();
    expect(meta.format).toBe("webp");
    expect([meta.width, meta.height]).toEqual([960, PHOTO_MAX_EDGE]);
    expect(photo.data.length).toBeLessThan(SITE_LIMITS.photoBytes);
  });

  it("strips EXIF — the camera model and the geotag — along with orientation and colour profile", async () => {
    // Условие теста: во входном файле есть EXIF с моделью камеры и геоточкой.
    const before = await sharp(cameraShot).metadata();
    const withoutGeotag = await sharp(sameShotWithoutGeotag).metadata();
    expect(before.orientation).toBe(6);
    expect(before.exif?.includes("TestPhone 12")).toBe(true);
    expect(before.exif?.length ?? 0).toBeGreaterThan(withoutGeotag.exif?.length ?? 0);

    const photo = await processPhoto(cameraShot);

    const after = await sharp(photo.data).metadata();
    expect(after.exif).toBeUndefined();
    expect(after.orientation).toBeUndefined();
    expect(after.xmp).toBeUndefined();
    expect(after.icc).toBeUndefined();
    // Напрямую по байтам: в файле нет ни одного блока метаданных WebP.
    expect(photo.data.includes("TestPhone 12")).toBe(false);
    expect(photo.data.includes(Buffer.from("EXIF"))).toBe(false);
    expect(photo.data.includes(Buffer.from("XMP "))).toBe(false);
    expect(photo.data.includes(Buffer.from("ICCP"))).toBe(false);
  });

  it("keeps a small image small and keeps its transparency", async () => {
    const png = await solidImage(800, 600, { r: 0, g: 0, b: 0, alpha: 0.5 }, 4).png().toBuffer();

    const photo = await processPhoto(png);

    expect([photo.width, photo.height]).toEqual([800, 600]);
    expect((await sharp(photo.data).metadata()).hasAlpha).toBe(true);
  });

  it("accepts WebP and shrinks it to the long edge", async () => {
    const photo = await processPhoto(await solidImage(2560, 100, "#448800").webp().toBuffer());

    expect([photo.width, photo.height]).toEqual([1280, 50]);
  });

  it("rejects other formats and files that are not images with the type error", async () => {
    const gif = await solidImage(8, 8, "#480").gif().toBuffer();
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><script>alert(1)</script></svg>',
    );

    for (const input of [gif, svg, Buffer.from("hello"), Buffer.alloc(0)]) {
      await expect(processPhoto(input), input.toString("latin1", 0, 16)).rejects.toMatchObject({
        name: "PhotoError",
        code: "photo_type",
      });
    }
  });

  it("rejects a file over 8 MB before looking at its contents", async () => {
    const tooLarge = Buffer.alloc(SITE_LIMITS.photoBytes + 1);

    await expect(processPhoto(tooLarge)).rejects.toMatchObject({
      name: "PhotoError",
      code: "photo_too_large",
    });
    // Файл ровно лимита не отбрасывается за размер — дальше его проверяет содержимое.
    await expect(processPhoto(Buffer.alloc(SITE_LIMITS.photoBytes))).rejects.toMatchObject({
      code: "photo_type",
    });
  });

  it("rejects damaged files even when their first bytes look right", async () => {
    const whole = await jpeg(64, 64);
    const cutInHalf = whole.subarray(0, whole.length >> 1);
    const fakeJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("this is not a JPEG")]);

    for (const input of [cutInHalf, fakeJpeg]) {
      await expect(processPhoto(input)).rejects.toMatchObject({
        name: "PhotoError",
        code: "photo_broken",
      });
    }
  });

  it("reports errors with a code and a readable message", async () => {
    const error = await processPhoto(Buffer.from("hello")).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(PhotoError);
    expect((error as PhotoError).code).toBe("photo_type");
    expect((error as PhotoError).message).toMatch(/JPEG, PNG or WebP/);
  });
});
