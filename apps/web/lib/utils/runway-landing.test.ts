import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trackRunwayLanding } from "./runway-landing";
import { runwayPlayerId, runwaySessionPlayerId } from "./runway";

function mockFetch() {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("trackRunwayLanding", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts a session-scoped player id with canonical acquisition once per campaign signature", () => {
    const fetchMock = mockFetch();
    const acquisition = { source: "tiktok", campaign: "breakthefeed", creative: "pilot-a" };
    expect(trackRunwayLanding(acquisition)).toBe(true);
    expect(trackRunwayLanding(acquisition)).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/runway/landing");
    expect(init.method).toBe("POST");
    expect(init.keepalive).toBe(true);
    const body = JSON.parse(String(init.body));
    expect(body.playerId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(body.acquisition).toEqual(acquisition);
  });

  it("tracks organic and campaign landings independently", () => {
    const fetchMock = mockFetch();
    expect(trackRunwayLanding(null)).toBe(true);
    expect(trackRunwayLanding({ source: "tiktok" })).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body)).acquisition).toBeUndefined();
  });

  it("uses a session id on landing and persists the same id only when play starts", () => {
    const sessionId = runwaySessionPlayerId();
    expect(localStorage.getItem("runway:playerId")).toBeNull();
    expect(runwaySessionPlayerId()).toBe(sessionId);
    expect(runwayPlayerId()).toBe(sessionId);
    expect(localStorage.getItem("runway:playerId")).toBe(sessionId);
  });
});
