"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { captureRunwayAcquisition, readStoredRunwayAcquisition } from "../../lib/utils/runway-acquisition";
import { trackRunwayLanding } from "../../lib/utils/runway-landing";

/** Invisible tab-scoped capture for acquisition params on the Runway landing page. */
export function RunwayAcquisitionCapture() {
  const params = useSearchParams();
  useEffect(() => {
    const acquisition = captureRunwayAcquisition(params) || readStoredRunwayAcquisition();
    trackRunwayLanding(acquisition);
  }, [params]);
  return null;
}
