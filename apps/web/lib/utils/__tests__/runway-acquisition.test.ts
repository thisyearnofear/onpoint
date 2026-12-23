import { beforeEach, describe, expect, it } from "vitest";
import {
  acquisitionFromSearchParams,
  captureRunwayAcquisition,
  normalizeRunwayAcquisition,
  readStoredRunwayAcquisition,
} from "../runway-acquisition";

describe("runway acquisition attribution", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("reads short campaign params and utm aliases as canonical lowercase slugs", () => {
    expect(acquisitionFromSearchParams(new URLSearchParams("src=TikTok&camp=BreakTheFeed&creative=Pilot-A"))).toEqual({
      source: "tiktok",
      campaign: "breakthefeed",
      creative: "pilot-a",
    });
    expect(acquisitionFromSearchParams(new URLSearchParams("utm_source=tiktok&utm_campaign=breakthefeed&utm_content=pilot-a"))).toEqual({
      source: "tiktok",
      campaign: "breakthefeed",
      creative: "pilot-a",
    });
    expect(normalizeRunwayAcquisition({ source: "", src: "tiktok" })).toEqual({ source: "tiktok" });
  });

  it("captures landing params for the browser tab and reads them back", () => {
    const captured = captureRunwayAcquisition(new URLSearchParams("src=tiktok&camp=breakthefeed"));
    expect(captured).toEqual({ source: "tiktok", campaign: "breakthefeed" });
    expect(readStoredRunwayAcquisition()).toEqual({ source: "tiktok", campaign: "breakthefeed" });
  });

  it("ignores malformed and oversized user-controlled values", () => {
    expect(normalizeRunwayAcquisition({ source: "tiktok ads", campaign: "x".repeat(65) })).toBeNull();
    expect(normalizeRunwayAcquisition({ source: "tiktok';drop", campaign: "breakthefeed" })).toEqual({ campaign: "breakthefeed" });
    expect(acquisitionFromSearchParams(new URLSearchParams("src=%20"))).toBeNull();
  });
});
