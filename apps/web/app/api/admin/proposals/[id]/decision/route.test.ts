import { describe, expect, it, vi } from "vitest";

import {
  ProposalAlreadyDecidedError,
  ProposalNotFoundError,
} from "@playgrounds/db";
import type { Proposal } from "@playgrounds/shared";

import { createSessionToken, SESSION_COOKIE_NAME } from "../../../../../../lib/admin/session";
import {
  handleAdminProposalDecisionPost,
  type AdminProposalDecisionDependencies,
} from "./route";

const EMAIL = "admin@example.com";
const PASSWORD_HASH =
  "scrypt:32768:8:1:0123456789abcdef:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ORIGIN = "http://localhost:3000";
// Живое «сейчас»: замороженная дата устаревает вместе с 12-часовой сессией.
const NOW = Date.now();
const PROPOSAL_ID = "123e4567-e89b-42d3-a456-426614174000";

const approvedProposal: Proposal = {
  id: PROPOSAL_ID,
  name: "Турники у школы",
  description: null,
  address: null,
  location: { lon: 27.57, lat: 53.905 },
  equipment: [],
  photoId: null,
  status: "approved",
  createdAt: new Date(NOW),
  decidedAt: new Date(NOW),
  siteId: "223e4567-e89b-42d3-a456-426614174111",
};

type RequestOptions = {
  origin?: string | null | undefined;
  cookie?: string | undefined;
  body?: unknown;
  rawBody?: string;
};

const buildRequest = (options: RequestOptions = {}): Request => {
  const { origin = ORIGIN, cookie, body, rawBody } = options;
  const headers: Record<string, string> = {
    host: "localhost:3000",
    "x-forwarded-proto": "http",
    "content-type": "application/json",
  };
  if (origin !== null) {
    headers.origin = origin;
  }
  if (cookie !== undefined) {
    headers.cookie = cookie;
  }
  return new Request(`${ORIGIN}/api/admin/proposals/${PROPOSAL_ID}/decision`, {
    method: "POST",
    headers,
    body: rawBody ?? JSON.stringify(body),
  });
};

const deps = (
  overrides: Partial<AdminProposalDecisionDependencies> = {},
): AdminProposalDecisionDependencies => ({
  credentials: () => ({ email: EMAIL, passwordHash: PASSWORD_HASH }),
  decider: vi.fn(async () => approvedProposal),
  ...overrides,
});

const sessionCookie = () =>
  `${SESSION_COOKIE_NAME}=${createSessionToken(EMAIL, PASSWORD_HASH, { now: NOW })}`;

