import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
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
  beforeEach(async () => {
    const { resetMindcaseQueueForTests } = await import("./break-the-feed");
    resetMindcaseQueueForTests();
  });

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

describe("mindcase event queueing", () => {
  beforeEach(async () => {
    const { resetMindcaseQueueForTests } = await import("./break-the-feed");
    resetMindcaseQueueForTests();
    delete (window as { mindcase?: unknown }).mindcase;
  });

  afterEach(async () => {
    const { resetMindcaseQueueForTests } = await import("./break-the-feed");
    resetMindcaseQueueForTests();
    delete (window as { mindcase?: unknown }).mindcase;
    vi.useRealTimers();
  });

  it("queues start when the badge is not loaded yet and flushes when it appears", async () => {
    vi.useFakeTimers();
    const { mindcaseStart: start } = await import("./break-the-feed");
    start(); // badge absent — must queue, not drop
    const startFn = vi.fn();
    const finishFn = vi.fn();
    (window as { mindcase?: unknown }).mindcase = { start: startFn, finish: finishFn };
    await vi.advanceTimersByTimeAsync(300);
    expect(startFn).toHaveBeenCalledOnce();
  });

  it("flushes queued start before finish so the pair always arrives in order", async () => {
    vi.useFakeTimers();
    const mod = await import("./break-the-feed");
    mod.mindcaseStart(); // queued — badge absent
    const calls: string[] = [];
    (window as { mindcase?: unknown }).mindcase = {
      start: () => calls.push("start"),
      finish: () => calls.push("finish"),
    };
    mod.mindcaseFinish(); // api present now — queued start must flush first
    expect(calls).toEqual(["start", "finish"]);
  });

  it("queues finish when the badge is absent and flushes start-then-finish in order", async () => {
    vi.useFakeTimers();
    const mod = await import("./break-the-feed");
    mod.mindcaseStart();
    mod.mindcaseFinish(); // both queued — badge absent
    const calls: string[] = [];
    (window as { mindcase?: unknown }).mindcase = {
      start: () => calls.push("start"),
      finish: () => calls.push("finish"),
    };
    await vi.advanceTimersByTimeAsync(300);
    expect(calls).toEqual(["start", "finish"]);
  });
});
