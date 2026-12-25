"use client";

import React from "react";
import { ArrowRight, Images, Shirt, ZoomIn, ZoomOut } from "lucide-react";
import { SafeImage } from "../SafeImage";
import { ErrorState } from "../state";
import { storefrontDoor } from "../../lib/utils/get-it";
import { SAVED_FITTING } from "../../lib/utils/hackthefashion-demo";

/**
 * The archived shirt comparison — a saved Clothsy render shown read-only,
 * before any live request. Nothing here calls a provider; "Start a live
 * fitting" is the only door into the consent → upload → render flow.
 */
export function SavedFitting({ onStart }: { onStart: () => void }) {
  const [inspect, setInspect] = React.useState(false);
  const [archiveFailed, setArchiveFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);

  const door = storefrontDoor(SAVED_FITTING.garment);
  const upstreamSeconds = (SAVED_FITTING.upstreamMs / 1000).toFixed(1);
  const elapsedSeconds = (SAVED_FITTING.elapsedMs / 1000).toFixed(1);

  if (archiveFailed) {
    return (
      <div className="mx-auto max-w-2xl">
        <ErrorState
          title="The saved comparison did not load"
          message="The archived try-on images could not be read from this site. Nothing was requested from the try-on provider — you can retry, or start a live fitting instead."
          actions={
            <>
              <button
                type="button"
                onClick={() => {
                  setArchiveFailed(false);
                  setAttempt((n) => n + 1);
                }}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-muted"
              >
                Retry the saved images
              </button>
              <button
                type="button"
                onClick={onStart}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-primary/90"
              >
                Start a live fitting
              </button>
            </>
          }
        />
      </div>
    );
  }

  return (
    <section aria-label="Saved try-on comparison" className="mx-auto w-full max-w-5xl">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:items-start">
        {/* Paired prints — same 682×1024 frame, uncropped, on light paper so
            the comparison reads the same in light and dark themes. */}
        <div className="rounded-2xl border border-border bg-[hsl(40_30%_96%)] p-3 sm:p-4">
          <div className="flex items-center justify-between gap-3 pb-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[hsl(30_15%_35%)]">
              Before and after
            </p>
            <button
              type="button"
              aria-pressed={inspect}
              onClick={() => setInspect((v) => !v)}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[hsl(30_15%_80%)] bg-white/70 px-3 text-xs font-bold text-[hsl(30_15%_30%)] transition-colors hover:bg-white"
            >
              {inspect ? (
                <ZoomOut className="h-3.5 w-3.5" />
              ) : (
                <ZoomIn className="h-3.5 w-3.5" />
              )}
              {inspect ? "Show full look" : "Inspect details"}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {[
              { src: SAVED_FITTING.original, caption: "Original", alt: "Original supplied model photo" },
              { src: SAVED_FITTING.result, caption: "Saved try-on", alt: "Saved Clothsy try-on render of the shirt" },
            ].map((print) => (
              <figure key={print.caption} className="min-w-0">
                <div className="overflow-hidden rounded-lg border border-[hsl(30_15%_85%)] bg-white shadow-sm">
                  <div
                    className={`relative aspect-[682/1024] w-full overflow-hidden transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                      inspect ? "origin-[50%_32%] scale-[1.75]" : ""
                    }`}
                  >
                    <SafeImage
                      key={`${attempt}-${print.src}`}
                      sources={[print.src]}
                      alt={print.alt}
                      fill
                      unoptimized
                      priority
                      className="object-cover"
                      onAllFailed={() => setArchiveFailed(true)}
                    />
                  </div>
                </div>
                <figcaption className="pt-2 text-center text-xs font-medium text-[hsl(30_15%_35%)]">
                  {print.caption}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>

        {/* Evidence + the only way forward. */}
        <div className="space-y-4">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-3 py-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <Images className="h-3.5 w-3.5" />
              Pre-generated with Clothsy
            </p>
            <h2 className="mt-3 font-display text-2xl tracking-[-0.01em] text-foreground sm:text-3xl">
              Boden Double Cloth Shirt
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Compare the collar, sleeve length and where the hem meets the shorts.
              Visual guidance, not sizing certainty.
            </p>
          </div>

          <a
            href={door.href}
            className="flex items-center gap-3 rounded-xl border border-border bg-card p-2.5 transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md bg-muted">
              <SafeImage
                key={`${attempt}-product`}
                sources={[SAVED_FITTING.product]}
                alt="Boden double cloth shirt product photo"
                fill
                unoptimized
                className="object-cover"
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-foreground">View shirt listing</span>
              <span className="block text-xs text-muted-foreground">Channel3 catalog · Check availability separately</span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </a>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onStart}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-white transition-colors hover:bg-primary/90"
            >
              <Shirt className="h-4 w-4" />
              Start a live fitting
            </button>
            <p className="text-center text-xs text-muted-foreground">
              Saved from a {upstreamSeconds}s render. No new render requested.
            </p>
          </div>

          <details className="group rounded-xl border border-border bg-card/60">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
              About this saved comparison
              <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90" />
            </summary>
            <dl className="space-y-1.5 border-t border-border px-4 py-3 text-xs text-muted-foreground">
              <div className="flex justify-between gap-4">
                <dt>Rendered</dt>
                <dd className="text-foreground">Dec 24, 2026</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>End-to-end</dt>
                <dd className="text-foreground">{elapsedSeconds}s</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>Photo</dt>
                <dd className="text-foreground">Supplied adult sample</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>Fallback</dt>
                <dd className="text-foreground">None</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>This view</dt>
                <dd className="text-foreground">No new render requested</dd>
              </div>
            </dl>
          </details>
        </div>
      </div>
    </section>
  );
}
