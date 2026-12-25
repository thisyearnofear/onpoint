"use client";

import React, { useRef, useCallback, useState } from "react";
import { Button } from "@repo/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@repo/ui/card";
import { Camera, Upload, User, Sun, Eye, CheckCircle, AlertTriangle, XCircle, Sparkles } from "lucide-react";
import { ErrorState, Spinner } from "../state";
import { usePhotoQualityCheck } from "./usePhotoQualityCheck";
import { demoPhotoDataOverride } from "../../lib/utils/hackthefashion-demo";
import type { QualityCheck, QualityCheckResult } from "./usePhotoQualityCheck";

interface PhotoUploadProps {
  onPhotoSelect: (
    file: File,
    qualityResult: QualityCheckResult,
    options?: { tryOnConsent: boolean; photoDataOverride?: string },
  ) => void;
  disabled?: boolean;
  selfieMode?: boolean;
  demoMode?: boolean;
  demoSampleSrc?: string;
}

function CheckIcon({ status }: { status: QualityCheck["status"] }) {
  if (status === "pass") return <CheckCircle className="h-3.5 w-3.5 text-green-500" />;
  if (status === "warn") return <AlertTriangle className="h-3.5 w-3.5 text-warning" />;
  return <XCircle className="h-3.5 w-3.5 text-error" />;
}

// Synthetic AI-generated adults — see lib/utils/hackthefashion-demo.ts for provenance.
const SAMPLE_PHOTOS = [
  { src: "/assets/htf26/synth-model-1.jpg", label: "Model 1" },
  { src: "/assets/htf26/synth-model-2.jpg", label: "Model 2" },
  { src: "/assets/htf26/synth-model-3.jpg", label: "Model 3" },
];

