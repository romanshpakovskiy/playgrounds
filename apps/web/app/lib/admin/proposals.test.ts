import type { Proposal } from "@playgrounds/shared";
import { describe, expect, it, vi } from "vitest";

import {
  adminPhotoUrl,
  decideProposal,
  fetchPendingProposals,
  type DecisionOutcome,
  type PendingProposalsResult,
} from "./proposals";

const proposal: Proposal = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  name: "Турники у школы",
  description: null,
  address: "ул. Школьная, 21",
  location: { lon: 27.57, lat: 53.905 },
  equipment: ["pull_up_bar"],
  photoId: null,
  status: "pending",
  createdAt: new Date("2026-12-09T12:00:00.000Z"),
  decidedAt: null,
  siteId: null,
};

const respond = (status: number, body: unknown) => {
  const send = vi.fn<typeof fetch>();
  send.mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
  return send;
};

describe("adminPhotoUrl", () => {
  it("points at the admin route: the public photo route does not serve unchecked photos", () => {
    expect(adminPhotoUrl("223e4567-e89b-42d3-a456-426614174111")).toBe(
      "/api/admin/photos/223e4567-e89b-42d3-a456-426614174111",
    );
  });
});

describe("fetchPendingProposals", () => {
  it("asks for the pending queue and validates the answer with the shared schema", async () => {
    const send = respond(200, { proposals: [proposal] });

    const result = await fetchPendingProposals(send);

    expect(result).toEqual({ ok: true, proposals: [proposal] });
    const [url, init] = send.mock.calls[0] ?? [];
    expect(url).toBe("/api/admin/proposals?status=pending");
    expect(init?.method).toBe("GET");
  });

  it("parses dates and coordinates of the serialized queue", async () => {
    const body = {
      proposals: [
        {
          ...proposal,
          createdAt: "2026-12-09T12:00:00.000Z",
          location: { lon: 27.57, lat: 53.905 },
        },
      ],
    };
    const send = respond(200, body);

    const result = (await fetchPendingProposals(send)) as Extract<
      PendingProposalsResult,
      { ok: true }
    >;

    expect(result.proposals[0]?.createdAt).toEqual(new Date("2026-12-09T12:00:00.000Z"));
    expect(result.proposals[0]?.location).toEqual({ lon: 27.57, lat: 53.905 });
  });

  it("tells an expired session from a failure: the caller refreshes the page", async () => {
    expect(await fetchPendingProposals(respond(401, { error: "unauthorized" }))).toEqual({
      ok: false,
      kind: "unauthorized",
    });
  });

  it("reports an unavailable service for server errors, malformed answers and network failures", async () => {
    expect(await fetchPendingProposals(respond(503, { error: "database_unavailable" }))).toEqual({
      ok: false,
      kind: "unavailable",
    });
    expect(await fetchPendingProposals(respond(200, { proposals: [{ status: "done" }] }))).toEqual({
      ok: false,
      kind: "unavailable",
    });
    expect(await fetchPendingProposals(respond(200, { sites: [] }))).toEqual({
      ok: false,
      kind: "unavailable",
    });

    const failing = vi.fn<typeof fetch>();
    failing.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await fetchPendingProposals(failing)).toEqual({ ok: false, kind: "unavailable" });
  });
});

describe("decideProposal", () => {
  it("posts the decision as JSON and returns the decided proposal", async () => {
    const decided: Proposal = {
      ...proposal,
      status: "approved",
      decidedAt: new Date("2026-12-09T12:01:00.000Z"),
      siteId: "223e4567-e89b-42d3-a456-426614174111",
    };
    const send = respond(200, { proposal: decided });

    const result = await decideProposal(proposal.id, "approve", send);

    expect(result).toEqual({ ok: true, proposal: decided });
    const [url, init] = send.mock.calls[0] ?? [];
    expect(url).toBe(`/api/admin/proposals/${proposal.id}/decision`);
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(init?.body))).toEqual({ decision: "approve" });
  });

  it("sends the other decision the same way", async () => {
    const send = respond(200, { proposal: { ...proposal, status: "rejected" } });

    await decideProposal(proposal.id, "reject", send);

    expect(JSON.parse(String(send.mock.calls[0]?.[1]?.body))).toEqual({ decision: "reject" });
  });

  it("names every kind of failure so the UI can explain it", async () => {
    const cases: [number, unknown, Extract<DecisionOutcome, { ok: false }>["kind"]][] = [
      [401, { error: "unauthorized" }, "unauthorized"],
      [409, { error: "proposal_already_decided" }, "already_decided"],
      [404, { error: "proposal_not_found" }, "not_found"],
      [503, { error: "database_unavailable" }, "unavailable"],
    ];

    for (const [status, body, kind] of cases) {
      expect(await decideProposal(proposal.id, "approve", respond(status, body)), String(status)).toEqual({
        ok: false,
        kind,
      });
    }
  });

  it("treats a malformed success answer and a network failure as an unavailable service", async () => {
    expect(await decideProposal(proposal.id, "approve", respond(200, {}))).toEqual({
      ok: false,
      kind: "unavailable",
    });

    const failing = vi.fn<typeof fetch>();
    failing.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await decideProposal(proposal.id, "approve", failing)).toEqual({
      ok: false,
      kind: "unavailable",
    });
  });
});
