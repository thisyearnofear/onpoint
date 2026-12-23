"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { captureRunwayAcquisition } from "../../lib/utils/runway-acquisition";

/** Invisible tab-scoped capture for acquisition params on the Runway landing page. */
export function RunwayAcquisitionCapture() {
  const params = useSearchParams();
  useEffect(() => {
    captureRunwayAcquisition(params);
  }, [params]);
  return null;
}