export function PhotoUpload({
  onPhotoSelect,
  disabled,
  selfieMode = false,
  demoMode = false,
  demoSampleSrc,
}: PhotoUploadProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const autoStartedDemoRef = useRef(false);
  const [loadingSample, setLoadingSample] = useState<string | null>(null);
  const [sampleError, setSampleError] = useState<string | null>(null);
  const [tryOnConsent, setTryOnConsent] = useState(false);
  // Consent can flip while a sample fetch or quality check is in flight —
  // every consent change bumps the epoch synchronously, and any async task
  // that lands on an older epoch is dropped instead of accepted.
  const consentEpoch = useRef(0);
  const { result: qualityResult, checking: qualityChecking, checkPhoto, reset: _reset } = usePhotoQualityCheck();
  const uploadBlocked = disabled || !tryOnConsent || loadingSample !== null || qualityChecking;

  const handleConsentChange = useCallback(
    (checked: boolean) => {
      consentEpoch.current += 1;
      setSampleError(null);
      _reset();
      setTryOnConsent(checked);
    },
    [_reset],
  );

  const handleFile = useCallback(
    async (file: File, options?: { photoDataOverride?: string }) => {
      if (!tryOnConsent) return;
      const epoch = consentEpoch.current;
      const qualityResult = await checkPhoto(file);
      if (epoch !== consentEpoch.current) {
        _reset();
        return;
      }
      onPhotoSelect(file, qualityResult, { tryOnConsent, ...options });
    },
    [onPhotoSelect, checkPhoto, tryOnConsent, _reset],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (uploadBlocked) return;
      const files = e.dataTransfer.files;
      if (files.length > 0 && files[0] && files[0].type.startsWith("image/")) {
        handleFile(files[0]);
      }
    },
    [handleFile, uploadBlocked],
  );

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (uploadBlocked) {
        e.target.value = "";
        return;
      }
      const files = e.target.files;
      if (files && files.length > 0 && files[0]) {
        handleFile(files[0]);
      }
    },
    [handleFile, uploadBlocked],
  );

  const handleSamplePhoto = useCallback(
    async (sampleUrl: string) => {
      if (disabled || !tryOnConsent || loadingSample) return;
      const epoch = consentEpoch.current;
      setLoadingSample(sampleUrl);
      setSampleError(null);
      try {
        const response = await fetch(sampleUrl);
        if (!response.ok) throw new Error(`sample ${response.status}`);
        const blob = await response.blob();
        if (epoch !== consentEpoch.current) {
          _reset();
          return;
        }
        const file = new File([blob], "sample.jpg", { type: blob.type || "image/jpeg" });
        const photoDataOverride = demoMode
          ? demoPhotoDataOverride(sampleUrl, window.location.origin)
          : undefined;
        await handleFile(file, { photoDataOverride });
      } catch {
        if (epoch === consentEpoch.current) setSampleError(sampleUrl);
      } finally {
        setLoadingSample(null);
      }
    },
    [disabled, demoMode, handleFile, loadingSample, tryOnConsent, _reset],
  );

  // Auto-load only the demo's supplied sample, only after consent, and only
  // once per mount — after "Change" the parent stops passing demoSampleSrc
  // so picking the next photo is an explicit choice again.
  React.useEffect(() => {
    if (!demoMode || !demoSampleSrc || !tryOnConsent || autoStartedDemoRef.current) return;
    autoStartedDemoRef.current = true;
    void handleSamplePhoto(demoSampleSrc);
  }, [demoMode, demoSampleSrc, handleSamplePhoto, tryOnConsent]);

  return (
    <Card>
      <CardHeader>
        <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-primary/10 flex items-center justify-center">
          <Camera className="h-8 w-8 text-primary" />
        </div>
        <CardTitle className="text-center text-xl">
          {selfieMode ? "Upload Selfie" : "Upload Photo"}
        </CardTitle>
        <p className="text-muted-foreground text-center">
          {selfieMode
            ? "Just your face — we'll build the body from your selections above"
            : demoMode
              ? demoSampleSrc
                ? "Confirm consent to load the sample. Use Change to choose another photo."
                : "Choose a supplied demo photo, or upload your own adult photo"
              : "Use an existing photo for AI analysis"}
        </p>
      </CardHeader>
      <CardContent>
        <label className="mb-3 flex items-start gap-2.5 rounded-lg border border-border bg-muted/30 px-3 py-2.5 text-left text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={tryOnConsent}
            disabled={disabled}
            onChange={(event) => handleConsentChange(event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-primary"
          />
          <span>
            <span className="block font-medium text-foreground">Adult photo consent</span>
            {demoMode
              ? "I confirm any photo I upload shows an adult who agreed to this try-on, and that I have the rights to use it. Supplied demo photos are for evaluation only."
              : "I confirm the person in this photo is an adult who agreed to this try-on, and I have the rights to use the photo."}
          </span>
        </label>
        <div
          className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${uploadBlocked
            ? "border-muted opacity-50"
            : "border-muted-foreground/20 hover:border-primary/30"
            }`}
          onDrop={handleDrop}
          onDragOver={(e) => e.preventDefault()}
          onClick={() => !uploadBlocked && fileInputRef.current?.click()}
        >
          <Camera className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-sm text-muted-foreground mb-4">
            Drag & drop your photo here or click to browse
          </p>
          <Button variant="outline" disabled={uploadBlocked}>
            <Upload className="h-4 w-4 mr-2" />
            Select Photo
          </Button>
          {!tryOnConsent && (
            <p className="mt-3 text-xs text-muted-foreground">Confirm consent above to enable photo upload.</p>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileSelect}
            className="hidden"
            disabled={uploadBlocked}
          />
        </div>

        {/* Sample photos — try without uploading */}
        {!qualityResult && !qualityChecking && (
          <div className="mt-4">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-2">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span>{demoMode ? "Supplied demo photos — AI-generated, no real person:" : "No photo? Try a synthetic sample:"}</span>
            </div>
            <div className="flex gap-2">
              {SAMPLE_PHOTOS.map((sample) => (
                <button
                  key={sample.src}
                  type="button"
                  disabled={uploadBlocked || loadingSample !== null}
                  onClick={() => handleSamplePhoto(sample.src)}
                  className="group relative h-16 w-16 overflow-hidden rounded-lg border border-border transition-all hover:border-primary/40 hover:ring-2 hover:ring-primary/20 disabled:opacity-50"
                >
                  {loadingSample === sample.src ? (
                    <div className="absolute inset-0 flex items-center justify-center bg-background/80">
                      <Spinner size="sm" />
                    </div>
                  ) : null}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={sample.src}
                    alt={sample.label}
                    className="h-full w-full object-cover transition-opacity group-hover:opacity-90"
                  />
                </button>
              ))}
            </div>
            {sampleError && (
              <div className="mt-2">
                <ErrorState
                  tone="warning"
                  title="Sample photo did not load"
                  message="That sample could not be read from this site — no photo was selected. You can retry it or pick another."
                  onDismiss={() => setSampleError(null)}
                  onRetry={tryOnConsent ? () => void handleSamplePhoto(sampleError) : undefined}
                  retryLabel="Retry sample"
                />
              </div>
            )}
          </div>
        )}

        {/* Static quality hints (shown before upload) */}
        {!qualityResult && !qualityChecking && (
          <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
            {selfieMode ? (
              <>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 rounded-full px-2.5 py-1">
                  <Sun className="h-3 w-3" />
                  <span>Good lighting</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 rounded-full px-2.5 py-1">
                  <Eye className="h-3 w-3" />
                  <span>Face clearly visible</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 rounded-full px-2.5 py-1">
                  <User className="h-3 w-3" />
                  <span>No sunglasses or hats</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 rounded-full px-2.5 py-1">
                  <User className="h-3 w-3" />
                  <span>Full body in frame</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 rounded-full px-2.5 py-1">
                  <Sun className="h-3 w-3" />
                  <span>Good, even lighting</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 rounded-full px-2.5 py-1">
                  <Eye className="h-3 w-3" />
                  <span>Face clearly visible</span>
                </div>
              </>
            )}
          </div>
        )}

        {/* Quality check in progress */}
        {qualityChecking && (
          <div className="flex items-center justify-center gap-2 mt-3 text-xs text-muted-foreground">
            <Spinner size="sm" />
            <span>Checking photo quality…</span>
          </div>
        )}

        {/* Quality check results */}
        {qualityResult && !qualityChecking && (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {qualityResult.checks.map((check) => (
                <div
                  key={check.name}
                  className={`flex items-center gap-1.5 text-xs rounded-full px-2.5 py-1 ${
                    check.status === "pass"
                      ? "text-green-700 bg-green-50"
                      : check.status === "warn"
                      ? "text-warning bg-amber-50"
                      : "text-red-700 bg-red-50"
                  }`}
                >
                  <CheckIcon status={check.status} />
                  <span>{check.message}</span>
                </div>
              ))}
            </div>
            {qualityResult.failCount >= 2 && (
              <div className="text-xs text-center text-warning bg-amber-50 rounded-lg px-3 py-2">
                For best results, consider re-uploading with a clearer, well-lit full-body photo.
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
