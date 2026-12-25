import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SAVED_FITTING } from "../../lib/utils/hackthefashion-demo";

const { virtualTryOnMounts } = vi.hoisted(() => ({
  virtualTryOnMounts: [] as Array<Record<string, unknown>>,
}));
vi.mock("../VirtualTryOn", () => ({
  VirtualTryOn: (props: Record<string, unknown>) => {
    virtualTryOnMounts.push(props);
    return <div data-testid="live-try-on" />;
  },
}));

vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, initial: _i, animate: _a, exit: _e, ...rest }: React.PropsWithChildren<Record<string, unknown>>) =>
      React.createElement("div", rest, children),
  },
}));

vi.mock("../SafeImage", () => ({
  SafeImage: ({ sources, alt, fill: _f, unoptimized: _u, priority: _p, onAllFailed: _o, ...rest }: Record<string, unknown>) =>
    React.createElement("img", { src: (sources as string[])[0], alt, ...rest }),
}));

const { resolveStorefrontTryOnSelections, resolveStorefrontTryOnSelection } = vi.hoisted(() => ({
  resolveStorefrontTryOnSelections: vi.fn(),
  resolveStorefrontTryOnSelection: vi.fn(),
}));
vi.mock("../../lib/utils/try-on-selection", () => ({
  consumePendingTryOnSelection: () => null,
  resolveTryOnSelection: () => null,
  resolveStorefrontTryOnSelection,
  resolveStorefrontTryOnSelections,
}));

import { TryOnPanel } from "../Dashboard/TryOnPanel";

const SHIRT_SELECTION = {
  id: SAVED_FITTING.garment.listingId,
  name: "Boden Double Cloth Shirt",
  source: "storefront",
  curator: { slug: SAVED_FITTING.garment.curatorSlug },
};

const LISTING_HREF = `/s/${SAVED_FITTING.garment.curatorSlug}?item=${encodeURIComponent(SAVED_FITTING.garment.listingId)}`;

beforeEach(() => {
  virtualTryOnMounts.length = 0;
  resolveStorefrontTryOnSelections.mockReset();
  resolveStorefrontTryOnSelection.mockReset();
  resolveStorefrontTryOnSelections.mockResolvedValue([SHIRT_SELECTION]);
  resolveStorefrontTryOnSelection.mockResolvedValue(SHIRT_SELECTION);
});

