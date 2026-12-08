import { PhotoError } from "@playgrounds/images";
import { CITIES, PROPOSAL_RULES, SITE_LIMITS, type SiteInput } from "@playgrounds/shared";
import { describe, expect, it, vi, type Mock } from "vitest";

import type {
  ProposalRateLimiter,
  ProposalRateLimitResult,
} from "../../../lib/proposals/rateLimit";
import {
  handleProposalPost,
  type PhotoProcessor,
  type ProposalIdGenerator,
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

/** Человек заполняет форму дольше трёх секунд и не трогает скрытое поле. */
const humanFields = {
  [PROPOSAL_RULES.elapsedField]: String(PROPOSAL_RULES.minFillMs + 1000),
  [PROPOSAL_RULES.honeypotField]: "",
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
  limiter: Mock<ProposalRateLimiter>;
  newId: Mock<ProposalIdGenerator>;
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
  const limiter = vi.fn<ProposalRateLimiter>();
  limiter.mockResolvedValue({ status: "allowed" });
  const newId = vi.fn<ProposalIdGenerator>();
  newId.mockReturnValue("00000000-0000-4000-8000-000000000001");
  return { processor, saver, limiter, newId };
};

describe("POST /api/proposals", () => {
  it("returns 201 and the id of the saved proposal", async () => {
    const { processor, saver, limiter, newId } = deps();

    const response = await handleProposalPost(
      buildRequest({
        data: JSON.stringify(validData),
        photo: new File([photoBytes], "site.jpg"),
        ...humanFields,
      }),
      { processor, saver, limiter, newId },
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: "123e4567-e89b-42d3-a456-426614174000" });
    // Лимитер спрашивается до обработки фото, фото обработано до сохранения.
    expect(limiter).toHaveBeenCalledExactlyOnceWith(expect.any(Request));
    expect(processor).toHaveBeenCalledOnce();
    expect(saver).toHaveBeenCalledExactlyOnceWith(validData, {
      data: Buffer.from([0x52, 0x49, 0x46, 0x46]),
      width: 640,
      height: 480,
    });
  });

  it("accepts a proposal without a photo", async () => {
    const { processor, saver, limiter, newId } = deps();

    const response = await handleProposalPost(
      buildRequest({ data: JSON.stringify(validData), ...humanFields }),
      { processor, saver, limiter, newId },
    );

    expect(response.status).toBe(201);
    expect(processor).not.toHaveBeenCalled();
    expect(saver).toHaveBeenCalledExactlyOnceWith(validData, null);
  });

  it("answers 400 with field errors for invalid data and saves nothing", async () => {
    const { processor, saver, limiter, newId } = deps();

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
      const response = await handleProposalPost(
        buildRequest({ data: JSON.stringify(data), ...humanFields }),
        { processor, saver, limiter, newId },
      );
      expect(response.status, name).toBe(400);
      expect(await response.json(), name).toEqual({
        error: "invalid_proposal",
        errors: expected.map((error) => ({ ...error, message: expect.any(String) })),
      });
    }

    for (const data of ["", "{not json", '"a string"']) {
      const response = await handleProposalPost(buildRequest({ data }), { processor, saver, limiter, newId });
      expect(response.status, JSON.stringify(data)).toBe(400);
      expect(await response.json(), JSON.stringify(data)).toEqual({
        error: "invalid_proposal",
        errors: [{ field: "form", reason: "invalid", message: expect.any(String) }],
      });
    }

    const withoutData = await handleProposalPost(
      buildRequest({ photo: new File([photoBytes], "site.jpg") }),
      { processor, saver, limiter, newId },
    );
    expect(withoutData.status).toBe(400);

    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
    expect(limiter).not.toHaveBeenCalled();
  });

  describe("antibot: a honeypot or a too fast submission is answered like a success", () => {
    const suspicious = [
      ["a filled honeypot", { [PROPOSAL_RULES.honeypotField]: "http://spam.example" }],
      ["a missing elapsed time", {}],
      ["a too fast submission", { [PROPOSAL_RULES.elapsedField]: "100" }],
      ["a missing elapsed time with an empty honeypot", { [PROPOSAL_RULES.honeypotField]: "" }],
      ["a non-numeric elapsed time", { [PROPOSAL_RULES.elapsedField]: "right now" }],
    ] as const;

    for (const [name, fields] of suspicious) {
      it(`pretends to accept ${name} and does nothing`, async () => {
        const { processor, saver, limiter, newId } = deps();

        const response = await handleProposalPost(
          buildRequest({ data: JSON.stringify(validData), ...fields }),
          { processor, saver, limiter, newId },
        );

        // Ответ неотличим от успеха: бот не узнаёт, что его поймали (ADR 0008).
        expect(response.status, name).toBe(201);
        expect(await response.json(), name).toEqual({ id: "00000000-0000-4000-8000-000000000001" });
        expect(newId, name).toHaveBeenCalledOnce();
        // Ни фото, ни лимитера, ни записи — дорогая работа не делается вовсе.
        expect(processor, name).not.toHaveBeenCalled();
        expect(limiter, name).not.toHaveBeenCalled();
        expect(saver, name).not.toHaveBeenCalled();
      });
    }

    it("lets through a submission that took exactly the minimum time", async () => {
      const { processor, saver, limiter, newId } = deps();

      const response = await handleProposalPost(
        buildRequest({
          data: JSON.stringify(validData),
          [PROPOSAL_RULES.elapsedField]: String(PROPOSAL_RULES.minFillMs),
          [PROPOSAL_RULES.honeypotField]: "",
        }),
        { processor, saver, limiter, newId },
      );

      expect(response.status).toBe(201);
      expect(saver).toHaveBeenCalledOnce();
    });
  });

  it("refuses a point outside the pilot city with a field error", async () => {
    const { processor, saver, limiter, newId } = deps();
    const outside: SiteInput = { ...validData, location: { lon: 10, lat: 10 } };

    const response = await handleProposalPost(
      buildRequest({ data: JSON.stringify(outside), ...humanFields }),
      { processor, saver, limiter, newId },
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_proposal",
      errors: [{ field: "location", reason: "outside_city", message: expect.any(String) }],
    });
    // Границы проверяются до лимитера: чужой город место в окне не тратит.
    expect(limiter).not.toHaveBeenCalled();
    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
  });

  it("accepts a point on the border of the city bbox", async () => {
    const { processor, saver, limiter, newId } = deps();
    const bbox = CITIES.minsk.bbox;
    const onBorder: SiteInput = {
      ...validData,
      location: { lon: bbox.west, lat: bbox.south },
    };

    const response = await handleProposalPost(
      buildRequest({ data: JSON.stringify(onBorder), ...humanFields }),
      { processor, saver, limiter, newId },
    );

    expect(response.status).toBe(201);
    expect(saver).toHaveBeenCalledExactlyOnceWith(onBorder, null);
  });

  it("answers 429 with Retry-After when the hourly limit is exhausted", async () => {
    const { processor, saver, limiter, newId } = deps();
    limiter.mockResolvedValue({ status: "limited", retryAfterSeconds: 1800 } satisfies Extract<
      ProposalRateLimitResult,
      { status: "limited" }
    >);

    const response = await handleProposalPost(
      buildRequest({ data: JSON.stringify(validData), ...humanFields }),
      { processor, saver, limiter, newId },
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("1800");
    expect(await response.json()).toEqual({ error: "proposal_limit_exceeded" });
    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
  });

  it("answers 503 when the limiter is unavailable: the form fails closed", async () => {
    const { processor, saver, limiter, newId } = deps();
    limiter.mockResolvedValue({ status: "unavailable" } satisfies Extract<
      ProposalRateLimitResult,
      { status: "unavailable" }
    >);

    const response = await handleProposalPost(
      buildRequest({ data: JSON.stringify(validData), ...humanFields }),
      { processor, saver, limiter, newId },
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "proposal_rate_limit_unavailable" });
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
      const { processor, saver, limiter, newId } = deps();
      processor.mockRejectedValue(new PhotoError(code, message));

      const response = await handleProposalPost(
        buildRequest({
          data: JSON.stringify(validData),
          photo: new File([photoBytes], "site.jpg"),
          ...humanFields,
        }),
        { processor, saver, limiter, newId },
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
    const { processor, saver, limiter, newId } = deps();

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

    const response = await handleProposalPost(request, { processor, saver, limiter, newId });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_proposal",
      errors: [{ field: "photo", reason: "photo_too_large", message: expect.any(String) }],
    });
    expect(processor).not.toHaveBeenCalled();
    expect(saver).not.toHaveBeenCalled();
  });

  it("rejects a photo over 8 MB before processing it", async () => {
    const { processor, saver, limiter, newId } = deps();
    const big = new File([new Uint8Array(SITE_LIMITS.photoBytes + 1)], "site.jpg");

    const response = await handleProposalPost(
      buildRequest({ data: JSON.stringify(validData), photo: big, ...humanFields }),
      { processor, saver, limiter, newId },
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
    const { processor, saver, limiter, newId } = deps();

    const response = await handleProposalPost(
      buildRequest({ data: JSON.stringify(validData), photo: "site.jpg", ...humanFields }),
      { processor, saver, limiter, newId },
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
    const { processor, saver, limiter, newId } = deps();

    const response = await handleProposalPost(
      new Request("http://localhost:3000/api/proposals", {
        method: "POST",
        body: JSON.stringify(validData),
        headers: { "content-type": "application/json" },
      }),
      { processor, saver, limiter, newId },
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_proposal",
      errors: [{ field: "form", reason: "invalid", message: expect.any(String) }],
    });
    expect(saver).not.toHaveBeenCalled();
  });

  it("answers 503 with a bare error when the database is unavailable", async () => {
    const { processor, saver, limiter, newId } = deps();
    saver.mockRejectedValue(
      new Error("connect ECONNREFUSED postgres://pullup:secret@db:5432/playgrounds"),
    );

    const response = await handleProposalPost(
      buildRequest({ data: JSON.stringify(validData), ...humanFields }),
      { processor, saver, limiter, newId },
    );
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(body).toBe(JSON.stringify({ error: "database_unavailable" }));
    expect(body).not.toContain("secret");
  });

  it("answers 500 with a bare error when photo processing fails unexpectedly", async () => {
    const { processor, saver, limiter, newId } = deps();
    processor.mockRejectedValue(new Error("libvips panic at /usr/lib/libvips.so"));

    const response = await handleProposalPost(
      buildRequest({
        data: JSON.stringify(validData),
        photo: new File([photoBytes], "site.jpg"),
        ...humanFields,
      }),
      { processor, saver, limiter, newId },
    );
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).toBe(JSON.stringify({ error: "internal_error" }));
    expect(body).not.toContain("libvips");
    expect(saver).not.toHaveBeenCalled();
  });
});
