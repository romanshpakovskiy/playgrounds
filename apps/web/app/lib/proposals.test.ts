import { PROPOSAL_RULES, SITE_LIMITS } from "@playgrounds/shared";
import { describe, expect, it, vi } from "vitest";

import { findNearbyDuplicate, photoIssue, sendProposal, type ProposalAntibot } from "./proposals";

const location = { lon: 27.57, lat: 53.905 };
const input = {
  name: "Турники у школы",
  description: "Два турника и брусья.",
  address: null,
  location,
  equipment: ["pull_up_bar" as const],
};

/** Человек заполняет форму не спеша и не трогает скрытое поле. */
const human: ProposalAntibot = { elapsedMs: PROPOSAL_RULES.minFillMs + 1000 };
const spammer: ProposalAntibot = { elapsedMs: 200, website: "http://spam.example" };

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
  it("sends the form data, the photo and the antibot fields, and returns the created id", async () => {
    const id = "123e4567-e89b-42d3-a456-426614174000";
    const send = respond(201, { id });

    const result = await sendProposal(input, photo, human, send);

    expect(result).toEqual({ ok: true, id });
    const form = sentForm(send);
    expect(form.get("data")).toBe(JSON.stringify(input));
    expect(form.get(PROPOSAL_RULES.elapsedField)).toBe(String(human.elapsedMs));
    expect(form.get(PROPOSAL_RULES.honeypotField)).toBe("");
    const file = form.get("photo");
    expect(file).toBeInstanceOf(File);
    expect((file as File).name).toBe("site.jpg");
  });

  it("forwards the honeypot value as the hidden field when it is filled", async () => {
    const send = respond(201, { id: "123e4567-e89b-42d3-a456-426614174000" });

    await sendProposal(input, null, spammer, send);

    expect(sentForm(send).get(PROPOSAL_RULES.honeypotField)).toBe(spammer.website);
  });

  it("omits the photo field when there is no photo", async () => {
    const send = respond(201, { id: "123e4567-e89b-42d3-a456-426614174000" });

    await sendProposal(input, null, human, send);

    expect(sentForm(send).has("photo")).toBe(false);
  });

  it("does not send a point outside the pilot city and names the field", async () => {
    const send = respond(201, { id: "123e4567-e89b-42d3-a456-426614174000" });

    const result = await sendProposal(
      { ...input, location: { lon: 10, lat: 10 } },
      null,
      human,
      send,
    );

    expect(result).toEqual({
      ok: false,
      kind: "fields",
      errors: [
        { field: "location", reason: "outside_city", message: expect.any(String) },
      ],
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("does not send what the shared schema rejects and names the fields", async () => {
    const send = respond(201, { id: "123e4567-e89b-42d3-a456-426614174000" });

    // Типы не пропускают такое значение — проверяем защиту на выполнении.
    const broken = { ...input, name: "   ", equipment: ["trampoline"] } as unknown as typeof input;
    const result = await sendProposal(broken, null, human, send);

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

    const result = await sendProposal(input, photo, human, send);

    expect(result).toEqual({ ok: false, kind: "fields", errors });
  });

  it("tells the limit apart from other failures", async () => {
    const send = respond(429, { error: "proposal_limit_exceeded" });

    expect(await sendProposal(input, null, human, send)).toEqual({ ok: false, kind: "limit" });
  });

  it("reports an unavailable service for server errors, malformed answers and network failures", async () => {
    expect(
      await sendProposal(input, null, human, respond(503, { error: "database_unavailable" })),
    ).toEqual({ ok: false, kind: "unavailable" });
    expect(await sendProposal(input, null, human, respond(201, { id: "node/1" }))).toEqual({
      ok: false,
      kind: "unavailable",
    });
    expect(await sendProposal(input, null, human, respond(400, { error: "something else" }))).toEqual({
      ok: false,
      kind: "unavailable",
    });

    const failing = vi.fn<typeof fetch>();
    failing.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await sendProposal(input, null, human, failing)).toEqual({ ok: false, kind: "unavailable" });
  });
});

describe("findNearbyDuplicate", () => {
  const site = (distanceMeters: number) => ({
    id: "123e4567-e89b-42d3-a456-426614174000",
    externalId: "node/2001",
    city: "minsk",
    name: "Турники у школы",
    location,
    equipment: ["pull_up_bar"],
    description: null,
    address: null,
    photoId: null,
    source: "osm",
    distanceMeters,
  });

  it("asks the public nearby endpoint within the duplicate radius and returns the closest site", async () => {
    const send = respond(200, { sites: [site(31.6)] });

    const duplicate = await findNearbyDuplicate(location, send);

    expect(duplicate).toEqual({ name: "Турники у школы", distanceMeters: 31.6 });
    const [url, init] = send.mock.calls[0] ?? [];
    expect(init?.method).toBe("GET");
    const asked = new URL(String(url), "http://localhost:3000");
    expect(asked.pathname).toBe("/api/sites");
    expect(asked.searchParams.get("lon")).toBe(String(location.lon));
    expect(asked.searchParams.get("lat")).toBe(String(location.lat));
    expect(asked.searchParams.get("radius")).toBe(String(PROPOSAL_RULES.duplicateRadiusMeters));
    expect(asked.searchParams.get("limit")).toBe("1");
  });

  it("returns null when there is nothing nearby", async () => {
    expect(await findNearbyDuplicate(location, respond(200, { sites: [] }))).toBe(null);
  });

  it("never blocks the submission: any failure or malformed answer becomes null", async () => {
    expect(await findNearbyDuplicate(location, respond(503, { error: "database_unavailable" }))).toBe(
      null,
    );
    expect(await findNearbyDuplicate(location, respond(200, { sites: [{ id: 1 }] }))).toBe(null);

    const failing = vi.fn<typeof fetch>();
    failing.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await findNearbyDuplicate(location, failing)).toBe(null);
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
