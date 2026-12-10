import { describe, expect, it, vi } from "vitest";

import { fetchAddress } from "./geocode";

const location = { lon: 27.5615, lat: 53.9045 };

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

describe("fetchAddress", () => {
  it("asks our proxy for the address of the picked point", async () => {
    const send = respond(200, { address: "Интернациональная улица, 36" });

    const address = await fetchAddress(location, send);

    expect(address).toBe("Интернациональная улица, 36");
    const [url, init] = send.mock.calls[0] ?? [];
    expect(url).toBe(`/api/geocode?lon=${location.lon}&lat=${location.lat}`);
    expect(init?.method).toBe("GET");
  });

  it("returns the honest null when the street is not found", async () => {
    expect(await fetchAddress(location, respond(200, { address: null }))).toBeNull();
  });

  it("treats every failure as no address: the form decides the fallback", async () => {
    for (const [status, body] of [
      [400, { error: "invalid_request" }],
      [429, { error: "geocode_limit" }],
      [502, { error: "geocoder_unavailable" }],
      [200, { address: "" }],
      [200, { display: "не наш контракт" }],
    ] as const) {
      expect(await fetchAddress(location, respond(status, body)), String(status)).toBeNull();
    }

    const failing = vi.fn<typeof fetch>();
    failing.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await fetchAddress(location, failing)).toBeNull();
  });
});
