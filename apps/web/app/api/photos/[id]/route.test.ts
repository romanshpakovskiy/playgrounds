import type { StoredPhoto } from "@playgrounds/db";
import { describe, expect, it, vi } from "vitest";

import { handlePhotoGet, type PhotoFinder } from "./route";

const photoId = "123e4567-e89b-42d3-a456-426614174000";

const photo: StoredPhoto = {
  id: photoId,
  data: Buffer.from("RIFF-webp-bytes-of-a-photo"),
  width: 1280,
  height: 960,
  sizeBytes: 28,
};

describe("GET /api/photos/[id]", () => {
  it("returns the image as WebP that may be cached for a long time", async () => {
    const finder = vi.fn<PhotoFinder>();
    finder.mockResolvedValue(photo);

    const response = await handlePhotoGet(photoId, finder);

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/webp");
    expect(response.headers.get("Cache-Control")).toBe(
      "public, max-age=31536000, immutable",
    );
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array(photo.data));
    expect(finder).toHaveBeenCalledWith(photoId);
  });

  it("returns 404 without a body of the image kind when there is no such photo", async () => {
    const finder = vi.fn<PhotoFinder>();
    finder.mockResolvedValue(null);

    const response = await handlePhotoGet(photoId, finder);

    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "photo_not_found" });
  });

  it("returns 400 without asking the database for an id that is not a uuid", async () => {
    const finder = vi.fn<PhotoFinder>();

    for (const id of ["node/1", "1; DROP TABLE photos", "", `${photoId}x`]) {
      const response = await handlePhotoGet(id, finder);
      expect(response.status, id).toBe(400);
    }
    expect(finder).not.toHaveBeenCalled();
  });

  it("answers 503 with a bare error when the database is unavailable", async () => {
    const finder = vi.fn<PhotoFinder>();
    finder.mockRejectedValue(
      new Error("connect ECONNREFUSED postgres://pullup:secret@db:5432/playgrounds"),
    );

    const response = await handlePhotoGet(photoId, finder);
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(JSON.parse(body)).toEqual({ error: "database_unavailable" });
    expect(body).not.toContain("secret");
    expect(body).not.toContain("ECONNREFUSED");
  });
});
