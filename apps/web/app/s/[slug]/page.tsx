import { notFound } from "next/navigation";
import Link from "next/link";
import type { CSSProperties } from "react";
import {
  ArrowLeft,
  Camera,
  MapPin,
  MessageCircle,
  PackageSearch,
  Shirt,
  ShoppingBag,
} from "lucide-react";
import type { CuratorStorefrontResponse } from "@onpoint/shared-types";
import { OnPointLayout } from "../../../components/OnPointLayout";
import { SafeImage } from "../../../components/SafeImage";
import { SaveItemButton } from "@/components/SaveItemButton";
import { RecordSeen } from "@/components/RecentlySeen";
import { CuratorTracker } from "../../../components/CuratorTracker";
import { StorefrontFocusListing } from "../../../components/StorefrontFocusListing";
import { CrossCuratorRecommendations } from "../../../components/CrossCuratorRecommendations";
import { AICuratorSection } from "../../../components/AICuratorSection";
import { StorefrontLooks } from "../../../components/StorefrontLooks";
import { MpesaPaymentPanel } from "./MpesaPaymentPanel";
import { AttributeFilterBar, type AttributeFacets } from "../../../components/StorefrontFilters";
import { CuratorOwnerTools } from "../../../components/Curator/CuratorOwnerTools";
import { TransitionLink } from "../../../components/ViewTransition";
import { getApiBase } from "../../../lib/utils/api-base";
import {
  formatKitType,
  formatMoney,
  getInitials,
  getLowestPrice,
  getTotalStock,
} from "./storefront-helpers";

export const dynamic = "force-dynamic";

