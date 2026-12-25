"use client";

import React from "react";
import { motion } from "framer-motion";
import { ArrowLeft, Camera } from "lucide-react";
import { VirtualTryOn } from "../VirtualTryOn";
import { SavedFitting } from "../VirtualTryOn/SavedFitting";
import { ErrorState } from "../state";
import type { StylistPersona } from "@repo/ai-client";
import type { TryOnSelection } from "../../lib/utils/try-on-selection";
import {
  consumePendingTryOnSelection,
  resolveStorefrontTryOnSelection,
  resolveStorefrontTryOnSelections,
  resolveTryOnSelection,
} from "../../lib/utils/try-on-selection";
import { describeDeepLinkSource, resolveDeepLinkSource } from "../../lib/utils/deep-link-source";
import { HACKTHEFASHION_DEMO_GARMENTS, SAVED_FITTING } from "../../lib/utils/hackthefashion-demo";

interface TryOnPanelProps {
  deepLinkFrom?: string;
  deepLinkItem?: string;
  deepLinkPersona?: string;
  demoMode?: boolean;
  onDismissDeepLink: () => void;
}

const DEFAULT_DEMO_GARMENT = HACKTHEFASHION_DEMO_GARMENTS[0]!;

/**
 * Demo entry points at the archived comparison, not a request: the saved
 * shirt render shows read-only until "Start a live fitting" mounts the real
 * flow. A non-shirt demo garment keeps the live room plus a door back to the
 * saved shirt comparison. Non-demo links always go straight to the live room.
 */
export function TryOnPanel(props: TryOnPanelProps) {
  const [live, setLive] = React.useState(false);
  if (!props.demoMode) return <LiveTryOnPanel {...props} />;

  const isShirt =
    (!props.deepLinkItem || props.deepLinkItem === SAVED_FITTING.garment.listingId) &&
    (!props.deepLinkFrom || props.deepLinkFrom === SAVED_FITTING.garment.curatorSlug);

  if (isShirt && !live && SAVED_FITTING.available) return <SavedFitting onStart={() => setLive(true)} />;

  return (
    <>
      <div className="mb-4">
        {isShirt ? (
          SAVED_FITTING.available ? (
            <button
              type="button"
              onClick={() => setLive(false)}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground hover:bg-muted"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to saved comparison
            </button>
          ) : null
        ) : SAVED_FITTING.available ? (
          <a
            href="/lab/try-on?demo=htf26&garment=shirt"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground hover:bg-muted"
          >
            <Camera className="h-4 w-4" />
            View saved shirt comparison
          </a>
        ) : null}
      </div>
      <LiveTryOnPanel {...props} />
    </>
  );
}

function LiveTryOnPanel({
  deepLinkFrom,
  deepLinkItem,
  deepLinkPersona,
  demoMode = false,
  onDismissDeepLink,
}: TryOnPanelProps) {
  const effectiveFrom = deepLinkFrom || (demoMode ? DEFAULT_DEMO_GARMENT.curatorSlug : undefined);
  const effectiveItem = deepLinkItem || (demoMode ? DEFAULT_DEMO_GARMENT.listingId : undefined);
  const source = React.useMemo(
    () => resolveDeepLinkSource(effectiveFrom),
    [effectiveFrom],
  );
  const caption = demoMode
    ? null
    : describeDeepLinkSource(source);
  const curatorSlug = source?.kind === "storefront" ? source.curatorSlug : undefined;

  const [selection, setSelection] = React.useState<TryOnSelection | null>(null);
  const [demoSelections, setDemoSelections] = React.useState<TryOnSelection[]>([]);
  const [selectionLoading, setSelectionLoading] = React.useState(false);
  const [selectionError, setSelectionError] = React.useState(false);
  const [resolutionAttempt, setResolutionAttempt] = React.useState(0);

  const demoListingIds = React.useMemo(() => {
    if (!demoMode) return [];
    return Array.from(
      new Set(
        [effectiveItem, ...HACKTHEFASHION_DEMO_GARMENTS.map((garment) => garment.listingId)].filter(
          (id): id is string => Boolean(id),
        ),
      ),
    );
  }, [demoMode, effectiveItem]);

  React.useEffect(() => {
    let cancelled = false;

    async function resolveSelection() {
      setSelectionLoading(Boolean(curatorSlug && effectiveItem));
      setSelectionError(false);

      const pending = demoMode ? null : consumePendingTryOnSelection();
      const local = resolveTryOnSelection(effectiveItem);

      if (!curatorSlug || !effectiveItem) {
        if (!cancelled) {
          setSelection(local || pending);
          setDemoSelections([]);
          setSelectionLoading(false);
        }
        return;
      }

      try {
        if (demoMode) {
          const storefrontSelections = await resolveStorefrontTryOnSelections(
            curatorSlug,
            demoListingIds,
          );
          const validSelections = storefrontSelections.filter(
            (item): item is TryOnSelection => Boolean(item),
          );
          if (!cancelled) {
            setDemoSelections(validSelections);
            setSelection(
              validSelections.find((item) => item.id === effectiveItem) ||
                validSelections[0] ||
                local ||
                pending,
            );
            setSelectionError(validSelections.length === 0);
          }
        } else {
          const storefrontSelection = await resolveStorefrontTryOnSelection(
            curatorSlug,
            effectiveItem,
          );
          if (!cancelled) {
            setSelection(storefrontSelection || local || pending);
            setDemoSelections([]);
          }
        }
      } catch {
        if (!cancelled) {
          setSelection(local || pending);
          setDemoSelections([]);
          setSelectionError(demoMode);
        }
      } finally {
        if (!cancelled) setSelectionLoading(false);
      }
    }

    resolveSelection();
    return () => {
      cancelled = true;
    };
  }, [curatorSlug, effectiveItem, demoMode, demoListingIds, resolutionAttempt]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
    >
      {caption && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-accent/20 bg-accent/5 px-4 py-3">
          <Camera className="w-4 h-4 text-accent shrink-0" />
          <p className="text-xs text-accent">
            {caption}
            {selection?.name ? (
              <> — {selection.name}</>
            ) : effectiveItem ? (
              <> — item <span className="font-mono">{effectiveItem}</span></>
            ) : null}
            {selectionLoading && <> — resolving item…</>}
          </p>
          <button
            onClick={onDismissDeepLink}
            className="ml-auto text-xs text-accent/60 hover:text-accent"
          >
            Dismiss
          </button>
        </div>
      )}
      {selectionError && (
        <div className="mb-4">
          <ErrorState
            tone="warning"
            title="Demo garments did not load"
            message="The live retail listings could not be reached. You can retry, or still upload a photo and use the fallback catalog."
            onRetry={() => setResolutionAttempt((attempt) => attempt + 1)}
            retryLabel="Retry loading"
          />
        </div>
      )}
      <VirtualTryOn
        selectedTryOnItem={selection}
        initialPersona={deepLinkPersona as StylistPersona | undefined}
        initialCuratorSlug={curatorSlug}
        demoMode={demoMode}
        demoGarments={demoSelections}
      />
    </motion.div>
  );
}
