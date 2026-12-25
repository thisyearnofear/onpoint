import React from "react";
import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@repo/ui/button", () => ({
  Button: ({ children, ...rest }: React.PropsWithChildren<Record<string, unknown>>) =>
    React.createElement("button", { type: "button", ...rest }, children),
}));

vi.mock("@repo/ui/card", () => {
  const box = (p: React.PropsWithChildren<Record<string, unknown>>) =>
    React.createElement("div", p, p.children);
  return { Card: box, CardHeader: box, CardContent: box, CardTitle: box };
});

const { checkPhoto } = vi.hoisted(() => ({ checkPhoto: vi.fn() }));
vi.mock("../VirtualTryOn/usePhotoQualityCheck", () => ({
  usePhotoQualityCheck: () => ({
    result: null,
    checking: false,
    checkPhoto,
    reset: vi.fn(),
  }),
}));

import { PhotoUpload } from "../VirtualTryOn/PhotoUpload";

const QUALITY_RESULT = { checks: [], failCount: 0, warnCount: 0 };
const fetchMock = vi.fn();

beforeEach(() => {
  checkPhoto.mockReset();
  checkPhoto.mockResolvedValue(QUALITY_RESULT);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    ok: true,
    blob: async () => new Blob(["sample"], { type: "image/png" }),
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PhotoUpload demo mode", () => {
  it("does not load the supplied sample before explicit adult-photo consent", () => {
    render(<PhotoUpload onPhotoSelect={vi.fn()} demoMode demoSampleSrc="/assets/htf26/synth-model-1.jpg" />);

    expect(screen.getByText(/Adult photo consent/)).toBeTruthy();
    expect(screen.getByText(/shows an adult who agreed/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(checkPhoto).not.toHaveBeenCalled();
  });

  it("auto-loads the supplied demo sample once consent is checked", async () => {
    const onPhotoSelect = vi.fn();
    render(<PhotoUpload onPhotoSelect={onPhotoSelect} demoMode demoSampleSrc="/assets/htf26/synth-model-1.jpg" />);

    fireEvent.click(screen.getByRole("checkbox"));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/assets/htf26/synth-model-1.jpg"));
    await waitFor(() => expect(onPhotoSelect).toHaveBeenCalledTimes(1));
    expect(checkPhoto).toHaveBeenCalledTimes(1);

    const [file, quality, options] = onPhotoSelect.mock.calls[0];
    expect(file).toBeInstanceOf(File);
    expect(file.type).toBe("image/png");
    expect(quality).toEqual(QUALITY_RESULT);
    expect(options).toMatchObject({ tryOnConsent: true });
  });

  it("uses manual sample behavior outside demo mode", async () => {
    const onPhotoSelect = vi.fn();
    render(<PhotoUpload onPhotoSelect={onPhotoSelect} />);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Model 1/ }));

    await waitFor(() => expect(onPhotoSelect).toHaveBeenCalledTimes(1));
    expect(onPhotoSelect.mock.calls[0][2]).toMatchObject({ tryOnConsent: true });
  });

  it("does not auto-start a sample after Change (no demoSampleSrc) — consent alone stays idle", async () => {
    const onPhotoSelect = vi.fn();
    render(<PhotoUpload onPhotoSelect={onPhotoSelect} demoMode />);

    fireEvent.click(screen.getByRole("checkbox"));
    await waitFor(() => expect(screen.getByRole("checkbox")).toHaveProperty("checked", true));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(onPhotoSelect).not.toHaveBeenCalled();

    // The user can still pick a sample explicitly.
    fireEvent.click(screen.getByRole("button", { name: /Model 2/ }));
    await waitFor(() => expect(onPhotoSelect).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith("/assets/htf26/synth-model-2.jpg");
  });

  it("auto-loads only the supplied demo sample, not a guessed fallback", async () => {
    const onPhotoSelect = vi.fn();
    render(<PhotoUpload onPhotoSelect={onPhotoSelect} demoMode demoSampleSrc="/assets/htf26/synth-model-2.jpg" />);

    fireEvent.click(screen.getByRole("checkbox"));
    await waitFor(() => expect(onPhotoSelect).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith("/assets/htf26/synth-model-2.jpg");
  });

  it("shows a retryable error when the sample fetch fails, and retry succeeds", async () => {
    const onPhotoSelect = vi.fn();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, blob: async () => new Blob() });
    render(<PhotoUpload onPhotoSelect={onPhotoSelect} demoMode demoSampleSrc="/assets/htf26/synth-model-1.jpg" />);

    fireEvent.click(screen.getByRole("checkbox"));
    await screen.findByText("Sample photo did not load");
    expect(onPhotoSelect).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce({
      ok: true,
      blob: async () => new Blob(["sample"], { type: "image/png" }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Retry sample" }));
    await waitFor(() => expect(onPhotoSelect).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Sample photo did not load")).toBeNull();
  });

  it("drops a stale photo when consent flips while the quality check is in flight", async () => {
    const onPhotoSelect = vi.fn();
    let resolveCheck: ((v: typeof QUALITY_RESULT) => void) | null = null;
    checkPhoto.mockImplementation(
      () => new Promise((resolve) => { resolveCheck = resolve; }),
    );
    render(<PhotoUpload onPhotoSelect={onPhotoSelect} demoMode demoSampleSrc="/assets/htf26/synth-model-1.jpg" />);

    fireEvent.click(screen.getByRole("checkbox"));
    await waitFor(() => expect(checkPhoto).toHaveBeenCalledTimes(1));

    // Consent unchecks and rechecks while checkPhoto is still pending.
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("checkbox"));

    await act(async () => {
      resolveCheck?.(QUALITY_RESULT);
    });
    expect(onPhotoSelect).not.toHaveBeenCalled();

    // Explicit samples still work after the recheck.
    checkPhoto.mockResolvedValue(QUALITY_RESULT);
    fireEvent.click(screen.getByRole("button", { name: /Model 3/ }));
    await waitFor(() => expect(onPhotoSelect).toHaveBeenCalledTimes(1));
    expect(onPhotoSelect.mock.calls[0][2]).toMatchObject({ tryOnConsent: true });
  });
});
