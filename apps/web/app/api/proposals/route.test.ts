import { PhotoError } from "@playgrounds/images";
import { SITE_LIMITS, type SiteInput } from "@playgrounds/shared";
import { describe, expect, it, vi, type Mock } from "vitest";

import {
  handleProposalPost,
  type PhotoProcessor,
  type ProposalGuard,
  type ProposalSaver,
} from "./route";

const location = { lon: 27.57, lat: 53.905 };
const photoBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

const validData: SiteInput = {
  name: "Турники у школы",
  description: "Два турника и брусья.",
  address: "ул. Школьная, 21",
  location,
  equipment: ["pull_up_bar", "parallel_bars"],
};

const buildRequest = (fields: Record<string, string | File>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    form.append(name, value);
  }
  return new Request("http://localhost:3000/api/proposals", { method: "POST", body: form });
};

type Doubles = {
  processor: Mock<PhotoProcessor>;
  saver: Mock<ProposalSaver>;
  guard: Mock<ProposalGuard>;
};

const deps = (): Doubles => {
  const processor = vi.fn<PhotoProcessor>();
  processor.mockResolvedValue({
    data: Buffer.from([0x52, 0x49, 0x46, 0x46]),
    width: 640,
    height: 480,
    mime: "image/webp",
  });
  const saver = vi.fn<ProposalSaver>();
  saver.mockResolvedValue({ id: "123e4567-e89b-42d3-a456-426614174000" });
  const guard = vi.fn<ProposalGuard>();
  guard.mockResolvedValue(true);
  return { processor, saver, guard };
};

