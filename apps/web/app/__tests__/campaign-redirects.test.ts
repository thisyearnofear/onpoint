import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";

type Redirect = { source: string; destination: string; permanent: boolean };

describe("campaign redirects", () => {
  it("redirects the short TikTok runway URL to the attributed example-led comment-game landing", async () => {
    const entry = ((await nextConfig.redirects!()) as Redirect[]).find((r) => r.source === "/runway/tiktok");
    expect(entry).toEqual({
      source: "/runway/tiktok",
      destination: "/runway?src=tiktok&camp=breakthefeed&creative=comment-example",
      permanent: false,
    });
  });
});
