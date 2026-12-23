import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => nav.params,
}));
vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: React.ComponentProps<"a">) =>
    <a href={href} {...props}>{children}</a>,
}));
vi.mock("framer-motion", () => ({
  useReducedMotion: () => true,
  motion: { div: (props: React.ComponentProps<"div">) => <div {...props} /> },
}));

import { RunwayPlay } from "../runway/RunwayPlay";
import { RunwayAcquisitionCapture } from "../runway/RunwayAcquisitionCapture";
import { captureRunwayAcquisition } from "../../lib/utils/runway-acquisition";

const ROUND_BODY = {
  status: "started",
  roundId: "abc123abc123",
  deadline: Date.now() + 180_000,
  theme: { id: "y2k-revival", name: "Y2K Revival", brief: "Y2K, but make it yours." },
  persona: { key: "miranda", name: "Miranda" },
  messages: ["Intro", "Start"],
  trend: null,
};

function mockRoundStart() {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    status: 201,
    json: async () => ROUND_BODY,
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function requestBody(fetchMock: ReturnType<typeof vi.fn>) {
  const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
  return JSON.parse(String(init.body));
}

describe("Runway acquisition attribution", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });


  it("records an attributed landing view from the landing capture", async () => {
    nav.params = new URLSearchParams("src=tiktok&camp=breakthefeed&creative=pilot-a");
    const fetchMock = mockRoundStart();
    render(<RunwayAcquisitionCapture />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/runway/landing");
    const body = JSON.parse(String(init.body));
    expect(body.playerId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(body.acquisition).toEqual({ source: "tiktok", campaign: "breakthefeed", creative: "pilot-a" });
  });

  it("sends direct campaign params with the round-start request", async () => {
    nav.params = new URLSearchParams("judge=miranda&src=tiktok&camp=breakthefeed&creative=pilot-a");
    const fetchMock = mockRoundStart();
    render(<RunwayPlay />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(requestBody(fetchMock).acquisition).toEqual({
      source: "tiktok",
      campaign: "breakthefeed",
      creative: "pilot-a",
    });
  });

  it("uses acquisition captured on the landing page after the play handoff", async () => {
    captureRunwayAcquisition(new URLSearchParams("src=tiktok&camp=breakthefeed"));
    nav.params = new URLSearchParams("judge=miranda");
    const fetchMock = mockRoundStart();
    render(<RunwayPlay />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(requestBody(fetchMock).acquisition).toEqual({ source: "tiktok", campaign: "breakthefeed" });
  });

  it("omits acquisition for ordinary organic plays", async () => {
    nav.params = new URLSearchParams("judge=miranda");
    const fetchMock = mockRoundStart();
    render(<RunwayPlay />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(requestBody(fetchMock).acquisition).toBeUndefined();
  });
});
