"use client";

import React, { useState, useCallback } from "react";
import { Button } from "@repo/ui/button";
import { Camera, ChevronDown, Palette, Ruler, ShieldCheck, Sparkles, Wand2, Gift } from "lucide-react";
import dynamic from "next/dynamic";
// framer-motion removed — using CSS transitions instead
import { useVirtualTryOn } from "@repo/ai-client";
import { getAttributionFields } from "../lib/utils/share-attribution";
import { useAIVirtualTryOnEnhancement } from "@repo/ai-client";
import { useReplicateVirtualTryOn } from "@repo/ai-client";
import { imageFileToDataUrl } from "@repo/ai-client";
import type { StylistPersona } from "@repo/ai-client";
import type { QualityCheckResult } from "./VirtualTryOn/usePhotoQualityCheck";

import { FREE_PERSONAS, PREMIUM_PERSONAS, isPersonaUnlocked, getPersonaConfig, getPersonaUnlockHint, canPayWithG, getGSessionCost } from "../lib/utils/persona-config";
import { usePremiumStatus } from "../hooks/use-premium-status";
import { useUserPreferences } from "../hooks/useUserPreferences";
import { useMissionState } from "../hooks/use-mission-state";
import { useGStreak } from "../lib/hooks/use-g-streak";
import { useGSessionPayment } from "../lib/hooks/use-g-session-payment";
import { SafeImage } from "./SafeImage";
import { Busy, ErrorState, Spinner, StagedWait } from "./state";
import { CANVAS_ITEMS } from "@onpoint/shared-types";
import type { TryOnSelection } from "../lib/utils/try-on-selection";
import { selectedStorefrontListing } from "../lib/utils/try-on-selection";
import { isHackTheFashionDemo, HACKTHEFASHION_DEMO_SAMPLES } from "../lib/utils/hackthefashion-demo";
import {
  trackTryOnGarmentSelected,
  trackVirtualTryOnProviderError,
  trackVirtualTryOnProviderOutcome,
  trackDeepLinkPersonaSelected,
  trackDeepLinkPersonaOutcome,
} from "../lib/utils/analytics";

import {
  PhotoUpload,
  AnalysisResults,
  GarmentPicker,
  PersonalityCard,
  CritiqueResult,
  TryOnResult,
} from "./VirtualTryOn/index";
import {
  BodyCustomizer,
  bodyProfileToDescription,
  DEFAULT_BODY_PROFILE,
  type BodyProfile,
} from "./VirtualTryOn/BodyCustomizer";

const LiveStylistView = dynamic(
  () => import("./VirtualTryOn/LiveStylistView").then((m) => ({ default: m.LiveStylistView })),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center min-h-[400px] bg-muted border border-border">
        <Busy label="Loading live stylist" className="text-xs font-mono tracking-wider" />
      </div>
    ),
  },
);

function getProviderLabel(enhancement?: {
  provider?: string;
  imageConditioned?: boolean;
} | null) {
  if (enhancement?.imageConditioned || enhancement?.provider === "replicate-idm-vton") {
    return "Image-conditioned try-on";
  }
  if (enhancement?.provider || enhancement) {
    return "AI generated visualization";
  }
  return "Analysis only";
}

// Stages light up on a timer — the upstream gives no progress signal, so the
// beats are paced to what actually happens (fast resize, slower vision read).
const SCAN_STAGES = [
  { at: 0, label: "Secure resize", detail: "Keeping upload lean", icon: ShieldCheck },
  { at: 8, label: "Color read", detail: "Finding palette cues", icon: Palette },
  { at: 18, label: "Fit map", detail: "Checking proportion", icon: Ruler },
  { at: 30, label: "Stylist brief", detail: "Preparing recommendations", icon: Wand2 },
];

// One line every ~8s while the model works — honest notes and styling tips so
// a 60s generation doesn't feel like a dead screen.
const WAIT_LINES = [
  "Big vision models take their time — a good read isn't instant.",
  "Your photo is read once and discarded. Nothing is stored.",
  "Window light is the biggest fit-read upgrade there is.",
  "Full-body frames read proportion best; cropped selfies read style only.",
  "Stand relaxed — posed stiffness skews the fit read.",
  "Your fit profile powers try-on, styling, and the curator brief.",
  "Tip: a plain background makes the silhouette easier to read.",
  "Everything here feeds one goal: clothes that actually fit.",
];

function StyleScanLoadingCard({
  previewUrl,
  isPreparingPhoto,
}: {
  previewUrl: string;
  isPreparingPhoto: boolean;
}) {
  return (
    <StagedWait
      title={isPreparingPhoto ? "Optimizing your photo" : "Building your fit profile"}
      media={
        <SafeImage
          sources={[previewUrl]}
          alt=""
          fill
          unoptimized
          className="object-cover"
        />
      }
      stages={SCAN_STAGES}
      lines={WAIT_LINES}
      stageIndex={isPreparingPhoto ? 0 : undefined}
      progress={isPreparingPhoto ? 8 : undefined}
    />
  );
}

interface VirtualTryOnProps {
  selectedTryOnItem?: TryOnSelection | null;
  /** Persona deep-linked from storefront AI second opinion cards. */
  initialPersona?: StylistPersona;
  /** Curator slug the persona was picked from (for display). */
  initialCuratorSlug?: string;
  demoMode?: boolean;
  demoGarments?: TryOnSelection[];
}