async function loadStorefront(slug: string): Promise<CuratorStorefrontResponse | null> {
  const res = await fetch(
    `${getApiBase()}/api/curator/${encodeURIComponent(slug)}/storefront`,
    {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    },
  );

  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Failed to load storefront: ${res.status}`);
  }

  return res.json();
}

function getViewTransitionName(prefix: string, value: string) {
  const safeValue = value.replace(/[^a-zA-Z0-9_-]/g, "-");
  return `${prefix}-${safeValue || "item"}`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const retailCatalog = slug === "channel3";
  const storefront = await loadStorefront(slug).catch(() => null);

  if (!storefront) {
    return {
      title: "Curator not found | OnPoint",
    };
  }

  const verticals = storefront.curator.verticals ?? [];
  const verticalLabel = verticals.length > 0
    ? ` · ${verticals.slice(0, 3).join(", ")}`
    : "";
  const listingLabel = storefront.meta.listingCount > 0
    ? `${storefront.meta.listingCount} live listing${storefront.meta.listingCount !== 1 ? "s" : ""}`
    : "Storefront";

  return {
    title: `${storefront.curator.name} | OnPoint`,
    description: retailCatalog
      ? `${listingLabel} from ${storefront.curator.name}${verticalLabel}. Retail catalog for virtual try-on. Prices, sizes and stock are not verified here.`
      : `${listingLabel} from ${storefront.curator.name}${verticalLabel}. Try on items with AI, then checkout via WhatsApp.`,
  };
}

export default async function CuratorStorefrontPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    editLook?: string;
    item?: string;
    type?: string;
    formality?: string;
    warmth?: string;
  }>;
}) {
  const { slug } = await params;
  const { editLook, item, type, formality, warmth } = await searchParams;
  const retailCatalog = slug === "channel3";
  const storefront = await loadStorefront(slug);

  if (!storefront) {
    notFound();
  }

  const { curator, listings, meta } = storefront;
  // A "Get it" link names the listing it came from. Resolve it against this
  // curator's real inventory — an unknown id gets no banner and no scroll.
  const focusListing = item ? listings.find((l) => l.id === item) : undefined;

  // Attribute facets (?type=&formality=&warmth=) — computed from the full
  // unfiltered set so the filter options don't collapse as you narrow down.
  // Filtering itself mirrors the storefront API's server-side contract.
  const facets: AttributeFacets = { type: [], formality: [], warmth: [] };
  for (const listing of listings) {
    const attrs = listing.attributes;
    if (!attrs) continue;
    for (const key of ["type", "formality", "warmth"] as const) {
      const value = String(attrs[key] || "").toLowerCase();
      if (value && !facets[key].includes(value)) facets[key].push(value);
    }
  }
  for (const key of ["type", "formality", "warmth"] as const) facets[key].sort();

  const wanted: Array<[keyof AttributeFacets, string | undefined]> = [
    ["type", type],
    ["formality", formality],
    ["warmth", warmth],
  ];
  const activeFilters = wanted
    .map(([key, raw]) => [key, String(raw || "").trim().toLowerCase()] as const)
    .filter(([, value]) => value);
  const collectionListings =
    activeFilters.length === 0
      ? listings
      : listings.filter(
          (listing) =>
            listing.attributes &&
            activeFilters.every(
              ([key, value]) =>
                String(listing.attributes?.[key] || "").toLowerCase() === value,
            ),
        );

  const digitalListings = collectionListings.filter((l) => l.digital || l.inventoryType === "digital");
  const physicalListings = collectionListings.filter((l) => !l.digital && l.inventoryType !== "digital");
  const primary = curator.brand?.colors?.primary || "#111827";
  const acc = curator.brand?.colors?.accent || "#e94560";

  // Human curators with platform-provisioned wallets haven't been onboarded yet —
  // show a "Preview" badge so visitors know the curator hasn't claimed their storefront.
  const isPreview =
    curator.type !== "ai" &&
    curator.commerce?.payoutWalletStatus === "platform_custodial";

  // Build listings summary for analytics (slim, no image data)
  const trackerListings = listings.map((l) => ({
    id: l.id,
    club: l.kit?.club || l.title || "Digital",
    kitType: l.kit?.kitType || "design",
    lowestPrice: getLowestPrice(l.sizes),
    checkoutType: meta.checkout,
  }));
  const location = curator.brand?.location;

  return (
    <>
      <CuratorTracker
        slug={slug}
        name={curator.name}
        listingCount={listings.length}
        listings={trackerListings}
      />
      <StorefrontFocusListing listingId={focusListing?.id ?? null} />
      <RecordSeen entry={{ kind: "shop", title: curator.name, href: `/s/${slug}` }} />
      <OnPointLayout>
      <div
        style={
          {
            "--curator-primary": primary,
            "--curator-accent": acc,
          } as CSSProperties
        }
      >
      {/* Back link */}
      <div className="mx-auto max-w-6xl px-4 pt-6">
        <Link
          href="/curators"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Browse all curators
        </Link>
      </div>
      <div className="mx-auto max-w-6xl px-4 pt-6">
        <p className="rounded-xl border border-dashed border-border bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
          {retailCatalog
            ? "Retail catalog for virtual try-on. Prices, sizes and stock are not verified here."
            : "Demo storefront — the payment rails are real; this inventory is studio sample stock, not a live merchant."}
        </p>
      </div>
      <section className="border-b border-border">
        <div className="mx-auto max-w-6xl px-4 py-6 md:py-8">
          <div className="flex items-start gap-4">
            <div
              className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg text-lg font-black text-white"
              data-view-transition="curator-avatar"
              style={{
                background: "var(--curator-primary)",
                viewTransitionName: `curator-avatar-${slug}`,
              }}
            >
              {curator.brand?.logo ? (
                <SafeImage
                  sources={[curator.brand.logo]}
                  alt={`${curator.name} logo`}
                  fill
                  unoptimized
                  className="object-cover"
                />
              ) : (
                curator.name.slice(0, 1).toUpperCase()
              )}
            </div>
            <div className="min-w-0 space-y-3">
              <h1
                className="font-display text-3xl font-semibold tracking-tight md:text-4xl"
                data-view-transition="curator-name"
                style={{ viewTransitionName: `curator-name-${slug}` }}
              >
                {curator.name}
                {isPreview && (
                  <span className="ml-3 inline-flex items-center gap-1.5 align-middle rounded-full border border-warning/30 bg-warning/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-warning">
                    Preview
                  </span>
                )}
              </h1>
              <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
                {retailCatalog
                  ? "Try on a piece or save it to your list."
                  : isPreview
                    ? `A preview of ${curator.name}'s catalog — real stock and pricing, with AI try-on. This curator is in the process of joining OnPoint.`
                    : physicalListings.length > 0
                      ? `Choose a piece, try it on with AI, then confirm the details with ${curator.name}.`
                      : `Try on digital pieces from ${curator.name}, mint what you love, and see where they lead.`}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {curator.verticals.map((vertical) => (
                  <span
                    key={vertical}
                    className="rounded-full border border-border bg-muted px-3 py-1 text-xs font-medium capitalize text-muted-foreground"
                  >
                    {vertical.replaceAll("-", " ")}
                  </span>
                ))}
                {location?.city && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5" />
                    {location.city}
                    {location.landmark ? `, ${location.landmark}` : ""}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ShoppingBag className="h-3.5 w-3.5" />
                  {meta.listingCount} live listings
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Try strip — above the fold, no scrolling required */}
      {listings.length > 0 && (
        <section className="border-b border-border bg-muted/20">
          <div className="mx-auto max-w-6xl px-4 py-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-muted-foreground">
                Quick try
              </h2>
              <a
                href={`/lab?tab=try-on&from=${slug}`}
                className="text-xs font-medium text-primary hover:text-primary/80 transition-colors"
              >
                Try all →
              </a>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1 snap-x">
              {listings.slice(0, 6).map((listing) => {
                const img = listing.imageUrl || null;
                return (
                  <a
                    key={listing.id}
                    href={`/lab?tab=try-on&from=${slug}&item=${listing.id}`}
                    className="group shrink-0 snap-start"
                  >
                    <div className="relative h-24 w-24 overflow-hidden rounded-xl border border-border bg-muted transition-all group-hover:border-primary/40 group-hover:ring-2 group-hover:ring-primary/20">
                      {img ? (
                        <SafeImage sources={[img]} alt={listing.title || "Design"} fill unoptimized className="object-cover transition-transform group-hover:scale-105" />
                      ) : (
                        <div className="flex h-full items-center justify-center">
                          <Camera className="h-6 w-6 text-muted-foreground/30" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                        <Camera className="h-5 w-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                    </div>
                    <p className="mt-1.5 line-clamp-2 w-24 text-xs font-medium text-muted-foreground group-hover:text-foreground transition-colors">
                      {listing.title || "Untitled"}
                    </p>
                  </a>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section id="collection" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-10">
        {/* Curator inventory panel (only visible to the curator themselves) */}
        <CuratorOwnerTools
          curatorSlug={slug}
          curatorName={curator.name}
          whatsapp={curator.channels?.whatsapp}
          linkedAgentAddress={curator.linkedAgentAddress}
          editLookSlug={editLook}
          listings={listings.map((l) => ({
            id: l.id,
            title: l.title || null,
            inventoryType: l.inventoryType || "physical",
            sizes: l.sizes || [],
            kit: l.kit || null,
          }))}
        />

        {focusListing && (
          <div className="mb-5 rounded-lg border border-primary/40 bg-primary/5 px-4 py-3 text-sm">
            You came here for{" "}
            <strong className="font-bold">
              {focusListing.kit?.club || focusListing.title || "this piece"}
            </strong>
            . It is in the collection below{retailCatalog
              ? " — try it on or save it to your list."
              : ", with its live sizes and price."}
          </div>
        )}

        <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-2xl font-black tracking-tight">
              {retailCatalog
                ? "Pick a piece to try or save"
                : "Choose a piece, then decide with confidence"}
            </h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-muted-foreground">
            {retailCatalog
              ? "Retail reference via Channel3. Try a piece on first, or save it to your list — prices, sizes and stock are not verified here."
              : "Every listing shows its live sizes and price. Try it on first, or ask the curator to confirm availability directly."}
          </p>
        </div>
        <AttributeFilterBar
          facets={facets}
          shown={collectionListings.length}
          total={listings.length}
        />
        {listings.length === 0 ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center rounded-lg border border-dashed border-border p-8 text-center">
            <PackageSearch className="h-10 w-10 text-muted-foreground" />
            <h2 className="mt-4 text-xl font-bold">No live listings yet</h2>
            <p className="mt-2 max-w-md text-sm text-muted-foreground">
              This curator has a storefront, but inventory has not been added
              yet. Check back after the next stock update.
            </p>
            {curator.channels?.whatsapp && (
              <a
                href={`https://wa.me/${curator.channels.whatsapp.replace(/^\+/, "")}?text=${encodeURIComponent(`Hi ${curator.name}, I see your OnPoint storefront is live but has no listings yet. You can add inventory by sending a message like "+ arsenal home M 2500 4" with a photo to the OnPoint agent. Let me know if you need help!`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-success px-5 py-3 text-sm font-bold text-white transition-all hover:bg-success active:scale-[0.98]"
              >
                <MessageCircle className="h-4 w-4" />
                Message {curator.name} to add stock
              </a>
            )}
          </div>
        ) : collectionListings.length === 0 ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center rounded-lg border border-dashed border-border p-8 text-center">
            <PackageSearch className="h-10 w-10 text-muted-foreground" />
            <h2 className="mt-4 text-xl font-bold">Nothing matches those filters</h2>
            <p className="mt-2 max-w-md text-sm text-muted-foreground">
              Try widening the piece, vibe, or weight — or clear the filters
              to see the full collection.
            </p>
            <Link
              href={`/s/${slug}`}
              className="mt-5 inline-flex items-center gap-2 rounded-lg border border-border px-5 py-2.5 text-sm font-bold transition-colors hover:border-foreground"
            >
              Clear filters
            </Link>
          </div>
        ) : (
          <>
          {/* Digital designs — try-on only, no sizes/stock/checkout */}
          {digitalListings.length > 0 && (
            <div className="mb-8">
              <div className="mb-4 flex items-center gap-2">
                <h3 className="text-sm font-bold uppercase tracking-[0.18em] text-muted-foreground">
                  {retailCatalog ? "Retail pieces · Try-on only" : "Digital Designs · Try-On Only"}
                </h3>
              </div>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {digitalListings.map((listing) => {
                  const retail = retailCatalog && listing.attributes?.source === "channel3";
                  return (
                  <article
                    key={listing.id}
                    id={`listing-${listing.id}`}
                    data-listing-id={listing.id}
                    data-view-transition="product-card"
                    style={{ viewTransitionName: getViewTransitionName("product-card", listing.id) }}
                    className={`scroll-mt-24 overflow-hidden rounded-lg border border-border ${
                      focusListing?.id === listing.id ? "ring-2 ring-primary" : ""
                    }`}
                  >
                    <div
                      className="relative aspect-[4/3] bg-muted"
                      data-view-transition="product-image"
                      style={{ viewTransitionName: getViewTransitionName("product-image", listing.id) }}
                    >
                      {listing.imageUrl ? (
                        <SafeImage
                          sources={[listing.imageUrl]}
                          alt={listing.title || "Digital design"}
                          fill
                          unoptimized
                          className="object-cover"
                        />
                      ) : (
                        <div
                          className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-white"
                          style={{
                            background:
                              "linear-gradient(135deg, var(--curator-primary), var(--curator-accent))",
                          }}
                        >
                          <Shirt className="h-10 w-10" />
                          <p className="text-sm font-bold">{listing.title || "Digital Design"}</p>
                        </div>
                      )}
                      <div className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-primary/90 px-3 py-1 text-xs font-bold text-primary-foreground shadow-sm">
                        {retail ? "Catalog" : "Digital"}
                      </div>
                    </div>
                    <div className="space-y-3 p-4">
                      <div>
                        <h2
                          className="text-lg font-bold"
                          data-view-transition="product-title"
                          style={{ viewTransitionName: getViewTransitionName("product-title", listing.id) }}
                        >
                          {listing.title || "Digital Design"}
                        </h2>
                        {!retail && listing.tags && listing.tags.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {listing.tags.slice(0, 5).map((tag) => (
                              <span
                                key={tag}
                                className="rounded-md bg-muted/60 px-2 py-0.5 text-xs text-muted-foreground"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <p className="rounded-md bg-info/10 px-3 py-2 text-xs text-info dark:text-violet-300">
                        {retail
                          ? "Retail reference via Channel3. Check size and availability with the retailer before buying."
                          : "AI-generated design. Try it on virtually — no physical item to ship. Agents are matched to similar physical items from human curators after try-on."}
                      </p>
                      <div className="flex gap-2">
                        <a
                          href={`/lab?tab=try-on&from=${encodeURIComponent(slug)}&item=${encodeURIComponent(listing.id)}`}
                          data-analytics-tryon
                          data-listing-id={listing.id}
                          className="inline-flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-90"
                          style={{ background: "var(--curator-primary)" }}
                        >
                          <Camera className="h-4 w-4" />
                          {retail ? "Try on this piece" : "Try on this design"}
                        </a>
                        {retail && (
                          <SaveItemButton
                            item={{
                              listingId: listing.id,
                              curatorSlug: slug,
                              title: listing.title || null,
                              imageUrl: listing.imageUrl || null,
                            }}
                          />
                        )}
                      </div>
                    </div>
                  </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* Physical listings — full commerce flow */}
          {physicalListings.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {physicalListings.map((listing) => {
              const lowestPrice = getLowestPrice(listing.sizes);
              const stock = getTotalStock(listing.sizes);
              const kit = listing.kit;

              return (
                <article
                  key={listing.id}
                  id={`listing-${listing.id}`}
                  data-listing-id={listing.id}
                  data-view-transition="product-card"
                  style={{ viewTransitionName: getViewTransitionName("product-card", listing.id) }}
                  className={`scroll-mt-24 overflow-hidden rounded-lg border border-border ${
                    focusListing?.id === listing.id ? "ring-2 ring-primary" : ""
                  }`}
                >
                  <div
                    className="relative aspect-[4/3] bg-muted"
                    data-view-transition="product-image"
                    style={{ viewTransitionName: getViewTransitionName("product-image", listing.id) }}
                  >
                    {listing.imageUrl ? (
                      <SafeImage
                        sources={[listing.imageUrl]}
                        alt={`${kit?.club ?? "Item"} ${kit?.kitType ?? ""} kit`}
                        fill
                        unoptimized
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-3 bg-muted/60 p-6 text-center">
                        <div className="grid h-16 w-16 place-items-center rounded-full border border-border bg-background text-xl font-black text-muted-foreground">
                          {getInitials(kit?.club ?? "Item")}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-foreground">Curator photo pending</p>
                          <p className="mt-1 text-xs text-muted-foreground">Availability and price are live.</p>
                        </div>
                      </div>
                    )}
                    <div className="absolute left-3 top-3 rounded-full bg-background/90 px-3 py-1 text-xs font-bold shadow-sm">
                      {formatKitType(kit?.kitType ?? "")}
                    </div>
                    {isPreview && listing.imageUrl && (
                      <div className="absolute bottom-3 right-3 rounded-full bg-background/80 px-2 py-0.5 text-xs font-medium text-muted-foreground backdrop-blur">
                        Concept image
                      </div>
                    )}
                  </div>

                  <div className="space-y-4 p-4">
                    <div>
                      <h2
                        className="text-lg font-bold"
                        data-view-transition="product-title"
                        style={{ viewTransitionName: getViewTransitionName("product-title", listing.id) }}
                      >
                        {kit?.club ?? "Item"}
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        {kit?.season ?? ""} season
                      </p>
                      {(() => {
                        const attrLine = [
                          listing.attributes?.type,
                          listing.attributes?.formality,
                          listing.attributes?.warmth,
                        ]
                          .filter(Boolean)
                          .join(" · ");
                        return attrLine ? (
                          <p className="text-xs capitalize text-muted-foreground/70">
                            {attrLine}
                          </p>
                        ) : null;
                      })()}
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">From</span>
                      <span className="text-base font-bold text-foreground">
                        {lowestPrice ? formatMoney(lowestPrice) : "Ask"}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {listing.sizes.map((size) => (
                        <span
                          key={`${listing.id}-${size.size}`}
                          className="rounded-md border border-border px-2 py-1 text-sm font-medium"
                        >
                          {size.size} · {size.stock}
                          {size.printingAvailable ? " · print" : ""}
                        </span>
                      ))}
                    </div>

                    {listing.sizes.some((size) => size.printingAvailable) && (
                      <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                        Plain or printed available. Add name and number in the curator message.
                      </p>
                    )}

                    <MpesaPaymentPanel
                      curatorSlug={curator.slug}
                      curatorName={curator.name}
                      listingId={listing.id}
                      itemName={`${kit?.club ?? "Item"} ${formatKitType(kit?.kitType ?? "")} kit`}
                      sizes={listing.sizes}
                      mpesaNumber={curator.commerce?.mpesaNumber || curator.channels?.whatsapp}
                      checkoutType={curator.commerce?.checkout}
                      checkoutUrl={listing.checkoutUrl}
                    />

                    <div className="flex gap-2">
                      <a
                        href={`/lab?tab=try-on&from=${encodeURIComponent(slug)}&item=${encodeURIComponent(listing.id)}`}
                        data-analytics-tryon
                        data-listing-id={listing.id}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-md border-2 px-4 py-3 text-sm font-bold transition-all hover:opacity-80 active:scale-[0.98]"
                        style={{ borderColor: "var(--curator-accent)", color: "var(--curator-accent)" }}
                      >
                        <Camera className="h-4 w-4" />
                        Try with AI
                      </a>
                      <SaveItemButton
                        item={{
                          listingId: listing.id,
                          curatorSlug: slug,
                          title: listing.title || `${kit?.club ?? "Item"} ${formatKitType(kit?.kitType ?? "")}`.trim(),
                          imageUrl: listing.imageUrl || null,
                        }}
                      />
                      {listing.checkoutUrl ? (
                        <a
                          href={listing.checkoutUrl}
                          data-analytics-buy
                          data-listing-id={listing.id}
                          className="inline-flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-bold text-white transition-opacity hover:opacity-90"
                          style={{ background: "var(--curator-primary)" }}
                        >
                          Ask {curator.name}
                          <MessageCircle className="h-4 w-4" />
                        </a>
                      ) : (
                        <button
                          disabled
                          className="flex-1 rounded-md bg-muted px-4 py-3 text-sm font-bold text-muted-foreground"
                        >
                          Unavailable
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-muted-foreground">
                      {stock > 0 ? `${stock} in stock` : "Confirm stock before paying"}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
          )}
          </>
        )}
      </section>

      {/* AI Curator second opinions */}
      {curator.type === "human" && (
        <section className="border-t border-border bg-muted/10">
          <div className="mx-auto max-w-6xl px-4 py-10">
            <AICuratorSection
              curatorName={curator.name}
              curatorSlug={slug}
              verticals={curator.verticals}
              listingId={listings[0]?.id}
            />
          </div>
        </section>
      )}

      {/* Cross-curator AI recommendations */}
      <section className="border-t border-border bg-muted/10">
        <div className="mx-auto max-w-6xl px-4 py-10">
          <CrossCuratorRecommendations sourceCuratorSlug={slug} limit={6} />
        </div>
      </section>

      {/* Styled looks featuring this curator's items */}
      <section className="border-t border-border">
        <div className="mx-auto max-w-6xl px-4 py-10">
          <StorefrontLooks curatorSlug={slug} />
        </div>
      </section>

      {/* Browse all curators */}
      <section className="border-t border-border">
        <div className="mx-auto max-w-6xl px-4 py-6 text-center">
          <TransitionLink
            href="/curators"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Browse all curators
            <ArrowLeft className="h-3.5 w-3.5 rotate-180" />
          </TransitionLink>
        </div>
      </section>
      </div>

      {/* Sticky action bar — the one checkout door */}
      {curator.channels?.whatsapp && (
        <div className="sticky bottom-0 z-40 border-t border-border/60 bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
          <a
            href={`https://wa.me/${curator.channels.whatsapp.replace(/^\+/, "")}`}
            className="mx-auto flex w-full max-w-6xl items-center justify-center gap-2 rounded-full py-3.5 text-sm font-bold text-white transition-opacity hover:opacity-90"
            style={{ background: "var(--curator-accent)" }}
          >
            <MessageCircle className="h-4 w-4" />
            Chat with {curator.name}
          </a>
        </div>
      )}
      </OnPointLayout>
    </>
  );
}
