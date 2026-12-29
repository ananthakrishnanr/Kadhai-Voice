import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowRight, Mic, RotateCcw, Square } from "lucide-react";
import type {
  AppliedAudioSettings,
  ModelLoadState,
  PassageTaskResult,
  PronunciationDict,
  RecordedAudioClip,
} from "../../types";
import { PASSAGE_TEXT, THRESHOLDS } from "../../lib/constants";
import {
  TranscribeError,
  callListener1Transcribe,
  formatAppliedSettingsSummary,
  startMicrophoneRecording,
  type MicrophoneSession,
} from "../../lib/audio";
import {
  retryListener2Worker,
  runListener2PhonemesDetailed,
  scorePassageInWorker,
} from "../../lib/listener2";
import { scorePassage } from "../../lib/phonemeScoring";
import {
  formatProviderName,
  setTranscribeServiceChoice,
  type ApiProvider,
} from "../../lib/apiSettings";

interface PassageTaskProps {
  modelState: ModelLoadState;
  pronDict: PronunciationDict;
  comicView?: boolean;
  onComplete: (result: PassageTaskResult) => void;
}

export function PassageTask({
  modelState,
  pronDict,
  comicView = false,
  onComplete,
}: PassageTaskProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isScoring, setIsScoring] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingClipped, setPendingClipped] = useState<{
    clip: RecordedAudioClip;
    measuredSeconds: number;
  } | null>(null);
  const [appliedMicSettings, setAppliedMicSettings] =
    useState<AppliedAudioSettings | null>(null);

  const [retriesUsed, setRetriesUsed] = useState(0);
  const [result, setResult] = useState<PassageTaskResult | null>(null);
  const [l1Progress, setL1Progress] = useState<
    "idle" | "running" | "done" | "error"
  >("idle");
  const [l2Progress, setL2Progress] = useState<
    "idle" | "running" | "done" | "error"
  >("idle");
  const [l1Ms, setL1Ms] = useState<number | null>(null);
  const [l2Ms, setL2Ms] = useState<number | null>(null);
  const [l1WaitMessage, setL1WaitMessage] = useState<string | null>(null);
  const [hasRetryableClip, setHasRetryableClip] = useState(false);
  const [workerFailed, setWorkerFailed] = useState(false);
  const [failedManualProvider, setFailedManualProvider] =
    useState<ApiProvider | null>(null);

  const micRef = useRef<MicrophoneSession | null>(null);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const scoringLockRef = useRef(false);
  // Hold the current recording in memory until it is scored cleanly, then discard it.
  const pendingClipRef = useRef<{
    clip: RecordedAudioClip;
    measuredSeconds: number;
  } | null>(null);
  const savedL1Ref = useRef<{
    transcript: string;
    languageUsed: string;
    fallbackUsed: boolean;
    durationMs: number;
    provider: "gemini" | "groq" | "sarvam";
    model: string;
    chunksUsed: number;
    geminiError: string | null;
    groqError: string | null;
  } | null>(null);
  const savedL2Ref = useRef<{ text: string; durationMs: number } | null>(null);

  const discardPendingRecording = () => {
    pendingClipRef.current = null;
    savedL1Ref.current = null;
    savedL2Ref.current = null;
    setHasRetryableClip(false);
    setPendingClipped(null);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (micRef.current) micRef.current.cancel();
      pendingClipRef.current = null;
      savedL1Ref.current = null;
      savedL2Ref.current = null;
    };
  }, []);

  const scoreClip = async (clip: RecordedAudioClip, measuredSeconds: number) => {
    if (scoringLockRef.current) return;
    scoringLockRef.current = true;
    const isSameClip = pendingClipRef.current?.clip === clip;
    if (!isSameClip) {
      savedL1Ref.current = null;
      savedL2Ref.current = null;
    }
    pendingClipRef.current = { clip, measuredSeconds };
    setHasRetryableClip(false);
    setIsScoring(true);
    setErrorMsg(null);
    setPendingClipped(null);
    setWorkerFailed(false);
    setFailedManualProvider(null);
    setL1WaitMessage(null);
    setL1Progress(savedL1Ref.current ? "done" : "running");
    setL2Progress(savedL2Ref.current ? "done" : "running");
    setL1Ms(savedL1Ref.current ? savedL1Ref.current.durationMs : null);
    setL2Ms(savedL2Ref.current ? savedL2Ref.current.durationMs : null);

    try {
      const l1Promise = savedL1Ref.current
        ? Promise.resolve(savedL1Ref.current)
        : callListener1Transcribe(clip, {
            onStatus: (status) => {
              if (status.state === "waiting") {
                setL1WaitMessage(
                  status.message ||
                    `Waiting ${status.waitSeconds ?? 0}s to check your reading`
                );
              } else {
                setL1WaitMessage(null);
              }
            },
          }).then(
            (val) => {
              savedL1Ref.current = val;
              setL1WaitMessage(null);
              setL1Progress("done");
              setL1Ms(val.durationMs);
              return val;
            },
            (err) => {
              setL1WaitMessage(null);
              setL1Progress("error");
              throw err;
            }
          );

      // Keep clip.float32 intact in memory until scoring finishes so retries never require re-recording.
      const l2Promise = savedL2Ref.current
        ? Promise.resolve(savedL2Ref.current)
        : runListener2PhonemesDetailed(clip.float32, {
            transferOwnership: false,
          }).then(
            (val) => {
              savedL2Ref.current = val;
              setL2Progress("done");
              setL2Ms(val.durationMs);
              return val;
            },
            (err) => {
              setL2Progress("error");
              setWorkerFailed(true);
              throw err;
            }
          );

      const [l1Outcome, l2Outcome] = await Promise.allSettled([
        l1Promise,
        l2Promise,
      ]);

      if (l1Outcome.status === "rejected" || l2Outcome.status === "rejected") {
        const parts: string[] = [];
        if (l1Outcome.status === "rejected") {
          const reason = l1Outcome.reason;
          if (reason instanceof TranscribeError && reason.manualProvider) {
            setFailedManualProvider(reason.manualProvider);
            parts.push(
              `Listener 1 (${formatProviderName(reason.manualProvider)}): ${reason.message}`
            );
          } else if (
            reason instanceof TranscribeError &&
            (reason.geminiError || reason.groqError || reason.sarvamError)
          ) {
            parts.push(
              `Listener 1 (all services failed) — ${reason.message}`
            );
          } else {
            parts.push(
              `Listener 1: ${
                reason instanceof Error ? reason.message : "failed"
              }`
            );
          }
        }
        if (l2Outcome.status === "rejected") {
          parts.push(
            `Listener 2: ${
              l2Outcome.reason instanceof Error
                ? l2Outcome.reason.message
                : "failed"
            }`
          );
        }
        setResult(null);
        setHasRetryableClip(true);
        setErrorMsg(
          `Could not complete scoring — ${parts.join(" · ")}. No score was given. Your recording is still kept in memory so you can retry without recording again.`
        );
        return;
      }

      const aligned = await scorePassageInWorker(
        l1Outcome.value.transcript,
        l1Outcome.value.languageUsed,
        l1Outcome.value.fallbackUsed,
        l2Outcome.value.text,
        measuredSeconds,
        pronDict,
        retriesUsed,
        modelState.vocabSymbols
      );
      const fallbackReason = [
        l1Outcome.value.geminiError ? `Gemini: ${l1Outcome.value.geminiError}` : null,
        l1Outcome.value.groqError ? `Groq: ${l1Outcome.value.groqError}` : null,
      ]
        .filter(Boolean)
        .join(" | ") || null;
      const resultWithMeta: PassageTaskResult = {
        ...aligned.result,
        listener1Provider: l1Outcome.value.provider,
        listener1Model: l1Outcome.value.model,
        listener1FallbackReason: fallbackReason,
        listener1ChunksUsed: l1Outcome.value.chunksUsed,
      };
      console.log(
        `[Passage scoring] listener1=${l1Outcome.value.durationMs}ms (${l1Outcome.value.provider}:${l1Outcome.value.model}) listener2=${l2Outcome.value.durationMs}ms align=${aligned.durationMs}ms`
      );
      setResult(resultWithMeta);
      // Discard the recording from memory once scoring finishes.
      discardPendingRecording();
    } catch (err) {
      setHasRetryableClip(Boolean(pendingClipRef.current));
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to process passage recording."
      );
    } finally {
      setL1WaitMessage(null);
      scoringLockRef.current = false;
      setIsScoring(false);
    }
  };

  const handleRetryWorker = () => {
    setWorkerFailed(false);
    setErrorMsg(null);
    retryListener2Worker().catch(() => {
      // Error surfaced cleanly via ModelProgressBar.
    });
  };

  const handleStart = async () => {
    if (isScoring || scoringLockRef.current) return;
    discardPendingRecording();
    setErrorMsg(null);
    setWorkerFailed(false);
    setL1WaitMessage(null);
    setL1Progress("idle");
    setL2Progress("idle");
    if (modelState.status === "error") {
      setWorkerFailed(true);
      setErrorMsg(
        `Phoneme recognizer is unavailable: ${modelState.error || "Please retry loading the model."}`
      );
      return;
    }

    try {
      const session = await startMicrophoneRecording({
        noiseProcessing: true,
        applyGain: true,
      });
      micRef.current = session;
      setAppliedMicSettings(session.appliedSettings);
      setIsRecording(true);
      setElapsedSeconds(0);
      startedAtRef.current = performance.now();
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((performance.now() - startedAtRef.current) / 1000);
      }, 100);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not access microphone. Please check permissions."
      );
    }
  };

  const handleStopAndScore = async () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const measuredSeconds = Math.max(
      0.5,
      (performance.now() - startedAtRef.current) / 1000
    );
    setElapsedSeconds(measuredSeconds);

    const session = micRef.current;
    micRef.current = null;
    setIsRecording(false);
    if (!session || scoringLockRef.current) return;

    setIsScoring(true);
    setErrorMsg(null);
    setPendingClipped(null);

    try {
      const clip = await session.stop();
      if (clip.appliedSettings) {
        setAppliedMicSettings(clip.appliedSettings);
      }
      if (clip.qualityIssue === "too_quiet") {
        const silentResult = scorePassage(
          "",
          "",
          false,
          "",
          measuredSeconds,
          pronDict,
          retriesUsed,
          modelState.vocabSymbols,
          { isSilent: true }
        );
        setResult(silentResult);
        setIsScoring(false);
        return;
      }
      if (clip.qualityIssue === "clipping" && clip.qualityMessage) {
        setErrorMsg(clip.qualityMessage);
        pendingClipRef.current = { clip, measuredSeconds };
        setPendingClipped({ clip, measuredSeconds });
        setIsScoring(false);
        return;
      }

      await scoreClip(clip, measuredSeconds);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to process passage recording."
      );
      setIsScoring(false);
    }
  };

  const needsRetry =
    result !== null && !result.reliable && retriesUsed === 0;

  const isLowCoverageOrSilent =
    result !== null &&
    !result.reliable &&
    (result.listener1Raw.trim().length === 0 ||
      (result.transcriptCoverage ?? 1) <
        THRESHOLDS.passageMinTranscriptCoverage);

  const handleRetry = () => {
    discardPendingRecording();
    setRetriesUsed(1);
    setResult(null);
    setElapsedSeconds(0);
    setErrorMsg(null);
    setL1WaitMessage(null);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div
        className={`rounded-2xl bg-ivory p-6 sm:p-9 ${
          comicView
            ? "border-2 border-border-warm"
            : "border border-border-warm"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-ink-muted">
          <span>
            {comicView
              ? "Chapter 1 of 3 · Reading Passage"
              : "Task 1 of 3 · Timed Passage"}
            {retriesUsed > 0 ? " · Retry" : ""}
          </span>
          <span className="font-mono text-sm font-semibold text-ink tabular-nums">
            Time: {elapsedSeconds.toFixed(1)} s
          </span>
        </div>

        <p className="mt-2 text-sm text-ink-muted">
          Press Start Reading when the child begins, and Stop Recording when they
          finish. Audio may be sent to Google, Groq or Sarvam for verbatim
          transcription and is never saved.
        </p>

        {/* Passage display */}
        <div className="my-7 rounded-2xl bg-paper p-6 sm:p-8">
          <p className="font-sans text-xl leading-[1.85] tracking-[0.01em] text-ink sm:text-2xl">
            {PASSAGE_TEXT}
          </p>
        </div>

        {errorMsg && (
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-err-border bg-err-bg px-4 py-3 text-sm text-err-ink">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
            {pendingClipped && !isScoring && !isRecording && (
              <button
                type="button"
                disabled={isScoring}
                onClick={() =>
                  scoreClip(pendingClipped.clip, pendingClipped.measuredSeconds)
                }
                className="shrink-0 rounded-md border border-err-border bg-ivory px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-oat disabled:opacity-50"
              >
                Use this recording anyway
              </button>
            )}
            {hasRetryableClip &&
              pendingClipRef.current &&
              !pendingClipped &&
              !isScoring &&
              !isRecording && (
                <button
                  type="button"
                  disabled={isScoring}
                  onClick={() => {
                    if (!pendingClipRef.current) return;
                    void scoreClip(
                      pendingClipRef.current.clip,
                      pendingClipRef.current.measuredSeconds
                    );
                  }}
                  className="shrink-0 rounded-md border border-err-border bg-ivory px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-oat disabled:opacity-50"
                >
                  Retry scoring
                </button>
              )}
            {workerFailed && !isScoring && !isRecording && (
              <button
                type="button"
                onClick={handleRetryWorker}
                className="shrink-0 rounded-md border border-err-border bg-ivory px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-oat"
              >
                Retry worker
              </button>
            )}
            {failedManualProvider && !isScoring && !isRecording && (
              <button
                type="button"
                onClick={() => {
                  setTranscribeServiceChoice("auto");
                  setFailedManualProvider(null);
                }}
                className="shrink-0 rounded-md border border-err-border bg-ivory px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-oat"
              >
                Switch to Auto
              </button>
            )}
          </div>
        )}

        {!result ? (
          <div className="flex flex-wrap items-center justify-center gap-4">
            {!isRecording ? (
              <button
                type="button"
                disabled={isScoring}
                onClick={handleStart}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-sage px-6 py-2.5 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover disabled:opacity-50"
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                {isScoring ? "Scoring..." : "Start Reading & Record"}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopAndScore}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-err-ink px-6 py-2.5 text-sm font-semibold text-ivory transition-opacity hover:opacity-90"
              >
                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                <span className="font-mono tabular-nums">
                  Stop Recording ({elapsedSeconds.toFixed(1)}s)
                </span>
              </button>
            )}

            {isScoring && (
              <div className="flex w-full flex-col items-center gap-1.5 text-xs text-ink-muted">
                {l1WaitMessage && (
                  <span
                    role="status"
                    aria-live="polite"
                    className="font-semibold text-warn-ink"
                  >
                    {l1WaitMessage}
                  </span>
                )}
                <div className="flex flex-wrap items-center justify-center gap-4">
                  <span
                    className={
                      l1Progress === "done"
                        ? "font-medium text-pass-ink"
                        : l1Progress === "error"
                          ? "font-medium text-err-ink"
                          : "font-medium text-ink"
                    }
                  >
                    Listening for words
                    {l1Progress === "running"
                      ? "..."
                      : l1Progress === "done" && l1Ms !== null
                        ? ` (${l1Ms} ms)`
                        : l1Progress === "error"
                          ? " (failed)"
                          : ""}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      l2Progress === "done"
                        ? "font-medium text-pass-ink"
                        : l2Progress === "error"
                          ? "font-medium text-err-ink"
                          : "font-medium text-ink"
                    }
                  >
                    Checking sounds
                    {l2Progress === "running"
                      ? "..."
                      : l2Progress === "done" && l2Ms !== null
                        ? ` (${l2Ms} ms)`
                        : l2Progress === "error"
                          ? " (failed)"
                          : ""}
                  </span>
                </div>
              </div>
            )}

            {appliedMicSettings && (
              <p className="w-full text-center text-xs text-ink-muted">
                Browser mic applied:{" "}
                <span className="font-medium text-ink">
                  {formatAppliedSettingsSummary(appliedMicSettings)}
                </span>
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-4 border-t border-border-warm pt-5">
            <div>
              <h3 className="text-lg font-semibold text-ink">
                {result.reliable
                  ? comicView
                    ? "Chapter 1 finished"
                    : "Passage scored"
                  : isLowCoverageOrSilent
                    ? "Not enough reliable data"
                    : needsRetry
                      ? "Too many unclear words — one retry available"
                      : "Not enough reliable data"}
              </h3>
              <p className="mt-1 text-sm text-ink-muted">
                {result.reliable
                  ? comicView
                    ? "Thank you for reading the whole passage! You stayed with it right to the end."
                    : `Read in ${result.elapsedSeconds.toFixed(1)} s · ${result.notSureCount} of ${result.totalCount} words marked Not sure (${Math.round(result.notSureRatio * 100)}%).`
                  : needsRetry
                    ? `${result.unreliableReason || "Not enough reliable data."} Please retry once in a quiet room.`
                    : `${result.unreliableReason || "Not enough reliable data."} This task will be shown as "Not enough reliable data" (never 0% or Below).`}
              </p>
              {!comicView &&
                result.listener1Provider &&
                result.listener1Model && (
                  <p className="mt-1 text-xs text-ink-muted">
                    Transcribed with{" "}
                    <span className="font-medium text-ink">
                      {result.listener1Provider === "gemini"
                        ? "Gemini"
                        : result.listener1Provider === "groq"
                          ? "Groq"
                          : "Sarvam"}{" "}
                      ({result.listener1Model}
                      {result.listener1FallbackReason ? ", fallback" : ""}
                      {result.listener1ChunksUsed &&
                      result.listener1ChunksUsed > 1
                        ? `, ${result.listener1ChunksUsed} chunks`
                        : ""}
                      )
                    </span>
                  </p>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {needsRetry ? (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-sage px-5 py-2.5 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Retry Passage
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onComplete(result)}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-sage px-5 py-2.5 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover"
                >
                  {comicView ? "Finish Chapter 1" : "Continue to Rapid Naming"}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              {isLowCoverageOrSilent && !needsRetry && (
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setElapsedSeconds(0);
                    setErrorMsg(null);
                  }}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-lg border border-border-warm bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-oat"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Retry Passage
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
