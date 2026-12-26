import React, { StrictMode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  HACKTHEFASHION_DEMO_GARMENTS,
  demoGarmentForKey,
} from "../../lib/utils/hackthefashion-demo";
import { GarmentPicker } from "../VirtualTryOn/GarmentPicker";

const shirt = demoGarmentForKey("shirt");
const dress = demoGarmentForKey("dress");

function optionFor(garment: (typeof HACKTHEFASHION_DEMO_GARMENTS)[number]) {
  return {
    id: garment.listingId,
    name: garment.note,
    description: garment.note,
    selectionKey: `external:${garment.listingId}`,
    curator: { slug: garment.curatorSlug },
    source: `storefront:${garment.curatorSlug}`,
  };
}

const options = [optionFor(shirt), optionFor(dress)] as const;
const props = {
  garmentOptions: [...options],
  onSelectGarment: vi.fn(),
  onGenerateTryOn: vi.fn(),
  tryOnLoading: false,
  demoMode: true,
};

const fetchMock = vi.fn();

function loopCalls() {
  return fetchMock.mock.calls.filter(
    ([u]) => String(u) === "/api/loop/event",
  ) as [string, RequestInit][];
}

function bodies() {
  return loopCalls().map(([, init]) => JSON.parse(String(init?.body)));
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true } as unknown as Response);
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("demo listing link (picker)", () => {
  it("emits exactly one shown per selection under StrictMode, in order", () => {
    const { rerender } = render(
      <StrictMode>
        <GarmentPicker {...props} selectedGarmentKey={options[0].selectionKey} />
      </StrictMode>,
    );
    rerender(
      <StrictMode>
        <GarmentPicker {...props} selectedGarmentKey={options[0].selectionKey} />
      </StrictMode>,
    );
    rerender(
      <StrictMode>
        <GarmentPicker {...props} selectedGarmentKey={options[1].selectionKey} />
      </StrictMode>,
    );

    expect(bodies()).toEqual([
      { type: "fitting_listing_shown", meta: { stage: "picker", listingId: shirt.listingId } },
      { type: "fitting_listing_shown", meta: { stage: "picker", listingId: dress.listingId } },
    ]);

    const link = screen.getByRole("link", { name: /View listing/ });
    expect(link.getAttribute("href")).toBe(`/s/channel3?item=${dress.listingId}`);
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("emits one click per selection, not per press", () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    render(<GarmentPicker {...props} selectedGarmentKey={options[1].selectionKey} />);

    const link = screen.getByRole("link", { name: /View listing/ });
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    fireEvent.click(link);

    const clicks = loopCalls().filter(
      ([, init]) => JSON.parse(String(init?.body)).type === "fitting_listing_click",
    );
    expect(clicks).toHaveLength(1);
    expect(JSON.parse(String(clicks[0]![1]?.body))).toEqual({
      type: "fitting_listing_click",
      meta: { stage: "picker", listingId: dress.listingId },
    });
    expect(clicks[0]![1]?.keepalive).toBe(true);

    expect(props.onGenerateTryOn).not.toHaveBeenCalled();
    expect(
      fetchMock.mock.calls.some(([u]) => String(u).includes("virtual-tryon")),
    ).toBe(false);
  });

  it.each([
    ["no demoMode", { demoMode: false }, options[0]],
    [
      "no curator slug",
      { garmentOptions: [{ ...options[1], selectionKey: "catalog:plain", curator: undefined }] },
      { ...options[1], selectionKey: "catalog:plain", curator: undefined },
    ],
    [
      "unknown listing id",
      {
        garmentOptions: [
          { ...options[1], id: "00000000-0000-0000-0000-000000000000", selectionKey: "external:unknown" },
        ],
      },
      { ...options[1], id: "00000000-0000-0000-0000-000000000000", selectionKey: "external:unknown" },
    ],
  ])("renders no link and sends no requests for %s", (_name, overrides, selected) => {
    render(<GarmentPicker {...props} {...overrides} selectedGarmentKey={selected.selectionKey} />);

    expect(screen.queryByRole("link", { name: /View listing/ })).toBeNull();
    expect(loopCalls()).toHaveLength(0);
  });
});