describe("POST /api/proposals", () => {
  it("returns 201 and the id of the saved proposal", async () => {
    const { processor, saver, guard } = deps();

    const response = await handleProposalPost(
      buildRequest({ data: JSON.stringify(validData), photo: new File([photoBytes], "site.jpg") }),
      { processor, saver, guard },
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: "123e4567-e89b-42d3-a456-426614174000" });
    // Фото обработано до сохранения, заявка и фото сохранены вместе.
    expect(processor).toHaveBeenCalledOnce();
    expect(saver).toHaveBeenCalledExactlyOnceWith(validData, {
      data: Buffer.from([0x52, 0x49, 0x46, 0x46]),
      width: 640,
      height: 480,
    });
  });

  it("accepts a proposal without a photo", async () => {
    const { processor, saver, guard } = deps();

    const response = await handleProposalPost(buildRequest({ data: JSON.stringify(validData) }), {
      processor,
      saver,
      guard,
    });

    expect(response.status).toBe(201);
    expect(processor).not.toHaveBeenCalled();
    expect(saver).toHaveBeenCalledExactlyOnceWith(validData, null);
  });

  it("answers 400 with field errors for invalid data and saves nothing", async () => {
    const { processor, saver, guard } = deps();

    const cases: [string, unknown, { field: string; reason: string }[]][] = [
      ["an empty name", { ...validData, name: "   " }, [{ field: "name", reason: "required" }]],
      [
        "unknown equipment",
        { ...validData, equipment: ["trampoline"] },
        [{ field: "equipment", reason: "unknown_value" }],
      ],
      [
        "an impossible point",
        { ...validData, location: { lon: 27.57, lat: 95 } },
        [{ field: "location", reason: "invalid_value" }],
      ],
      ["a missing name", { location }, [{ field: "name", reason: "invalid" }]],
    ];
    for (const [name, data, expected] of cases) {
      const response = await handleProposalPost(buildRequest({ data: JSON.stringify(data) }), {
        processor,
        saver,
        guard,
      });
      expect(response.status, name).toBe(400);
      expect(await response.json(), name).toEqual({
        error: "invalid_proposal",
        errors: expected.map((error) => ({ ...error, message: expect.any(String) })),
      });
    }

    for (const data of ["", "{not json", '"a string"']) {
      const response = await handleProposalPost(buildRequest({ data }), { processor, saver, guard });
      expect(response.status, JSON.stringify(data)).toBe(400);
      expect(await response.json(), JSON.stringify(data)).toEqual({
        error: "invalid_proposal",
        errors: [{ field: "form", reason: "invalid", message: expect.any(String) }],
      });
    }

    const withoutData = await handleProposalPost(buildRequest({ photo: new File([photoBytes], "site.jpg") }), {
      processor,
      saver,
      guard,
    });
    expect(withoutData.status).toBe(400);

    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
  });

  it("answers 400 with a field error when the photo is not accepted", async () => {
    const cases = [
      ["photo_type", "The photo is not a JPEG, PNG or WebP image."],
      ["photo_too_large", "The photo is over 8 MB."],
      ["photo_broken", "The photo is damaged."],
    ] as const;
    for (const [code, message] of cases) {
      const { processor, saver, guard } = deps();
      processor.mockRejectedValue(new PhotoError(code, message));

      const response = await handleProposalPost(
        buildRequest({ data: JSON.stringify(validData), photo: new File([photoBytes], "site.jpg") }),
        { processor, saver, guard },
      );

      expect(response.status, code).toBe(400);
      expect(await response.json(), code).toEqual({
        error: "invalid_proposal",
        errors: [{ field: "photo", reason: code, message }],
      });
      expect(saver, code).not.toHaveBeenCalled();
    }
  });

  it("does not read a request that cannot hold anything but an oversized photo", async () => {
    const { processor, saver, guard } = deps();

    const request = new Request("http://localhost:3000/api/proposals", {
      method: "POST",
      // Поток, который никогда не отдаёт данные: если бы маршрут начал читать тело, тест завис бы.
      body: new ReadableStream<Uint8Array>({
        start() {},
      }),
      duplex: "half",
      headers: {
        "content-type": "multipart/form-data; boundary=----x",
        "content-length": String(SITE_LIMITS.photoBytes + 65 * 1024),
      },
    } as RequestInit);

    const response = await handleProposalPost(request, { processor, saver, guard });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_proposal",
      errors: [{ field: "photo", reason: "photo_too_large", message: expect.any(String) }],
    });
    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
  });

  it("rejects a photo over 8 MB before processing it", async () => {
    const { processor, saver, guard } = deps();
    const big = new File([new Uint8Array(SITE_LIMITS.photoBytes + 1)], "site.jpg");

    const response = await handleProposalPost(
      buildRequest({ data: JSON.stringify(validData), photo: big }),
      { processor, saver, guard },
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_proposal",
      errors: [{ field: "photo", reason: "photo_too_large", message: expect.any(String) }],
    });
    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
  });

  it("rejects a photo field that carries a file name instead of a file", async () => {
    const { processor, saver, guard } = deps();

    const response = await handleProposalPost(
      buildRequest({ data: JSON.stringify(validData), photo: "site.jpg" }),
      { processor, saver, guard },
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_proposal",
      errors: [{ field: "photo", reason: "photo_type", message: expect.any(String) }],
    });
    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
  });

  it("answers 400 when the body is not a multipart form", async () => {
    const { processor, saver, guard } = deps();

    const response = await handleProposalPost(
      new Request("http://localhost:3000/api/proposals", {
        method: "POST",
        body: JSON.stringify(validData),
        headers: { "content-type": "application/json" },
      }),
      { processor, saver, guard },
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_proposal",
      errors: [{ field: "form", reason: "invalid", message: expect.any(String) }],
    });
    expect(saver).not.toHaveBeenCalled();
  });

  it("answers 429 when the guard refuses and saves nothing", async () => {
    const { processor, saver, guard } = deps();
    guard.mockResolvedValue(false);

    const response = await handleProposalPost(
      buildRequest({ data: JSON.stringify(validData), photo: new File([photoBytes], "site.jpg") }),
      { processor, saver, guard },
    );

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "proposal_limit_exceeded" });
    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
  });

  it("answers 503 with a bare error when the database is unavailable", async () => {
    const { processor, saver, guard } = deps();
    saver.mockRejectedValue(
      new Error("connect ECONNREFUSED postgres://pullup:secret@db:5432/playgrounds"),
    );

    const response = await handleProposalPost(buildRequest({ data: JSON.stringify(validData) }), {
      processor,
      saver,
      guard,
    });
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(body).toBe(JSON.stringify({ error: "database_unavailable" }));
    expect(body).not.toContain("secret");
  });

  it("answers 500 with a bare error when photo processing fails unexpectedly", async () => {
    const { processor, saver, guard } = deps();
    processor.mockRejectedValue(new Error("libvips panic at /usr/lib/libvips.so"));

    const response = await handleProposalPost(
      buildRequest({ data: JSON.stringify(validData), photo: new File([photoBytes], "site.jpg") }),
      { processor, saver, guard },
    );
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe(JSON.stringify({ error: "internal_error" }));
    expect(body).not.toContain("libvips");
    expect(saver).not.toHaveBeenCalled();
  });
});
