import type { Proposal } from "@playgrounds/shared";
import { describe, expect, it, vi } from "vitest";

import { createSessionToken, SESSION_COOKIE_NAME } from "../../../../lib/admin/session";
import { handleAdminProposalsGet, type AdminProposalsDependencies } from "./route";

const EMAIL = "admin@example.com";
const PASSWORD_HASH =
  "scrypt:32768:8:1:0123456789abcdef:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ORIGIN = "http://localhost:3000";
// Живое «сейчас»: замороженная дата устаревает вместе с 12-часовой сессией.
const NOW = Date.now();

const proposal: Proposal = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  name: "Турники у школы",
  description: "Два турника и брусья.",
  address: "ул. Школьная, 21",
  location: { lon: 27.57, lat: 53.905 },
  equipment: ["pull_up_bar"],
  photoId: "223e4567-e89b-42d3-a456-426614174111",
  status: "pending",
  createdAt: new Date(NOW),
  decidedAt: null,
  siteId: null,
};

const buildRequest = (options: { cookie?: string | undefined; query?: string } = {}): Request => {
  const headers: Record<string, string> = { host: "localhost:3000" };
  if (options.cookie !== undefined) {
    headers.cookie = options.cookie;
  }
  return new Request(`${ORIGIN}/api/admin/proposals${options.query ?? ""}`, { headers });
};

const deps = (overrides: Partial<AdminProposalsDependencies> = {}): AdminProposalsDependencies => ({
  credentials: () => ({ email: EMAIL, passwordHash: PASSWORD_HASH }),
  lister: vi.fn(async () => [proposal]),
  ...overrides,
});

const sessionCookie = () =>
  `${SESSION_COOKIE_NAME}=${createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW })}`;

describe("GET /api/admin/proposals", () => {
  it("returns the pending queue with the shared proposal shape and no-store", async () => {
    const dependencies = deps();
    const response = await handleAdminProposalsGet(buildRequest({ cookie: sessionCookie() }), dependencies);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as { proposals: unknown[] };
    expect(body.proposals).toHaveLength(1);
    expect(body.proposals[0]).toMatchObject({ id: proposal.id, name: proposal.name, status: "pending" });
    expect(dependencies.lister).toHaveBeenCalledWith("pending");
  });

  it("serializes dates and coordinates for the client schema", async () => {
    const response = await handleAdminProposalsGet(buildRequest({ cookie: sessionCookie() }), deps());

    const body = JSON.parse(await response.text()) as {
      proposals: { createdAt: string; location: { lon: number; lat: number } }[];
    };
    expect(body.proposals[0]?.createdAt).toBe(new Date(NOW).toISOString());
    expect(body.proposals[0]?.location).toEqual({ lon: 27.57, lat: 53.905 });
  });

  it("passes an explicit status through and defaults to pending without a query", async () => {
    const dependencies = deps();

    const explicit = await handleAdminProposalsGet(
      buildRequest({ cookie: sessionCookie(), query: "?status=approved" }),
      dependencies,
    );
    expect(explicit.status).toBe(200);
    expect(dependencies.lister).toHaveBeenCalledWith("approved");

    const none = await handleAdminProposalsGet(buildRequest({ cookie: sessionCookie() }), dependencies);
    expect(none.status).toBe(200);
    expect(dependencies.lister).toHaveBeenCalledWith("pending");
  });

  it("answers 400 invalid_request for an unknown status and never asks the database", async () => {
    const dependencies = deps();

    for (const query of ["?status=done", "?status=", "?status=pending&limit=10"]) {
      const response = await handleAdminProposalsGet(
        buildRequest({ cookie: sessionCookie(), query }),
        dependencies,
      );
      expect(response.status, query).toBe(400);
      expect(await response.json(), query).toEqual({ error: "invalid_request" });
    }
    expect(dependencies.lister).not.toHaveBeenCalled();
  });

  it("answers 401 without a cookie, with a forged one, or without env", async () => {
    const cases: [string, Partial<AdminProposalsDependencies>][] = [
      ["no cookie", {}],
      ["forged cookie", {}],
      ["no env", { credentials: () => null }],
    ];

    for (const [name, overrides] of cases) {
      const dependencies = deps(overrides);
      const cookie = name === "forged cookie" ? `${SESSION_COOKIE_NAME}=forged` : undefined;
      const response = await handleAdminProposalsGet(buildRequest({ cookie }), dependencies);

      expect(response.status, name).toBe(401);
      expect(await response.json(), name).toEqual({ error: "unauthorized" });
      expect(response.headers.get("cache-control"), name).toBe("no-store");
      expect(dependencies.lister, name).not.toHaveBeenCalled();
    }
  });

  it("answers 503 with a bare error when the database fails", async () => {
    const dependencies = deps({
      lister: vi.fn(async () => {
        throw new Error("connect ECONNREFUSED postgres://pullup:secret@db:5432/playgrounds");
      }),
    });

    const response = await handleAdminProposalsGet(buildRequest({ cookie: sessionCookie() }), dependencies);
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(JSON.parse(body)).toEqual({ error: "database_unavailable" });
    expect(body).not.toContain("secret");
    expect(body).not.toContain("ECONNREFUSED");
  });
});
