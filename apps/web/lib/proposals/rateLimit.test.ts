import { consumeProposalRateLimit, type ProposalRateLimitDecision } from "@playgrounds/db";
import { PROPOSAL_RULES } from "@playgrounds/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createProposalRateLimiter,
  proposalKey,
  readProposalRateLimitSecret,
} from "./rateLimit";

vi.mock("@playgrounds/db", () => ({
  getDb: (): never => {
    throw new Error("getDb is not used in these tests: the executor is injected");
  },
  consumeProposalRateLimit: vi.fn(),
}));

const consume = vi.mocked(consumeProposalRateLimit);

const request = (headers: Record<string, string> = {}): Request =>
  new Request("http://localhost:3000/api/proposals", { headers });

/** Секрет из env читается при каждом запросе — тесты сохраняют и возвращают переменные. */
const env = process.env as Record<string, string | undefined>;
const savedSecret = env.PROPOSAL_RATE_LIMIT_SECRET;
const savedNodeEnv = env.NODE_ENV;

beforeEach(() => {
  consume.mockReset();
});

afterEach(() => {
  env.PROPOSAL_RATE_LIMIT_SECRET = savedSecret;
  env.NODE_ENV = savedNodeEnv;
});

describe("readProposalRateLimitSecret", () => {
  it("takes the secret from the environment", () => {
    env.PROPOSAL_RATE_LIMIT_SECRET = "s3cret";
    expect(readProposalRateLimitSecret()).toBe("s3cret");
  });

  it("fails closed in production without the variable and falls back elsewhere", () => {
    delete env.PROPOSAL_RATE_LIMIT_SECRET;

    env.NODE_ENV = "production";
    expect(readProposalRateLimitSecret()).toBe(null);

    env.NODE_ENV = "development";
    const development = readProposalRateLimitSecret();
    expect(typeof development).toBe("string");
    // Фиксированный секрет разработки — не значение из env.
    expect(development).not.toBe("s3cret");
  });
});

describe("proposalKey", () => {
  it("folds the address into a stable key that does not contain it", () => {
    const headers = { "x-forwarded-for": "203.0.113.7, 10.0.0.1" };
    const key = proposalKey(request(headers), "s3cret");
    expect(key).toBe(proposalKey(request(headers), "s3cret"));
    expect(key).not.toContain("203.0.113.7");
    expect(key).not.toContain("10.0.0.1");
    // Другой адрес или другой секрет — другой ключ.
    expect(proposalKey(request({ "x-forwarded-for": "198.51.100.9" }), "s3cret")).not.toBe(key);
    expect(proposalKey(request(headers), "another")).not.toBe(key);
  });
});

describe("createProposalRateLimiter", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  // База внедряется: серию тестов не должна поднимать настоящая база приложения.
  const executor = () => ({ execute: vi.fn() });

  it("consumes one slot and passes the shared rules to the database query", async () => {
    consume.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 } satisfies ProposalRateLimitDecision);
    const limiter = createProposalRateLimiter({
      now: () => now,
      executor,
      secret: () => "s3cret",
    });

    expect(await limiter(request())).toEqual({ status: "allowed" });
    expect(consume).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      key: expect.any(String),
      now,
      limit: PROPOSAL_RULES.maxPerWindow,
      windowMs: PROPOSAL_RULES.windowMs,
    });
  });

  it("reports the waiting time when the window is exhausted", async () => {
    consume.mockResolvedValue({ allowed: false, retryAfterSeconds: 42 } satisfies ProposalRateLimitDecision);
    const limiter = createProposalRateLimiter({ now: () => now, executor, secret: () => "s3cret" });

    expect(await limiter(request())).toEqual({ status: "limited", retryAfterSeconds: 42 });
  });

  it("fails closed without a secret or when the database is unreachable", async () => {
    consume.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 } satisfies ProposalRateLimitDecision);
    const secret = () => "s3cret";

    const withoutSecret = createProposalRateLimiter({ now: () => now, executor, secret: () => null });
    expect(await withoutSecret(request())).toEqual({ status: "unavailable" });
    // Секрета нет — база не нужна: место не списывается.
    expect(consume).not.toHaveBeenCalled();

    consume.mockRejectedValue(new Error("connect ECONNREFUSED postgres://pullup:secret@db:5432"));
    expect(await createProposalRateLimiter({ now: () => now, executor, secret })(request())).toEqual({
      status: "unavailable",
    });
    expect(consume).toHaveBeenCalledOnce();
  });
});
