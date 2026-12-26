import { CANVAS_ITEMS, type FashionItem } from "@onpoint/shared-types";
import { getAgentApi } from "./agent-api";

const STORAGE_KEY = "onpoint:pending-try-on-item";

export interface TryOnSelection {
  id: string;
  name: string;
  description: string;
  price?: number;
  category?: string;
  imageUrl?: string;
  source?: string;
  checkoutUrl?: string | null;
  curator?: {
    slug?: string;
    name?: string;
    whatsapp?: string;
  };
}

interface StorefrontListing {
  id: string;
  title?: string | null;
  imageUrl?: string | null;
  cutoutUrl?: string | null;
  checkoutUrl?: string | null;
  sizes?: Array<{ price?: number | string }>;
  kit?: {
    club?: string;
    season?: string;
    kitType?: string;
  };
  attributes?: {
    brand?: string;
    category?: string;
    currency?: string;
    price?: number | string;
    offerUrl?: string;
    offerDomain?: string;
  } | null;
}

interface StorefrontResponse {
  curator?: {
    slug?: string;
    name?: string;
    channels?: {
      whatsapp?: string;
    };
  };
  listings?: StorefrontListing[];
}

export function fashionItemToTryOnSelection(
  item: FashionItem,
  source = "catalog",
): TryOnSelection {
  return {
    id: item.id,
    name: item.name,
    description: item.description,
    price: item.price,
    category: item.category,
    imageUrl: item.productSrc || item.cover,
    source,
  };
}

export function selectedStorefrontListing(
  garment: (TryOnSelection & { selectionKey: string }) | null,
  initial: TryOnSelection | null | undefined,
  fallbackSlug?: string,
) {
  if (!garment) return null;
  const slug = garment.curator?.slug || (initial && garment.id === initial.id && garment.selectionKey === `external:${initial.id}` ? fallbackSlug : undefined);
  return slug ? { curatorSlug: slug, listingId: garment.id } : null;
}

export function setPendingTryOnSelection(selection: TryOnSelection): void {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(selection));
}

export function consumePendingTryOnSelection(): TryOnSelection | null {
  if (typeof window === "undefined") return null;
  const stored = sessionStorage.getItem(STORAGE_KEY);
  if (!stored) return null;

  sessionStorage.removeItem(STORAGE_KEY);
  try {
    return JSON.parse(stored) as TryOnSelection;
  } catch {
    return null;
  }
}

export function resolveTryOnSelection(
  itemId: string | null | undefined,
): TryOnSelection | null {
  if (!itemId) return null;

  const item =
    CANVAS_ITEMS.find((candidate) => candidate.id === itemId) ||
    CANVAS_ITEMS.find((candidate) => candidate.slug === itemId);

  return item ? fashionItemToTryOnSelection(item, "deep-link") : null;
}

function lowestListingPrice(listing: StorefrontListing): number | undefined {
  const prices = (listing.sizes || [])
    .map((size) => Number(size.price))
    .filter((price) => Number.isFinite(price) && price > 0);
  return prices.length ? Math.min(...prices) : undefined;
}

function storefrontListingToSelection(
  listing: StorefrontListing,
  storefront: StorefrontResponse,
  fallbackCuratorSlug: string,
): TryOnSelection {
  const kitName = [
    listing.kit?.club,
    listing.kit?.season,
    listing.kit?.kitType,
  ]
    .filter(Boolean)
    .join(" ");
  const attributes = listing.attributes || null;
  const category = attributes?.category?.replace(/-/g, " ") || listing.kit?.kitType || "storefront";
  const provenance = [
    attributes?.brand,
    attributes?.offerDomain ? `retail link: ${attributes.offerDomain}` : null,
  ].filter(Boolean).join(" · ");
  const price =
    attributes?.currency === "KES" && Number(attributes.price) > 0
      ? Number(attributes.price)
      : lowestListingPrice(listing);

  return {
    id: listing.id,
    name: listing.title || kitName || `Storefront item ${listing.id.slice(0, 8)}`,
    description:
      provenance ||
      kitName ||
      `A live storefront listing from ${storefront.curator?.name || fallbackCuratorSlug}.`,
    price,
    category,
    imageUrl: listing.imageUrl || listing.cutoutUrl || undefined,
    checkoutUrl: listing.checkoutUrl || attributes?.offerUrl || null,
    curator: {
      slug: storefront.curator?.slug || fallbackCuratorSlug,
      name: storefront.curator?.name || fallbackCuratorSlug,
      whatsapp: storefront.curator?.channels?.whatsapp,
    },
    source: `storefront:${storefront.curator?.slug || fallbackCuratorSlug}`,
  };
}

export async function resolveStorefrontTryOnSelections(
  curatorSlug: string | null | undefined,
  listingIds: Array<string | null | undefined>,
): Promise<Array<TryOnSelection | null>> {
  const wantedIds = listingIds.filter((id): id is string => Boolean(id));
  if (!curatorSlug || wantedIds.length === 0) return [];

  const storefront = await getAgentApi<StorefrontResponse>(
    `/api/curator/${encodeURIComponent(curatorSlug)}/storefront`,
  );
  const byId = new Map((storefront.listings || []).map((item) => [item.id, item]));
  return wantedIds.map((id) => {
    const listing = byId.get(id);
    return listing ? storefrontListingToSelection(listing, storefront, curatorSlug) : null;
  });
}

export async function resolveStorefrontTryOnSelection(
  curatorSlug: string | null | undefined,
  listingId: string | null | undefined,
): Promise<TryOnSelection | null> {
  const [selection] = await resolveStorefrontTryOnSelections(curatorSlug, [listingId]);
  return selection || null;
}
