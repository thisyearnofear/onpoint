export const HACKTHEFASHION_DEMO_VALUE = "htf26";

export interface HackTheFashionDemoGarment {
  key: string;
  curatorSlug: "channel3";
  listingId: string;
  note: string;
}

export interface HackTheFashionDemoSample {
  key: string;
  src: string;
  label: string;
}

export const HACKTHEFASHION_DEMO_GARMENTS: HackTheFashionDemoGarment[] = [
  {
    key: "shirt",
    curatorSlug: "channel3",
    listingId: "a5a3c4cc-d672-42df-99c2-b4eb774f4bbb",
    note: "Boden double cloth shirt — clean product image, retail-linked",
  },
  {
    key: "jersey",
    curatorSlug: "channel3",
    listingId: "c114d46c-b4f6-466f-bcfc-45b49d88a656",
    note: "Picture football jersey — patterned garment, retail-linked",
  },
  {
    key: "dress",
    curatorSlug: "channel3",
    listingId: "60e4f7dd-bdba-4c0a-98d6-713c4fef0cb2",
    note: "Akris silk dress — full-length garment, retail-linked",
  },
  {
    key: "hoodie",
    curatorSlug: "channel3",
    listingId: "9bacc700-4332-4f7f-be50-a210a7690284",
    note: "Katin hooded sweatshirt — dark garment, retail-linked",
  },
  {
    key: "jacket",
    curatorSlug: "channel3",
    listingId: "42811725-4f25-4be3-af97-398cb32d7f88",
    note: "Marine Layer bomber — outerwear, retail-linked",
  },
];

// AI-generated synthetic adults (flux-dev via Replicate, 2026-12-25) — no real
// person depicted, no likeness consent required. Provenance: docs/hackthefashion/synthetic-model-provenance.json
export const HACKTHEFASHION_DEMO_SAMPLES: HackTheFashionDemoSample[] = [
  { key: "model-1", src: "/assets/htf26/synth-model-1.jpg", label: "Demo model 1" },
  { key: "model-2", src: "/assets/htf26/synth-model-2.jpg", label: "Demo model 2" },
  { key: "model-3", src: "/assets/htf26/synth-model-3.jpg", label: "Demo model 3" },
];

// available: false — the 2026-12-24 shirt render was retired on 2026-12-25 because the
// original demo photo's provenance (and therefore the depicted person's consent) could not
// be verified. The comparison stays hidden until it is re-rendered against a synthetic
// model; see docs/hackthefashion/synthetic-model-provenance.json. The retired metadata is
// kept here only so the shape typechecks; none of it is displayed while available is false.
export const SAVED_FITTING = {
  available: false,
  garment: demoGarmentForKey("shirt"),
  original: HACKTHEFASHION_DEMO_SAMPLES[0]!.src,
  result: "/assets/htf26/model1-shirt-20261224-clothsy.jpg",
  product: "/assets/htf26/model1-shirt-garment-boden.png",
  upstreamMs: 40326,
  elapsedMs: 40700,
} as const;

export function isHackTheFashionDemo(value: string | null | undefined): boolean {
  return value === HACKTHEFASHION_DEMO_VALUE;
}

export function demoGarmentForKey(value: string | null | undefined): HackTheFashionDemoGarment {
  return (
    HACKTHEFASHION_DEMO_GARMENTS.find((garment) => garment.key === value || garment.listingId === value) ||
    HACKTHEFASHION_DEMO_GARMENTS[0]!
  );
}

export function demoPhotoDataOverride(
  sampleUrl: string,
  origin: string | null | undefined,
): string | undefined {
  if (!origin || !origin.startsWith("https://") || origin.includes("localhost")) return undefined;
  return new URL(sampleUrl, origin).toString();
}