describe("TryOnPanel demo saved fitting", () => {
  // The archive-backed tests dormant while SAVED_FITTING.available is false (the retired
  // render pending a synthetic-model re-render) reactivate automatically when it flips back.
  if (!SAVED_FITTING.available) {
    it("opens the live room directly while the archived comparison is retired", async () => {
      render(<TryOnPanel demoMode onDismissDeepLink={vi.fn()} />);

      expect(screen.queryByText(/Pre-generated with Clothsy/)).toBeNull();
      expect(screen.queryByRole("button", { name: /Start a live fitting/ })).toBeNull();
      expect(screen.getByTestId("live-try-on")).toBeTruthy();
      await waitFor(() => expect(resolveStorefrontTryOnSelections).toHaveBeenCalled());
    });

    it("never substitutes the archive for non-demo views", () => {
      render(
        <TryOnPanel
          deepLinkFrom={SAVED_FITTING.garment.curatorSlug}
          deepLinkItem={SAVED_FITTING.garment.listingId}
          onDismissDeepLink={vi.fn()}
        />,
      );
      expect(screen.queryByText(/Pre-generated with Clothsy/)).toBeNull();
      expect(screen.getByTestId("live-try-on")).toBeTruthy();
    });

    it("offers no saved-comparison links while the archive is retired", () => {
      render(
        <TryOnPanel
          demoMode
          deepLinkFrom={SAVED_FITTING.garment.curatorSlug}
          deepLinkItem="c114d46c-b4f6-466f-bcfc-45b49d88a656"
          onDismissDeepLink={vi.fn()}
        />,
      );
      expect(screen.queryByRole("link", { name: /View saved shirt comparison/ })).toBeNull();
      expect(screen.queryByRole("button", { name: /Back to saved comparison/ })).toBeNull();
    });
    return;
  }

  it("shows the archived comparison read-only — no resolver call, no live mount, even when zoom toggled", () => {
    render(<TryOnPanel demoMode onDismissDeepLink={vi.fn()} />);

    const images = screen.getAllByRole("img");
    const srcs = images.map((img) => img.getAttribute("src"));
    expect(srcs).toContain(SAVED_FITTING.original);
    expect(srcs).toContain(SAVED_FITTING.result);
    expect(screen.getByText("Boden Double Cloth Shirt")).toBeTruthy();
    expect(screen.getByText(/Pre-generated with Clothsy/)).toBeTruthy();
    expect(screen.getByText(/40\.3s render\. No new render requested\./)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /View shirt listing/ }).getAttribute("href"),
    ).toBe(LISTING_HREF);
    expect(screen.getByRole("button", { name: /Start a live fitting/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Inspect details" }));
    expect(screen.getByRole("button", { name: "Show full look" })).toBeTruthy();

    expect(resolveStorefrontTryOnSelections).not.toHaveBeenCalled();
    expect(virtualTryOnMounts).toHaveLength(0);
  });

  it("mounts the live room only after explicit start, and back recovers the archive", async () => {
    render(<TryOnPanel demoMode onDismissDeepLink={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /Start a live fitting/ }));
    expect(screen.getByTestId("live-try-on")).toBeTruthy();
    await waitFor(() => expect(resolveStorefrontTryOnSelections).toHaveBeenCalled());

    fireEvent.click(screen.getByRole("button", { name: /Back to saved comparison/ }));
    expect(screen.queryByTestId("live-try-on")).toBeNull();
    expect(screen.getByText(/Pre-generated with Clothsy/)).toBeTruthy();
  });

  it("shows the demo retry when storefront resolution fails, then recovers", async () => {
    resolveStorefrontTryOnSelections.mockRejectedValueOnce(new Error("down"));
    render(<TryOnPanel demoMode onDismissDeepLink={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /Start a live fitting/ }));
    await screen.findByText("Demo garments did not load");

    fireEvent.click(screen.getByRole("button", { name: "Retry loading" }));
    await waitFor(() =>
      expect(screen.queryByText("Demo garments did not load")).toBeNull(),
    );
    expect(resolveStorefrontTryOnSelections).toHaveBeenCalledTimes(2);
  });

  it("never substitutes the archive for non-demo views", () => {
    render(
      <TryOnPanel
        deepLinkFrom={SAVED_FITTING.garment.curatorSlug}
        deepLinkItem={SAVED_FITTING.garment.listingId}
        onDismissDeepLink={vi.fn()}
      />,
    );
    expect(screen.queryByText(/Pre-generated with Clothsy/)).toBeNull();
    expect(screen.getByTestId("live-try-on")).toBeTruthy();
  });

  it("keeps the live room for a different demo garment and offers the saved shirt link", () => {
    render(
      <TryOnPanel
        demoMode
        deepLinkFrom={SAVED_FITTING.garment.curatorSlug}
        deepLinkItem="c114d46c-b4f6-466f-bcfc-45b49d88a656"
        onDismissDeepLink={vi.fn()}
      />,
    );
    expect(screen.queryByText(/Pre-generated with Clothsy/)).toBeNull();
    expect(screen.getByTestId("live-try-on")).toBeTruthy();
    const link = screen.getByRole("link", { name: /View saved shirt comparison/ });
    expect(link.getAttribute("href")).toBe("/lab/try-on?demo=htf26&garment=shirt");
  });

  it("keeps the live room when the curator differs even for the shirt listing", () => {
    render(
      <TryOnPanel
        demoMode
        deepLinkFrom="other-curator"
        deepLinkItem={SAVED_FITTING.garment.listingId}
        onDismissDeepLink={vi.fn()}
      />,
    );
    expect(screen.queryByText(/Pre-generated with Clothsy/)).toBeNull();
    expect(screen.getByTestId("live-try-on")).toBeTruthy();
  });
});
