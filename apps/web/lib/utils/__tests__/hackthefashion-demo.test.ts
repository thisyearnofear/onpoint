import { describe, expect, it } from "vitest";
import {
  HACKTHEFASHION_DEMO_GARMENTS,
  demoGarmentForKey,
  demoPhotoDataOverride,
  isHackTheFashionDemo,
} from "../hackthefashion-demo";

describe("HackTheFashion demo deep link config", () => {
  it("recognizes only the deliberate demo value", () => {
    expect(isHackTheFashionDemo("htf26")).toBe(true);
    expect(isHackTheFashionDemo("true")).toBe(false);
    expect(isHackTheFashionDemo(null)).toBe(false);
  });

  it("maps garment keys to real retail-linked storefront listings", () => {
    for (const garment of HACKTHEFASHION_DEMO_GARMENTS) {
      expect(demoGarmentForKey(garment.key)).toEqual(garment);
      expect(garment.curatorSlug).toBe("channel3");
      expect(garment.listingId).toMatch(/^[0-9a-f-]{36}$/);
    }
    expect(demoGarmentForKey("jacket").listingId).toBe("42811725-4f25-4be3-af97-398cb32d7f88");
  });

  it("falls back to the default garment for absent or unknown garment keys", () => {
    expect(demoGarmentForKey(null)).toEqual(HACKTHEFASHION_DEMO_GARMENTS[0]);
    expect(demoGarmentForKey("not-a-demo-garment")).toEqual(HACKTHEFASHION_DEMO_GARMENTS[0]);
  });

  it("uses a public sample URL only on a production HTTPS origin", () => {
    expect(demoPhotoDataOverride("/assets/htf26/synth-model-1.jpg", "https://onpoint.trustfall.xyz")).toBe(
      "https://onpoint.trustfall.xyz/assets/htf26/synth-model-1.jpg",
    );
    expect(demoPhotoDataOverride("/assets/htf26/synth-model-1.jpg", "http://localhost:3000")).toBeUndefined();
    expect(demoPhotoDataOverride("/assets/htf26/synth-model-1.jpg", "https://localhost:3000")).toBeUndefined();
    expect(demoPhotoDataOverride("/assets/htf26/synth-model-1.jpg", null)).toBeUndefined();
  });
});
