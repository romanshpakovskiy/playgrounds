import { SITE_LIMITS } from "@playgrounds/shared";
import { describe, expect, it, vi } from "vitest";

import { photoIssue, sendProposal } from "./proposals";

const location = { lon: 27.57, lat: 53.905 };
const input = {
  name: "Турники у школы",
  description: "Два турника и брусья.",
  address: null,
  location,
  equipment: ["pull_up_bar" as const],
};

const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], "site.jpg", { type: "image/jpeg" });

const respond = (status: number, body: unknown) =>
  (() => {
    const send = vi.fn<typeof fetch>();
    send.mockResolvedValue(
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
    );
    return send;
  })();

const sentForm = (send: ReturnType<typeof vi.fn<typeof fetch>>) => {
  const [, init] = send.mock.calls[0] ?? [];
  expect(init?.method).toBe("POST");
  return init?.body as FormData;
};

describe("sendProposal", () => {
  it("sends the form data as JSON and the photo as a file, and returns the created id", async () => {
    const id = "123e4567-e89b-42d3-a456-426614174000";
    const send = respond(201, { id });

    const result = await sendProposal(input, photo, send);

    expect(result).toEqual({ ok: true, id });
    const form = sentForm(send);
    expect(form.get("data")).toBe(JSON.stringify(input));
    const file = form.get("photo");
    expect(file).toBeInstanceOf(File);
    expect((file as File).name).toBe("site.jpg");
  });

  it("omits the photo field when there is no photo", async () => {
    const send = respond(201, { id: "123e4567-e89b-42d3-a456-426614174000" });

    await sendProposal(input, null, send);

    expect(sentForm(send).has("photo")).toBe(false);
  });

  it("does not send what the shared schema rejects and names the fields", async () => {
    const send = respond(201, { id: "123e4567-e89b-42d3-a456-426614174000" });

    // Типы не пропускают такое значение — проверяем защиту на выполнении.
    const broken = { ...input, name: "   ", equipment: ["trampoline"] } as unknown as typeof input;
    const result = await sendProposal(broken, null, send);

    expect(result).toEqual({
      ok: false,
      kind: "fields",
      errors: [
        { field: "name", reason: "required", message: expect.any(String) },
        { field: "equipment", reason: "unknown_value", message: expect.any(String) },
      ],
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("returns the field errors of a 400 answer", async () => {
    const errors = [
      { field: "photo", reason: "photo_type", message: "The photo is not a JPEG, PNG or WebP image." },
    ];
    const send = respond(400, { error: "invalid_proposal", errors });

    const result = await sendProposal(input, photo, send);

    expect(result).toEqual({ ok: false, kind: "fields", errors });
  });

  it("tells the limit apart from other failures", async () => {
    const send = respond(429, { error: "proposal_limit_exceeded" });

    expect(await sendProposal(input, null, send)).toEqual({ ok: false, kind: "limit" });
  });

  it("reports an unavailable service for server errors, malformed answers and network failures", async () => {
    expect(await sendProposal(input, null, respond(503, { error: "database_unavailable" }))).toEqual({
      ok: false,
      kind: "unavailable",
    });
    expect(await sendProposal(input, null, respond(201, { id: "node/1" }))).toEqual({
      ok: false,
      kind: "unavailable",
    });
    expect(await sendProposal(input, null, respond(400, { error: "something else" }))).toEqual({
      ok: false,
      kind: "unavailable",
    });

    const failing = vi.fn<typeof fetch>();
    failing.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await sendProposal(input, null, failing)).toEqual({ ok: false, kind: "unavailable" });
  });
});

describe("photoIssue", () => {
  it("passes a JPEG, PNG or WebP file within the size limit", async () => {
    const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "site.jpg", {
      type: "image/jpeg",
    });
    const png = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      "site.png",
    );
    expect(await photoIssue(jpeg)).toBeNull();
    expect(await photoIssue(png)).toBeNull();
  });

  it("refuses a file over the limit without reading its contents", async () => {
    const big = new File([new Uint8Array(SITE_LIMITS.photoBytes + 1)], "site.jpg");
    const slice = vi.spyOn(big, "slice");

    expect(await photoIssue(big)).toBe("photo_too_large");
    expect(slice).not.toHaveBeenCalled();
  });

  it("refuses a file whose contents are not a supported image, whatever its name and type", async () => {
    const disguised = new File([new TextEncoder().encode("<svg onload='alert(1)'/>")], "site.jpg", {
      type: "image/jpeg",
    });
    expect(await photoIssue(disguised)).toBe("photo_type");
    expect(await photoIssue(new File([], "empty.png", { type: "image/png" }))).toBe("photo_type");
  });
});
