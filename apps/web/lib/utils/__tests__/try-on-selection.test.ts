import { beforeEach, describe, expect, it, vi } from "vitest";

const { getAgentApi } = vi.hoisted(() => ({ getAgentApi: vi.fn() }));
vi.mock("@repo/agent-core/agent-api", () => ({ getAgentApi }));

import { resolveStorefrontTryOnSelections, selectedStorefrontListing, type TryOnSelection } from "../try-on-selection";

describe("resolveStorefrontTryOnSelections", () => {
  beforeEach(() => {
    getAgentApi.mockReset();
  });

  it("batch-resolves real storefront listings in one fetch", async () => {
    getAgentApi.mockResolvedValue({
      curator: {
        slug: "channel3",
        name: "Channel 3",
        channels: { whatsapp: "+254700000000" },
      },
      listings: [
        {
          id: "one",
          title: "Boden — Double Cloth Shirt",
          imageUrl: "https://cdn.example/shirt.webp",
          cutoutUrl: "https://cdn.example/shirt-cutout.webp",
          attributes: {
            brand: "Boden",
            category: "shirts-2",
            currency: "KES",
            price: 12800,
            offerUrl: "https://shop.example/shirt",
            offerDomain: "shop.example",
          },
        },
        {
          id: "two",
          title: "Katin — Peaks II Hood",
          cutoutUrl: "https://cdn.example/hood-cutout.webp",
          sizes: [{ price: "9400" }],
          attributes: {
            brand: "Katin",
            category: "hoodies-3",
            currency: "USD",
            price: 80,
          },
        },
      ],
    });

    const result = await resolveStorefrontTryOnSelections("channel3", ["one", "two", "missing"]);

    expect(getAgentApi).toHaveBeenCalledTimes(1);
    expect(getAgentApi).toHaveBeenCalledWith("/api/curator/channel3/storefront");
    expect(result).toHaveLength(3);
    expect(result[0]).toMatchObject({
      id: "one",
      name: "Boden — Double Cloth Shirt",
      description: "Boden · retail link: shop.example",
      imageUrl: "https://cdn.example/shirt.webp",
      checkoutUrl: "https://shop.example/shirt",
      price: 12800,
      category: "shirts 2",
      source: "storefront:channel3",
      curator: { slug: "channel3", name: "Channel 3", whatsapp: "+254700000000" },
    });
    expect(result[1]).toMatchObject({
      id: "two",
      name: "Katin — Peaks II Hood",
      imageUrl: "https://cdn.example/hood-cutout.webp",
      price: 9400,
    });
    expect(result[2]).toBeNull();
  });

  it("does not fetch when the storefront hand-off is incomplete", async () => {
    await expect(resolveStorefrontTryOnSelections(null, ["one"])).resolves.toEqual([]);
    await expect(resolveStorefrontTryOnSelections("channel3", [])).resolves.toEqual([]);
    expect(getAgentApi).not.toHaveBeenCalled();
  });
});

const shirt: TryOnSelection = {
  id: "shirt-id",
  name: "Shirt",
  description: "Shirt",
};

describe("selectedStorefrontListing", () => {
  it("follows the switched garment's own curator instead of the stale initial listing", () => {
    const dress = {
      ...shirt,
      id: "dress-id",
      name: "Dress",
      selectionKey: "external:dress-id",
      curator: { slug: "channel3" },
    };
    expect(selectedStorefrontListing(dress, shirt, "channel3")).toEqual({
      curatorSlug: "channel3",
      listingId: "dress-id",
    });
  });

  it("returns null for a catalog garment matching the original id with no curator", () => {
    const catalog = { ...shirt, selectionKey: "catalog:shirt-id" };
    expect(selectedStorefrontListing(catalog, shirt, "channel3")).toBeNull();
  });

  it("uses the fallback slug for the unchanged external selection with no curator", () => {
    const external = { ...shirt, selectionKey: "external:shirt-id" };
    expect(selectedStorefrontListing(external, shirt, "channel3")).toEqual({
      curatorSlug: "channel3",
      listingId: "shirt-id",
    });
  });

  it("returns null when the garment has no curator and no fallback slug (demo)", () => {
    const external = { ...shirt, selectionKey: "external:shirt-id" };
    expect(selectedStorefrontListing(external, shirt, undefined)).toBeNull();
  });

  it("returns null when no garment is selected", () => {
    expect(selectedStorefrontListing(null, shirt, "channel3")).toBeNull();
  });
});
