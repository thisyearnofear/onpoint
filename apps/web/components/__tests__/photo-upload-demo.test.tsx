import React from "react";
import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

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
    blob: async () => new Blob(["sample"], { type: "image/png" }),
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PhotoUpload demo mode", () => {
  it("does not load the supplied sample before explicit adult-photo consent", () => {
    render(<PhotoUpload onPhotoSelect={vi.fn()} demoMode demoSampleSrc="/assets/1Model.png" />);

    expect(screen.getByText(/Adult photo consent/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(checkPhoto).not.toHaveBeenCalled();
  });

  it("auto-loads the supplied demo sample once consent is checked", async () => {
    const onPhotoSelect = vi.fn();
    render(<PhotoUpload onPhotoSelect={onPhotoSelect} demoMode demoSampleSrc="/assets/1Model.png" />);

    fireEvent.click(screen.getByRole("checkbox"));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/assets/1Model.png"));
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
});
