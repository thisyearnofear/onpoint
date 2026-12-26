"use client";

import { useEffect, useRef } from "react";
import { HACKTHEFASHION_DEMO_GARMENTS } from "../../lib/utils/hackthefashion-demo";
import { storefrontDoor } from "../../lib/utils/get-it";

type Stage = "picker" | "result";

function report(type: "fitting_listing_shown" | "fitting_listing_click", stage: Stage, listingId: string) {
  void fetch("/api/loop/event", {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, meta: { stage, listingId } }),
  }).catch(() => undefined);
}

export function useDemoListingLink(
  stage: Stage,
  enabled: boolean,
  curatorSlug?: string | null,
  listingId?: string | null,
) {
  const garment = enabled
    ? HACKTHEFASHION_DEMO_GARMENTS.find(
        (g) => g.curatorSlug === curatorSlug && g.listingId === listingId,
      )
    : undefined;
  const shown = useRef<string | null>(null);
  const clicked = useRef(false);

  // One opportunity per uninterrupted selection, including under Strict Mode.
  useEffect(() => {
    const key = garment ? `${stage}:${garment.listingId}` : null;
    if (shown.current === key) return;
    shown.current = key;
    clicked.current = false;
    if (garment) report("fitting_listing_shown", stage, garment.listingId);
  }, [garment, stage]);

  if (!garment) return null;
  return {
    href: storefrontDoor(garment).href,
    onClick: () => {
      if (clicked.current) return;
      clicked.current = true;
      report("fitting_listing_click", stage, garment.listingId);
    },
  };
}