type SelectableGarment = TryOnSelection & {
  selectionKey: string;
};

const BODY_TYPE_CATEGORY_MAP: Record<string, string> = {
  athletic: "Shirts",
  hourglass: "Dresses",
  pear: "Dresses",
  apple: "Outerwear",
  rectangle: "Pants",
  "inverted triangle": "Pants",
  petite: "Dresses",
  tall: "Pants",
};

function getRecommendedCategory(bodyType: string): string {
  const lower = bodyType.toLowerCase();
  for (const [key, category] of Object.entries(BODY_TYPE_CATEGORY_MAP)) {
    if (lower.includes(key)) return category;
  }
  return "";
}

/**
 * Banner shown when the user arrives from a storefront AI second-opinion card.
 * Displays the persona name and the curator that recommended them.
 */
function PersonaDeepLinkBanner({
  persona,
  curatorSlug,
  shouldDismiss,
}: {
  persona: StylistPersona;
  curatorSlug?: string;
  shouldDismiss?: boolean;
}) {
  const config = getPersonaConfig(persona);
  const [phase, setPhase] = React.useState<"visible" | "exiting" | "hidden">("visible");

  // When parent signals dismissal (critique arrived), start exit animation
  React.useEffect(() => {
    if (shouldDismiss && phase === "visible") {
      setPhase("exiting");
    }
  }, [shouldDismiss, phase]);

  // When exit animation ends, fully unmount
  const handleAnimationEnd = React.useCallback(() => {
    if (phase === "exiting") setPhase("hidden");
  }, [phase]);

  if (phase === "hidden") return null;

  return (
    <div
      className={`mb-4 flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 ${
        phase === "exiting" ? "animate-fade-slide-out" : "animate-fade-slide-in"
      }`}
      onAnimationEnd={handleAnimationEnd}
    >
      <div
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${config.bg}`}
      >
        <Sparkles className={`h-4 w-4 ${config.lightColor}`} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold">
          <span className={config.lightColor}>{config.characterName}</span>
          {curatorSlug ? (
            <> picked for you by <span className="font-bold capitalize">{curatorSlug}</span></>
          ) : (
            <> pre-selected for your session</>
          )}
        </p>
        <p className="text-xs text-muted-foreground">
          Upload a photo and {config.characterName.split(" ")[0]} will give their take automatically.
        </p>
      </div>
      <button
        onClick={() => setPhase("exiting")}
        className="shrink-0 text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        Dismiss
      </button>
    </div>
  );
}

export function VirtualTryOn({
  selectedTryOnItem,
  initialPersona,
  initialCuratorSlug,
  demoMode = false,
  demoGarments = [],
}: VirtualTryOnProps) {
  // Core state
  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [showPersonalitySelection, setShowPersonalitySelection] = useState(false);
  const [selectedPersona, setSelectedPersona] = useState<StylistPersona | null>(null);
  const [critiqueResult, setCritiqueResult] = useState<{ persona: StylistPersona; critique: string } | null>(null);
  const [showLiveStylist, setShowLiveStylist] = useState(() => !demoMode); // Default to live AR
  const [qualityWarning, setQualityWarning] = useState<string | null>(null);
  const [selectedPhotoData, setSelectedPhotoData] = useState<string | null>(null);
  const [renderPhotoData, setRenderPhotoData] = useState<string | null>(null);
  const [tryOnConsent, setTryOnConsent] = useState(false);
  const [selectedGarmentKey, setSelectedGarmentKey] = useState<string | null>(null);
  // The supplied demo sample auto-loads once per mount — after "Change" the
  // next photo is an explicit choice, never another silent auto-load.
  const [autoSample, setAutoSample] = useState(true);
  const [photoPrepStatus, setPhotoPrepStatus] = useState<"idle" | "optimizing">("idle");
  const [photoPrepError, setPhotoPrepError] = useState<string | null>(null);
  const [selfieMode, setSelfieMode] = useState(false);
  const [bodyProfile, setBodyProfile] = useState<BodyProfile>(DEFAULT_BODY_PROFILE);
  const effectiveSelfieMode = demoMode ? false : selfieMode;

  const { isPremium, loading: premiumLoading } = usePremiumStatus();
  const { preferences } = useUserPreferences();
  const { missionState } = useMissionState();
  const { earnedBadges: streakBadges } = useGStreak();
  const gPayment = useGSessionPayment();
  const [gPaymentPersona, setGPaymentPersona] = useState<StylistPersona | null>(null);

  // Merge streak-earned badges into the unlock check so personas unlocked
  // via the G$ streak show as available (positive-only, permanent).
  const mergedBadges = [
    ...(missionState?.badges ?? []),
    ...streakBadges,
  ];
  const mergedUserState = missionState
    ? { xp: missionState.totalXp, badges: mergedBadges }
    : streakBadges.length > 0
      ? { xp: 0, badges: mergedBadges }
      : undefined;

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const showUploadMode = () => {
      const params = new URLSearchParams(window.location.search);
      const savedMode = window.localStorage.getItem("onpoint-tryon-mode");
      if (
        params.get("mode") !== "upload" &&
        savedMode !== "upload" &&
        !isHackTheFashionDemo(params.get("demo"))
      ) {
        return;
      }
      setShowLiveStylist(false);
      window.localStorage.removeItem("onpoint-tryon-mode");
      params.delete("mode");
      const nextQuery = params.toString();
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}`,
      );
    };

    showUploadMode();
    window.addEventListener("onpoint-tryon-upload-mode", showUploadMode);
    return () => {
      window.removeEventListener("onpoint-tryon-upload-mode", showUploadMode);
    };
  }, []);

  // Hooks
  const {
    analysis,
    loading,
    error,
    analyzePhoto,
    clearAnalysis,
    clearError,
  } = useVirtualTryOn();

  const {
    enhancement,
    loading: tryOnLoading,
    error: tryOnError,
    enhanceTryOn,
    clearEnhancement,
    clearError: clearTryOnError,
  } = useAIVirtualTryOnEnhancement();

  const {
    loading: critiqueLoading,
    getPersonalityCritique,
    clearError: clearCritiqueError,
  } = useReplicateVirtualTryOn();

  const catalogGarments = React.useMemo<SelectableGarment[]>(
    () =>
      CANVAS_ITEMS.map((item) => ({
        id: item.id,
        selectionKey: `catalog:${item.id}`,
        name: item.name,
        description: item.description,
        price: item.price,
        category: item.category,
        imageUrl: item.productSrc || item.cover,
        source: "catalog",
      })),
    [],
  );
  const externalGarments = React.useMemo<SelectableGarment[]>(() => {
    const selections = demoMode && demoGarments.length > 0
      ? demoGarments
      : selectedTryOnItem
        ? [selectedTryOnItem]
        : [];
    const seen = new Set<string>();
    return selections
      .filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
      .map((item) => ({
        ...item,
        selectionKey: `external:${item.id}`,
      }));
  }, [demoMode, demoGarments, selectedTryOnItem]);
  const garmentOptions = React.useMemo(
    () => {
      if (demoMode) return externalGarments.length > 0 ? externalGarments : catalogGarments;
      return externalGarments.length > 0 ? [...externalGarments, ...catalogGarments] : catalogGarments;
    },
    [catalogGarments, demoMode, externalGarments],
  );


  React.useEffect(() => {
    if (!selectedTryOnItem) return;
    const key = `external:${selectedTryOnItem.id}`;
    setSelectedGarmentKey(key);
    trackTryOnGarmentSelected({
      garmentId: selectedTryOnItem.id,
      garmentSource: selectedTryOnItem.source,
      garmentCategory: selectedTryOnItem.category,
      hasImage: Boolean(selectedTryOnItem.imageUrl),
      method: "deep_link",
    });
  }, [selectedTryOnItem]);

  // Intelligent garment pre-selection — picks garment based on body type
  React.useEffect(() => {
    if (!analysis || selectedGarmentKey) return;
    const recommendedCategory = getRecommendedCategory(analysis.bodyType || "");
    let garmentToSelect = garmentOptions[0];
    if (recommendedCategory) {
      const match = garmentOptions.find((g) => g.category === recommendedCategory);
      if (match) garmentToSelect = match;
    }
    if (garmentToSelect) {
      setSelectedGarmentKey(garmentToSelect.selectionKey);
    }
  }, [analysis]);

  // Handlers
  const handlePhotoSelect = useCallback(async (
    file: File,
    qualityResult: QualityCheckResult,
    options?: { tryOnConsent: boolean; photoDataOverride?: string },
  ) => {
    setPhotoPrepError(null);
    setSelectedPhoto(file);
    setTryOnConsent(options?.tryOnConsent === true);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    setPhotoPrepStatus("optimizing");

    try {
      let photoData: string;
      try {
        photoData = await imageFileToDataUrl(file);
      } catch (cause) {
        if (!demoMode) throw cause;
        // Demo: the prep failed before anything was sent — roll back to the
        // picker so the consent/sample choice stays explicit.
        URL.revokeObjectURL(url);
        setSelectedPhoto(null);
        setPreviewUrl(null);
        setTryOnConsent(false);
        setAutoSample(false);
        setPhotoPrepError(
          "Nothing was sent. Choose a different file or a supplied sample.",
        );
        return;
      }
      setSelectedPhotoData(photoData);
      setRenderPhotoData(options?.photoDataOverride || photoData);

      if (demoMode) {
        setQualityWarning(null);
        return;
      }

      // Selfie mode: skip full-body quality check and auto-analysis.
      // The body profile comes from user selections, not photo analysis.
      if (effectiveSelfieMode) {
        setQualityWarning(null);
        return;
      }

      if (qualityResult.failCount > 0 || qualityResult.warnCount >= 2) {
        setQualityWarning("Photo quality may reduce accuracy. You can still analyze it, but a clearer full-body photo will produce better ratings.");
        return;
      }

      setQualityWarning(null);
      // Auto-analyze on upload
      await analyzePhoto(file, preferences);
    } finally {
      setPhotoPrepStatus("idle");
    }
  }, [analyzePhoto, demoMode, effectiveSelfieMode, preferences]);

  const handleAnalyzeAnyway = useCallback(async () => {
    if (!selectedPhoto) return;
    setPhotoPrepStatus("optimizing");
    setQualityWarning(null);
    try {
      await analyzePhoto(selectedPhoto, preferences);
    } finally {
      setPhotoPrepStatus("idle");
    }
  }, [analyzePhoto, preferences, selectedPhoto]);

  const handlePersonaSelect = useCallback(async (persona: StylistPersona) => {
    if (!selectedPhoto) return;
    // If already unlocked (XP/badge/Pro/streak), proceed directly.
    if (isPersonaUnlocked(persona, isPremium, mergedUserState)) {
      setSelectedPersona(persona);
      setShowPersonalitySelection(false);
      try {
        const critique = await getPersonalityCritique(selectedPhoto, persona, 'real');
        if (critique) {
          setCritiqueResult({ persona, critique });
        }
      } catch (err) {
        console.error("Error getting persona critique:", err);
      }
      return;
    }
    // If locked but G$-payable, open the per-session G$ payment confirm.
    if (canPayWithG(persona)) {
      setGPaymentPersona(persona);
    }
  }, [selectedPhoto, getPersonalityCritique, isPremium, mergedUserState]);

  // Run the premium session after a G$ payment confirms on-chain.
  const runPaidSession = useCallback(async (persona: StylistPersona) => {
    if (!selectedPhoto) return;
    setSelectedPersona(persona);
    setShowPersonalitySelection(false);
    setGPaymentPersona(null);
    try {
      const critique = await getPersonalityCritique(selectedPhoto, persona, 'real');
      if (critique) {
        setCritiqueResult({ persona, critique });
      }
    } catch (err) {
      console.error("Error getting paid persona critique:", err);
    }
  }, [selectedPhoto, getPersonalityCritique]);

  // When the G$ transfer confirms, proceed with the paid session.
  React.useEffect(() => {
    if (gPayment.isConfirmed && gPaymentPersona) {
      runPaidSession(gPaymentPersona);
      gPayment.reset();
    }
  }, [gPayment.isConfirmed, gPaymentPersona, runPaidSession, gPayment]);

  // Auto-select persona from deep-link after analysis completes
  const hasAutoSelectedPersona = React.useRef(false);
  const deepLinkSelectTimeRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (
      initialPersona &&
      analysis &&
      !critiqueResult &&
      !selectedPersona &&
      !hasAutoSelectedPersona.current
    ) {
      hasAutoSelectedPersona.current = true;
      deepLinkSelectTimeRef.current = Date.now();
      trackDeepLinkPersonaSelected({
        persona: initialPersona,
        curatorSlug: initialCuratorSlug,
        listingId: selectedTryOnItem?.id,
      });
      handlePersonaSelect(initialPersona);
    }
  }, [initialPersona, analysis, critiqueResult, selectedPersona, handlePersonaSelect, initialCuratorSlug, selectedTryOnItem, mergedUserState, isPremium]);

  // Track deep-link persona outcome when critique completes
  React.useEffect(() => {
    if (initialPersona && critiqueResult && deepLinkSelectTimeRef.current) {
      trackDeepLinkPersonaOutcome({
        persona: initialPersona,
        curatorSlug: initialCuratorSlug,
        completed: true,
        durationMs: Date.now() - deepLinkSelectTimeRef.current,
      });
    }
  }, [initialPersona, critiqueResult, initialCuratorSlug]);

  const handleShopRecommendations = useCallback(async () => {
    if (!analysis) return;

    if (typeof window !== 'undefined') {
      const takeaways = analysis.styleAdjustments || [];
      const topics = analysis.fitRecommendations.length > 0
        ? analysis.fitRecommendations.slice(0, 4)
        : (analysis.personalization || []).slice(0, 4);

      // Create a small thumbnail for the shop page
      let thumbnail = '';
      try {
        const img = new Image();
        img.src = selectedPhotoData || previewUrl || '';
        await new Promise<void>((resolve) => {
          if (img.complete) { resolve(); return; }
          img.onload = () => resolve();
          img.onerror = () => resolve();
        });
        if (img.naturalWidth > 0) {
          const canvas = document.createElement('canvas');
          const size = 100;
          const ratio = img.naturalWidth / img.naturalHeight;
          canvas.width = ratio >= 1 ? size : Math.round(size * ratio);
          canvas.height = ratio >= 1 ? Math.round(size / ratio) : size;
          canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
          thumbnail = canvas.toDataURL('image/jpeg', 0.6);
        }
      } catch { /* non-fatal */ }

      sessionStorage.setItem('stylistAnalysis', JSON.stringify({
        bodyType: analysis.bodyType,
        measurements: analysis.measurements,
        styleRecommendations: takeaways,
        personalization: analysis.personalization,
        userPhoto: thumbnail,
        curationContext: {
          score: analysis.score || 5,
          takeaways,
          topics,
          persona: selectedPersona || undefined,
        },
      }));
      window.location.href = '/shop';
    }
  }, [analysis, previewUrl, selectedPersona, selectedPhotoData]);

  const handleReset = useCallback(() => {
    // Track abandoned deep-link persona sessions
    if (initialPersona && hasAutoSelectedPersona.current && !critiqueResult && deepLinkSelectTimeRef.current) {
      trackDeepLinkPersonaOutcome({
        persona: initialPersona,
        curatorSlug: initialCuratorSlug,
        completed: false,
        durationMs: Date.now() - deepLinkSelectTimeRef.current,
      });
      deepLinkSelectTimeRef.current = null;
    }
    setSelectedPhoto(null);
    setPreviewUrl(null);
    setSelectedPhotoData(null);
    setRenderPhotoData(null);
    setTryOnConsent(false);
    setAutoSample(false);
    setPhotoPrepError(null);
    setShowPersonalitySelection(false);
    setSelectedPersona(null);
    setCritiqueResult(null);
    setQualityWarning(null);
    setPhotoPrepStatus("idle");
    clearAnalysis();
    clearError();
    clearCritiqueError();
    clearEnhancement();
    clearTryOnError();
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
  }, [
    initialPersona,
    initialCuratorSlug,
    critiqueResult,
    clearAnalysis,
    clearError,
    clearCritiqueError,
    clearEnhancement,
    clearTryOnError,
    previewUrl,
  ]);

  // Derived state
  const canShowAnalysis = Boolean(analysis && !critiqueResult && !showPersonalitySelection);
  const canShowPersonaSelection = Boolean(analysis && showPersonalitySelection && !critiqueResult);
  const personDescription = demoMode
    ? "Adult full-body photo supplied for virtual try-on. Preserve the person's face, pose, body shape, skin tone, and proportions while rendering the selected garment."
    : effectiveSelfieMode
      ? bodyProfileToDescription(bodyProfile)
      : [
          `Body type: ${analysis?.bodyType || "unknown"}`,
          ...(analysis?.currentLook || []),
          ...(analysis?.fitRecommendations || []),
          ...(analysis?.styleAdjustments || []),
        ].join("\n");
  const selectedGarment =
    garmentOptions.find((item) => item.selectionKey === selectedGarmentKey) || null;
  const isPreparingPhoto = photoPrepStatus === "optimizing";
  const isBusy = loading || tryOnLoading || isPreparingPhoto;
  const selectGarment = useCallback(
    (item: SelectableGarment, method: "carousel" | "change_garment" = "carousel") => {
      setSelectedGarmentKey(item.selectionKey);
      clearEnhancement();
      trackTryOnGarmentSelected({
        garmentId: item.id,
        garmentSource: item.source,
        garmentCategory: item.category,
        hasImage: Boolean(item.imageUrl),
        method,
      });
    },
    [clearEnhancement],
  );
  const tryOnItems = React.useMemo(
    () =>
      selectedGarment
        ? [
            {
              name: selectedGarment.name,
              description: selectedGarment.description,
              imageUrl: selectedGarment.imageUrl,
            },
          ]
        : [],
    [selectedGarment],
  );
  const handleGenerateTryOn = useCallback(() => {
    if (!selectedGarment) return;
    if (demoMode && (!tryOnConsent || !renderPhotoData || tryOnLoading || isPreparingPhoto)) return;
    return enhanceTryOn(
      tryOnItems,
      renderPhotoData || undefined,
      personDescription,
      preferences,
      {
        ...getAttributionFields(),
        tryOnConsent,
      },
    );
  }, [
    demoMode,
    enhanceTryOn,
    isPreparingPhoto,
    personDescription,
    preferences,
    selectedGarment,
    renderPhotoData,
    tryOnConsent,
    tryOnLoading,
    tryOnItems,
  ]);
  const tryOnResult = enhancement?.generatedImage
    ? {
        id: "upload-tryon-result",
        image: enhancement.generatedImage,
        description: demoMode
          ? "Garment visualization rendered on the selected photo."
          : "AI-generated outfit visualization based on your uploaded photo analysis.",
        stylingTips: enhancement.stylingTips,
        structuredTips: enhancement.structuredTips,
        providerLabel:
          demoMode && enhancement.provider === "clothsy-ai"
            ? "Clothsy image-conditioned garment render"
            : getProviderLabel(enhancement),
        provider: enhancement.provider,
        latencyMs: enhancement.latencyMs,
        cached: enhancement.cached,
        fallbackReason: enhancement.fallbackReason,
      }
    : null;

  // In selfie mode, skip analysis — user builds their body profile manually.
  // Show garment picker as soon as a photo is uploaded.
  const canShowSelfieTryOn = Boolean(effectiveSelfieMode && !demoMode && selectedPhoto && !tryOnResult && !tryOnLoading && !critiqueResult);
  const canShowDemoTryOn = Boolean(demoMode && selectedPhoto && !tryOnResult && !tryOnLoading && !critiqueResult && !isPreparingPhoto && renderPhotoData && tryOnConsent);

  // Digital→physical funnel: fetch similar physical items when try-on
  // is initiated from a digital listing (via ?from=slug&item=listingId).
  const [similarPhysicalItems, setSimilarPhysicalItems] = React.useState<
    Array<{
      listingId: string;
      curatorSlug: string;
      curatorName: string;
      title: string;
      imageUrl: string | null;
      orderUrl: string;
      storefrontUrl: string;
    }>
  >([]);

  React.useEffect(() => {
    if (!tryOnResult || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const itemId = params.get("item");
    if (!itemId) return;
    let cancelled = false;
    (async () => {
      try {
        const apiBase = process.env.NEXT_PUBLIC_API_BASE || "/api";
        const res = await fetch(`${apiBase}/listings/${encodeURIComponent(itemId)}/similar`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data.similarPhysicalItems?.length > 0) {
          setSimilarPhysicalItems(data.similarPhysicalItems);
        }
      } catch {
        // Silently fail — similar items are a nice-to-have, not critical
      }
    })();
    return () => { cancelled = true; };
  }, [tryOnResult?.id]);
  const outcomeKeyRef = React.useRef<string | null>(null);
  const errorKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!enhancement) return;
    const key = [
      enhancement.provider,
      enhancement.imageConditioned,
      enhancement.fallbackReason,
      enhancement.latencyMs,
      enhancement.generatedImage?.slice(0, 32),
    ].join("|");
    if (outcomeKeyRef.current === key) return;
    outcomeKeyRef.current = key;
    trackVirtualTryOnProviderOutcome({
      provider: enhancement.provider,
      imageConditioned: Boolean(enhancement.imageConditioned),
      fallbackReason: enhancement.fallbackReason,
      latencyMs: enhancement.latencyMs,
      errorClass: enhancement.errorClass,
      garmentSource: selectedGarment?.source,
      garmentCategory: selectedGarment?.category,
      hasPersonImage: Boolean(renderPhotoData),
      hasGarmentImage: Boolean(selectedGarment?.imageUrl),
    });
  }, [enhancement, selectedGarment, renderPhotoData]);

  React.useEffect(() => {
    if (!tryOnError) return;
    const key = `${tryOnError}|${selectedGarment?.id || "none"}`;
    if (errorKeyRef.current === key) return;
    errorKeyRef.current = key;
    trackVirtualTryOnProviderError({
      errorClass: "ClientTryOnError",
      fallbackReason: "request_failed",
      garmentSource: selectedGarment?.source,
      garmentCategory: selectedGarment?.category,
      hasPersonImage: Boolean(renderPhotoData),
      hasGarmentImage: Boolean(selectedGarment?.imageUrl),
    });
  }, [tryOnError, selectedGarment, renderPhotoData]);

  return (
    <section className="py-4">
      <div className="container mx-auto px-4">
        <div className="max-w-6xl mx-auto">
          {/* Mode choice lives inside the tool — the live start screen offers
              "upload a photo instead", and upload mode links back to camera. */}

          {/* Deep-link persona banner — fades out when critique arrives or user dismisses */}
          {initialPersona && (
            <PersonaDeepLinkBanner
              persona={initialPersona}
              curatorSlug={initialCuratorSlug}
              shouldDismiss={Boolean(critiqueResult)}
            />
          )}

          {showLiveStylist ? (
            // Wrap in a viewport-relative box so LiveStylistView's `h-full` root
            // can actually fill (it had no defined height before, collapsing the
            // camera viewport to a sliver between the top ticker and control bar).
            <div className="animate-fade-in h-[min(calc(100dvh-140px),900px)] min-h-[640px]">
              <LiveStylistView
                onBack={() => setShowLiveStylist(false)}
                onSwitchToUpload={() => setShowLiveStylist(false)}
              />
            </div>
          ) : (
            <div className="animate-fade-in max-w-2xl mx-auto space-y-6">
              {!demoMode && (
              <div className="flex items-center justify-between flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowLiveStylist(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Back to live camera
                </button>
                <div className="flex items-center gap-1.5 rounded-full border border-border p-0.5">
                  <button
                    type="button"
                    onClick={() => setSelfieMode(false)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      !selfieMode ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Full body
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelfieMode(true)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      selfieMode ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Selfie
                  </button>
                </div>
              </div>
              )}
                {/* Selfie mode: show body customizer before/after photo upload */}
                {effectiveSelfieMode && (
                  <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-4">
                    <BodyCustomizer
                      profile={bodyProfile}
                      onChange={setBodyProfile}
                    />
                  </div>
                )}

                {photoPrepError && !selectedPhoto && (
                  <ErrorState
                    title="Could not prepare this photo"
                    message={photoPrepError}
                    onDismiss={() => setPhotoPrepError(null)}
                  />
                )}

                {!selectedPhoto && (
                  <PhotoUpload
                    onPhotoSelect={handlePhotoSelect}
                    disabled={loading || isPreparingPhoto}
                    selfieMode={effectiveSelfieMode}
                    demoMode={demoMode}
                    demoSampleSrc={autoSample ? HACKTHEFASHION_DEMO_SAMPLES[0]?.src : undefined}
                  />
                )}

                {selectedPhoto && previewUrl && (
                  <div className="space-y-6">
                  {/* Compact photo thumbnail bar */}
                  <div className={`flex items-center gap-3 rounded-xl border bg-card p-3 transition-colors ${
                    isBusy ? "border-primary/25 shadow-sm shadow-primary/10" : "border-border"
                  }`}>
                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg">
                      <SafeImage
                        sources={[previewUrl]}
                        alt="Your photo"
                        fill
                        unoptimized
                        className="object-cover"
                      />
                      {isBusy && (
                        <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                          <Spinner size="sm" tone="inverse" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <div>
                        <p className="text-xs font-medium">
                          {analysis
                            ? "Analysis complete"
                            : isPreparingPhoto
                              ? "Preparing your photo"
                              : loading
                                ? "OnPoint is styling your profile"
                                : "Photo ready"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {analysis?.bodyType
                            ? `Body type: ${analysis.bodyType}`
                            : isPreparingPhoto
                              ? "Secure resize in progress."
                              : loading
                                ? "Reading silhouette, color, and fit cues."
                                : demoMode
                                  ? "Choose a garment, then request a try-on."
                                  : "Analysis will start automatically."}
                        </p>
                      </div>
                      {(loading || isPreparingPhoto) && (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 text-xs text-primary">
                            <Sparkles className="h-3 w-3" />
                            <span>{isPreparingPhoto ? "Optimizing upload" : "Building your fit profile"}</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                            <div className="h-full w-2/3 rounded-full bg-primary/70 animate-pulse" />
                          </div>
                        </div>
                      )}
                    </div>
                    <button
                      onClick={handleReset}
                      disabled={isBusy}
                      className="shrink-0 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      Change
                    </button>
                  </div>
                  {/* Error Display */}
                  {error && (
                    <ErrorState
                      title="Analysis paused"
                      message={error}
                      onDismiss={clearError}
                    />
                  )}

                  {tryOnError && (
                    <ErrorState
                      title="Try-on render paused"
                      message={tryOnError}
                      onDismiss={clearTryOnError}
                      onRetry={() => {
                        clearTryOnError();
                        void handleGenerateTryOn();
                      }}
                      retryLabel="Retry render"
                    />
                  )}

                  {qualityWarning && selectedPhoto && !analysis && (
                    <ErrorState
                      tone="warning"
                      message={qualityWarning}
                      actions={
                        <>
                          <Button
                            size="sm"
                            onClick={handleAnalyzeAnyway}
                            disabled={loading || isPreparingPhoto}
                          >
                            {isPreparingPhoto ? "Optimizing..." : "Analyze Anyway"}
                          </Button>
                          <Button variant="outline" size="sm" onClick={handleReset}>
                            Choose Better Photo
                          </Button>
                        </>
                      }
                    />
                  )}

                  {/* Branded loading state while photo optimization or analysis runs */}
                  {(loading || isPreparingPhoto) && !analysis && !qualityWarning && (
                    <StyleScanLoadingCard previewUrl={previewUrl} isPreparingPhoto={isPreparingPhoto} />
                  )}

                  {/* Analysis Results */}
                    {(tryOnResult || tryOnLoading) && previewUrl && (
                      <div className="animate-fade-in">
                        <TryOnResult
                          result={
                            tryOnResult || {
                              id: "upload-tryon-loading",
                              image: "",
                              description: demoMode
                                ? "Requesting the garment render — the result may come back live or cached."
                                : "Generating your AI try-on visualization.",
                              providerLabel: selectedPhotoData && selectedGarment?.imageUrl
                                ? "Image-conditioned try-on"
                                : "AI generated visualization",
                            }
                          }
                          loading={tryOnLoading}
                          originalPhotoUrl={previewUrl}
                          onRetry={handleGenerateTryOn}
                          onChangeGarment={() => {
                            clearEnhancement();
                            if (selectedGarment) {
                              trackTryOnGarmentSelected({
                                garmentId: selectedGarment.id,
                                garmentSource: selectedGarment.source,
                                garmentCategory: selectedGarment.category,
                                hasImage: Boolean(selectedGarment.imageUrl),
                                method: "change_garment",
                              });
                            }
                          }}
                          similarPhysicalItems={similarPhysicalItems}
                          sourceListing={selectedStorefrontListing(
                            selectedGarment,
                            selectedTryOnItem,
                            demoMode ? undefined : initialCuratorSlug,
                          )}
                          payPhotoData={selectedPhotoData}
                          demoMode={demoMode}
                        />
                      </div>
                    )}

                    {!tryOnResult && !tryOnLoading && canShowAnalysis && (
                      <div className="animate-fade-in">
                        <AnalysisResults
                          analysis={analysis!}
                          previewUrl={previewUrl}
                          selectedGarment={selectedGarment}
                          onCritiqueModeSelection={() => setShowPersonalitySelection(true)}
                          onShopRecommendations={handleShopRecommendations}
                          onGenerateTryOn={handleGenerateTryOn}
                          tryOnLoading={tryOnLoading}
                          preferences={preferences}
                        />
                        {/* The catalog is the swap drawer, not the page — the
                            issue above is the result; this is how you change
                            the piece. */}
                        <details className="group mt-3 border border-border bg-card">
                          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm font-bold text-foreground [&::-webkit-details-marker]:hidden">
                            Not these pieces? Swap from the catalog
                            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                          </summary>
                          <div className="border-t border-border p-3">
                            <GarmentPicker
                              garmentOptions={garmentOptions}
                              selectedGarmentKey={selectedGarmentKey}
                              onSelectGarment={selectGarment}
                              onGenerateTryOn={handleGenerateTryOn}
                              tryOnLoading={tryOnLoading}
                            />
                          </div>
                        </details>
                      </div>
                    )}

                    {canShowDemoTryOn && (
                      <div className="animate-fade-in">
                        <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-4 mb-4">
                          <div className="flex items-center gap-2 text-sm font-bold mb-1">
                            <Sparkles className="h-4 w-4 text-primary" />
                            Demo fitting room ready
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Choose a garment and open its listing without generating. A try-on is a visual guide, not a size prediction.
                          </p>
                        </div>
                        <GarmentPicker
                          garmentOptions={garmentOptions}
                          selectedGarmentKey={selectedGarmentKey}
                          onSelectGarment={selectGarment}
                          onGenerateTryOn={handleGenerateTryOn}
                          tryOnLoading={tryOnLoading}
                          demoMode={demoMode}
                        />
                      </div>
                    )}

                    {/* Selfie mode: show garment picker directly (no analysis step) */}
                    {canShowSelfieTryOn && (
                      <div className="animate-fade-in">
                        <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-4 mb-4">
                          <div className="flex items-center gap-2 text-sm font-bold mb-1">
                            <Sparkles className="h-4 w-4 text-primary" />
                            Your virtual body is ready
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {bodyProfileToDescription(bodyProfile).split("\n").join(" · ")}
                          </p>
                        </div>
                        <GarmentPicker
                          garmentOptions={garmentOptions}
                          selectedGarmentKey={selectedGarmentKey}
                          onSelectGarment={selectGarment}
                          onGenerateTryOn={handleGenerateTryOn}
                          tryOnLoading={tryOnLoading}
                        />
                      </div>
                    )}

                  {/* Persona Selection */}
                    {canShowPersonaSelection && (
                      <div className="animate-fade-in border border-border bg-card p-6">
                        <h3 className="font-display text-xl tracking-[-0.01em] mb-2">Choose Your Stylist</h3>
                        <p className="text-sm text-muted-foreground mb-6">
                          Pick a persona to get personalized fashion critique
                        </p>
                        
                        {/* Free Personas */}
                        <div className="mb-6">
                          <p className="text-xs font-medium text-muted-foreground mb-3">FREE STYLISTS</p>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {FREE_PERSONAS.map((persona) => (
                              <PersonalityCard
                                key={persona}
                                persona={persona}
                                isSelected={selectedPersona === persona}
                                onSelect={handlePersonaSelect}
                                disabled={loading || critiqueLoading}
                                isLocked={false}
                              />
                            ))}
                          </div>
                        </div>

                        {/* Premium Personas */}
                        <div className="mb-4">
                          <div className="flex items-center justify-between mb-3">
                            <p className="text-xs font-medium text-muted-foreground">PREMIUM STYLISTS</p>
                            {!isPremium && (
                              <span className="text-xs px-2 py-0.5 border border-border text-muted-foreground font-bold">
                                Unlock via XP, badge, G$, or Pro
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {PREMIUM_PERSONAS.map((persona) => {
                              const unlocked = isPersonaUnlocked(persona, isPremium, mergedUserState);
                              const hint = !unlocked ? getPersonaUnlockHint(persona) : null;
                              const gCost = !unlocked ? getGSessionCost(persona) : null;
                              return (
                                <PersonalityCard
                                  key={persona}
                                  persona={persona}
                                  isSelected={selectedPersona === persona}
                                  onSelect={handlePersonaSelect}
                                  disabled={loading || critiqueLoading}
                                  isLocked={!unlocked}
                                  unlockHint={hint || undefined}
                                  gCost={gCost ?? undefined}
                                />
                              );
                            })}
                          </div>
                        </div>

                        {/* G$ per-session payment confirm */}
                        {gPaymentPersona && (
                          <div className="mb-4 p-4 rounded-xl border border-success/30 bg-success/5">
                            <div className="flex items-start gap-3">
                              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 shrink-0">
                                <Gift className="h-4 w-4 text-white" />
                              </div>
                              <div className="flex-1 space-y-1">
                                <p className="text-sm font-bold text-foreground">
                                  Pay {getGSessionCost(gPaymentPersona)?.toLocaleString()} G$ for this session
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  One premium styling session with{" "}
                                  {getPersonaConfig(gPaymentPersona).characterName}. No card needed —
                                  powered by your GoodDollar UBI.
                                </p>
                                {gPayment.error && (
                                  <p className="text-xs text-rose-400 break-words">{gPayment.error}</p>
                                )}
                                {gPayment.isPending && (
                                  <p className="text-xs text-success">Confirm in wallet…</p>
                                )}
                              </div>
                              <div className="flex flex-col gap-1.5">
                                <button
                                  onClick={() => gPayment.payForSession(gPaymentPersona)}
                                  disabled={gPayment.isPending}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 px-3 py-1.5 text-xs font-bold text-white transition-all hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50"
                                >
                                  {gPayment.isPending ? "Confirming…" : "Pay with G$"}
                                </button>
                                <button
                                  onClick={() => {
                                    setGPaymentPersona(null);
                                    gPayment.reset();
                                  }}
                                  disabled={gPayment.isPending}
                                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:bg-muted disabled:opacity-50"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {!isPremium && !premiumLoading && (
                          <div className="mt-4 p-3 rounded-lg bg-gradient-to-r from-primary/10 to-accent/10 border border-primary/20">
                            <p className="text-xs text-muted-foreground mb-2">
                              Unlock premium stylists via XP, badges, daily G$ claims, or OnPoint Premium.
                            </p>
                            <a
                              href="/pricing"
                              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary/80 transition-colors"
                            >
                              Upgrade now <span aria-hidden="true">→</span>
                            </a>
                          </div>
                        )}
                        <div className="flex justify-center mt-4">
                          <Button
                            variant="outline"
                            onClick={() => setShowPersonalitySelection(false)}
                            disabled={loading || critiqueLoading}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}

                  {/* Critique Result */}
                    {critiqueResult && (
                      <div className="animate-fade-in">
                        <CritiqueResult
                          persona={critiqueResult.persona}
                          critique={critiqueResult.critique}
                          mode="real"
                          onBack={() => setCritiqueResult(null)}
                          onTryDifferentMode={() => {
                            setCritiqueResult(null);
                            setShowPersonalitySelection(true);
                          }}
                        />
                        
                        {/* Shop Button after critique */}
                        <div className="mt-4">
                          <Button
                            onClick={handleShopRecommendations}
                            className="w-full bg-gradient-to-r from-primary to-accent"
                            size="lg"
                          >
                            Let Agent Shop for Me
                          </Button>
                        </div>
                      </div>
                    )}

                  {/* Welcome Message removed — upload area is self-explanatory */}
                </div>
                )}
              </div>
            )}
        </div>
      </div>
    </section>
  );
}
