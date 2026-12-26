import { describe, expect, it, vi, afterEach } from "vitest";
import { BREAK_THE_FEED_BADGE_SRC, BREAK_THE_FEED_KEY, mindcaseFinish, mindcaseStart } from "./break-the-feed";

describe("break-the-feed badge config", () => {
  it("points at the Mindcase badge script", () => {
    expect(BREAK_THE_FEED_BADGE_SRC).toBe("https://api.mindcase.co/badge.js");
  });

  it("key is a string (empty until the entry is submitted)", () => {
    expect(typeof BREAK_THE_FEED_KEY).toBe("string");
  });
});

describe("mindcase event helpers", () => {
  afterEach(() => {
    delete (window as { mindcase?: unknown }).mindcase;
  });

  it("does not throw when the badge is absent", () => {
    expect(() => {
      mindcaseStart();
      mindcaseFinish();
    }).not.toThrow();
  });

  it("calls window.mindcase.start/finish when the badge is loaded", () => {
    const start = vi.fn();
    const finish = vi.fn();
    (window as { mindcase?: unknown }).mindcase = { start, finish };
    mindcaseStart();
    mindcaseFinish();
    expect(start).toHaveBeenCalledOnce();
    expect(finish).toHaveBeenCalledOnce();
  });
});