describe("POST /api/admin/proposals/[id]/decision", () => {
  it("approves: returns the proposal and never caches the answer", async () => {
    const dependencies = deps();
    const response = await handleAdminProposalDecisionPost(
      buildRequest({ cookie: sessionCookie(), body: { decision: "approve" } }),
      PROPOSAL_ID,
      dependencies,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as { proposal: { id: string; status: string } };
    expect(body.proposal).toMatchObject({ id: PROPOSAL_ID, status: "approved" });
    expect(dependencies.decider).toHaveBeenCalledWith(PROPOSAL_ID, "approve");
  });

  it("rejects the same way, with the decision the administrator chose", async () => {
    const dependencies = deps();
    const response = await handleAdminProposalDecisionPost(
      buildRequest({ cookie: sessionCookie(), body: { decision: "reject" } }),
      PROPOSAL_ID,
      dependencies,
    );

    expect(response.status).toBe(200);
    expect(dependencies.decider).toHaveBeenCalledWith(PROPOSAL_ID, "reject");
  });

  it("answers 403 forbidden_origin without a matching Origin and decides nothing", async () => {
    for (const origin of [null, "", "https://evil.example"]) {
      const dependencies = deps();
      const response = await handleAdminProposalDecisionPost(
        buildRequest({ origin, cookie: sessionCookie(), body: { decision: "approve" } }),
        PROPOSAL_ID,
        dependencies,
      );

      expect(response.status, String(origin)).toBe(403);
      expect(await response.json(), String(origin)).toEqual({ error: "forbidden_origin" });
      expect(dependencies.decider, String(origin)).not.toHaveBeenCalled();
    }
  });

  it("answers 401 without a cookie or without env", async () => {
    const cases: [string, string | undefined, Partial<AdminProposalDecisionDependencies>][] = [
      ["no cookie", undefined, {}],
      ["forged cookie", `${SESSION_COOKIE_NAME}=forged`, {}],
      ["no env", sessionCookie(), { credentials: () => null }],
    ];

    for (const [name, cookie, overrides] of cases) {
      const dependencies = deps(overrides);
      const response = await handleAdminProposalDecisionPost(
        buildRequest({ cookie, body: { decision: "approve" } }),
        PROPOSAL_ID,
        dependencies,
      );

      expect(response.status, name).toBe(401);
      expect(await response.json(), name).toEqual({ error: "unauthorized" });
      expect(dependencies.decider, name).not.toHaveBeenCalled();
    }
  });

  it("answers 400 invalid_request for an id that is not a uuid", async () => {
    const dependencies = deps();

    for (const id of ["node/1", "1; DROP TABLE site_proposals", "", `${PROPOSAL_ID}x`]) {
      const response = await handleAdminProposalDecisionPost(
        buildRequest({ cookie: sessionCookie(), body: { decision: "approve" } }),
        id,
        dependencies,
      );
      expect(response.status, id).toBe(400);
      expect(await response.json(), id).toEqual({ error: "invalid_request" });
    }
    expect(dependencies.decider).not.toHaveBeenCalled();
  });

  it("answers 400 invalid_request for a malformed body", async () => {
    const dependencies = deps();

    for (const options of [
      { rawBody: "{not json" },
      { body: { decision: "delete" } },
      { body: { decision: "approve", reason: "дубль" } },
      { body: { decision: "" } },
      { body: {} },
      { body: "approve" },
    ] as RequestOptions[]) {
      const response = await handleAdminProposalDecisionPost(
        buildRequest({ cookie: sessionCookie(), ...options }),
        PROPOSAL_ID,
        dependencies,
      );
      expect(response.status, JSON.stringify(options)).toBe(400);
      expect(await response.json(), JSON.stringify(options)).toEqual({ error: "invalid_request" });
    }
    expect(dependencies.decider).not.toHaveBeenCalled();
  });

  it("answers 404 proposal_not_found when there is no such proposal", async () => {
    const dependencies = deps({
      decider: vi.fn(async () => {
        throw new ProposalNotFoundError(PROPOSAL_ID);
      }),
    });

    const response = await handleAdminProposalDecisionPost(
      buildRequest({ cookie: sessionCookie(), body: { decision: "approve" } }),
      PROPOSAL_ID,
      dependencies,
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "proposal_not_found" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 409 proposal_already_decided when the decision is already made", async () => {
    const dependencies = deps({
      decider: vi.fn(async () => {
        throw new ProposalAlreadyDecidedError(PROPOSAL_ID);
      }),
    });

    const response = await handleAdminProposalDecisionPost(
      buildRequest({ cookie: sessionCookie(), body: { decision: "reject" } }),
      PROPOSAL_ID,
      dependencies,
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "proposal_already_decided" });
  });

  it("answers 503 with a bare error when the database fails", async () => {
    const dependencies = deps({
      decider: vi.fn(async () => {
        throw new Error("connect ECONNREFUSED postgres://pullup:secret@db:5432/playgrounds");
      }),
    });

    const response = await handleAdminProposalDecisionPost(
      buildRequest({ cookie: sessionCookie(), body: { decision: "approve" } }),
      PROPOSAL_ID,
      dependencies,
    );
    const body = await response.text();

    expect(response.status).toBe(503);
    expect(JSON.parse(body)).toEqual({ error: "database_unavailable" });
    expect(body).not.toContain("secret");
    expect(body).not.toContain("ECONNREFUSED");
  });
});
