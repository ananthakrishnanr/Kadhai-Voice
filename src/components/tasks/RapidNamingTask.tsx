import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Minus,
  Play,
  RotateCcw,
  Square,
} from "lucide-react";
import type { RapidNamingTaskResult, RecordedAudioClip } from "../../types";
import { RAN_COLOUR_HEX, RAN_GRID, THRESHOLDS } from "../../lib/constants";
import {
  TranscribeError,
  callListener1Transcribe,
  startMicrophoneRecording,
  type MicrophoneSession,
} from "../../lib/audio";
import { scoreRapidNaming } from "../../lib/phonemeScoring";
import {
  formatProviderName,
  setTranscribeServiceChoice,
  type ApiProvider,
} from "../../lib/apiSettings";

interface RapidNamingTaskProps {
  comicView?: boolean;
  onComplete: (result: RapidNamingTaskResult) => void;
}

export function RapidNamingTask({
  comicView = false,
  onComplete,
}: RapidNamingTaskProps) {
  const [phase, setPhase] = useState<
    "ready" | "running" | "checking" | "transcription_failed" | "done"
  >("ready");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorsCount, setErrorsCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingClipped, setPendingClipped] = useState<{
    clip: RecordedAudioClip;
    finalSeconds: number;
  } | null>(null);
  const [manualConfirmed, setManualConfirmed] = useState(false);
  const [result, setResult] = useState<RapidNamingTaskResult | null>(null);
  const [waitMessage, setWaitMessage] = useState<string | null>(null);
  const [hasRetryableClip, setHasRetryableClip] = useState(false);
  const [failedManualProvider, setFailedManualProvider] =
    useState<ApiProvider | null>(null);

  const startedAtRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const micRef = useRef<MicrophoneSession | null>(null);
  const scoringLockRef = useRef(false);
  // Hold the current recording in memory until scored cleanly, then discard it.
  const pendingClipRef = useRef<{
    clip: RecordedAudioClip;
    finalSeconds: number;
    errors: number;
  } | null>(null);

  const discardPendingRecording = () => {
    pendingClipRef.current = null;
    setHasRetryableClip(false);
    setPendingClipped(null);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (micRef.current) micRef.current.cancel();
      pendingClipRef.current = null;
    };
  }, []);

  const stopTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const transcribeAndScore = async (
    clip: RecordedAudioClip,
    finalSeconds: number,
    errors: number
  ) => {
    if (scoringLockRef.current) return;
    scoringLockRef.current = true;
    pendingClipRef.current = { clip, finalSeconds, errors };
    setHasRetryableClip(false);
    setFailedManualProvider(null);
    setWaitMessage(null);
    setPhase("checking");
    setErrorMsg(null);
    setPendingClipped(null);
    setManualConfirmed(false);

    try {
      // Strictly verbatim transcription — never send colour words or grid sequence.
      const res = await callListener1Transcribe(clip, {
        onStatus: (status) => {
          if (status.state === "waiting") {
            setWaitMessage(
              status.message ||
                `Waiting ${status.waitSeconds ?? 0}s to check your reading`
            );
          } else {
            setWaitMessage(null);
          }
        },
      });
      const fallbackReason = [
        res.geminiError ? `Gemini: ${res.geminiError}` : null,
        res.groqError ? `Groq: ${res.groqError}` : null,
      ]
        .filter(Boolean)
        .join(" | ") || null;
      const scored: RapidNamingTaskResult = {
        ...scoreRapidNaming(finalSeconds, errors, {
          hasSpeech: res.transcript.trim().length > 0,
          transcript: res.transcript,
        }),
        listener1Provider: res.provider,
        listener1Model: res.model,
        listener1FallbackReason: fallbackReason,
        listener1ChunksUsed: res.chunksUsed,
      };
      setResult(scored);
      discardPendingRecording();
      setPhase("done");
    } catch (err) {
      setHasRetryableClip(Boolean(pendingClipRef.current));
      if (err instanceof TranscribeError && err.manualProvider) {
        setFailedManualProvider(err.manualProvider);
        setErrorMsg(
          `Transcription failed (${formatProviderName(err.manualProvider)}) — ${err.message} No score or time band was given. Your recording is still kept in memory so you can retry without recording again.`
        );
      } else if (
        err instanceof TranscribeError &&
        (err.geminiError || err.groqError || err.sarvamError)
      ) {
        setErrorMsg(
          `Transcription failed (all services failed) — ${err.message} No score or time band was given. Your recording is still kept in memory so you can retry without recording again.`
        );
      } else {
        setErrorMsg(
          err instanceof Error
            ? `Transcription failed: ${err.message} No score or time band was given. Your recording is still kept in memory so you can retry without recording again.`
            : "Transcription failed. No score or time band was given. Your recording is still kept in memory so you can retry without recording again."
        );
      }
      setResult(null);
      setPhase("transcription_failed");
    } finally {
      setWaitMessage(null);
      scoringLockRef.current = false;
    }
  };

  const handleStart = async () => {
    if (scoringLockRef.current) return;
    discardPendingRecording();
    setErrorsCount(0);
    setElapsedSeconds(0);
    setErrorMsg(null);
    setWaitMessage(null);
    setManualConfirmed(false);
    setResult(null);

    try {
      const session = await startMicrophoneRecording({
        noiseProcessing: true,
        applyGain: true,
      });
      micRef.current = session;
      startedAtRef.current = performance.now();
      setPhase("running");
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((performance.now() - startedAtRef.current) / 1000);
      }, 50);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Could not access microphone: ${err.message}`
          : "Could not access microphone. Please check permissions."
      );
      setPhase("ready");
    }
  };

  const handleStop = async () => {
    if (scoringLockRef.current) return;
    stopTimer();
    const finalSeconds = Math.max(
      0.1,
      (performance.now() - startedAtRef.current) / 1000
    );
    setElapsedSeconds(finalSeconds);

    const session = micRef.current;
    micRef.current = null;
    if (!session) {
      setResult(
        scoreRapidNaming(finalSeconds, errorsCount, {
          hasSpeech: false,
          transcript: "",
        })
      );
      setPhase("done");
      return;
    }

    setPhase("checking");
    setErrorMsg(null);
    setPendingClipped(null);

    try {
      const clip = await session.stop();
      if (clip.qualityIssue === "too_quiet") {
        setResult(
          scoreRapidNaming(finalSeconds, errorsCount, {
            hasSpeech: false,
            transcript: "",
          })
        );
        setPhase("done");
        return;
      }

      if (clip.qualityIssue === "clipping" && clip.qualityMessage) {
        setErrorMsg(clip.qualityMessage);
        pendingClipRef.current = { clip, finalSeconds, errors: errorsCount };
        setPendingClipped({ clip, finalSeconds });
        setPhase("transcription_failed");
        return;
      }

      await transcribeAndScore(clip, finalSeconds, errorsCount);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Could not process recording: ${err.message}`
          : "Could not process recording."
      );
      setPhase("transcription_failed");
    }
  };

  const handleRestart = () => {
    stopTimer();
    if (micRef.current) {
      micRef.current.cancel();
      micRef.current = null;
    }
    discardPendingRecording();
    setPhase("ready");
    setElapsedSeconds(0);
    setErrorsCount(0);
    setErrorMsg(null);
    setWaitMessage(null);
    setManualConfirmed(false);
    setResult(null);
  };

  const handleManualContinue = () => {
    if (!manualConfirmed) return;
    const scored = scoreRapidNaming(elapsedSeconds, errorsCount, {
      manualConfirmed: true,
    });
    discardPendingRecording();
    if (!scored.reliable) {
      setResult(scored);
      setPhase("done");
      return;
    }
    onComplete(scored);
  };

  const handleContinue = () => {
    if (!result) return;
    onComplete(result);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div
        className={`rounded-2xl p-6 sm:p-9 ${
          comicView
            ? "border-2 border-border-warm bg-paper"
            : "border border-border-warm bg-ivory"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-ink-muted">
          <span>
            {comicView
              ? "Chapter 2 of 3 · Colour Squares"
              : "Task 2 of 3 · Rapid Naming"}
          </span>
          <span className="font-mono text-sm font-semibold text-ink tabular-nums">
            Time: {elapsedSeconds.toFixed(1)} s
          </span>
        </div>

        <p className="mt-2 text-sm text-ink-muted">
          Ask the child to say the colour of each square (red, blue, black, or
          white) from left to right, row by row, as quickly as they can. A
          grown-up starts and stops the timer and taps the button below to count
          any errors. Audio may be sent to Google, Groq or Sarvam for verbatim
          transcription to check that the colours were named, and is never
          saved.
        </p>

        {/* 4x5 grid of PLAIN colour squares ONLY — no text labels or shape hints */}
        <div
          className="mx-auto my-8 grid max-w-lg grid-cols-5 gap-3 sm:gap-4"
          role="group"
          aria-label="Four by five grid of colour squares"
        >
          {RAN_GRID.map((colour, idx) => (
            <div
              key={idx}
              className="aspect-square w-full rounded-md border border-gray-400"
              style={{ backgroundColor: RAN_COLOUR_HEX[colour] }}
            />
          ))}
        </div>

        {errorMsg && (
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-err-border bg-err-bg px-4 py-3 text-sm text-err-ink">
            <div className="flex items-start gap-2">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{errorMsg}</span>
            </div>
            {pendingClipped && (
              <button
                type="button"
                disabled={phase === "checking"}
                onClick={() =>
                  transcribeAndScore(
                    pendingClipped.clip,
                    pendingClipped.finalSeconds,
                    errorsCount
                  )
                }
                className="shrink-0 rounded-md border border-err-border bg-ivory px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-oat disabled:opacity-50"
              >
                Use this recording anyway
              </button>
            )}
            {hasRetryableClip &&
              pendingClipRef.current &&
              !pendingClipped &&
              phase === "transcription_failed" && (
                <button
                  type="button"
                  onClick={() => {
                    if (!pendingClipRef.current) return;
                    void transcribeAndScore(
                      pendingClipRef.current.clip,
                      pendingClipRef.current.finalSeconds,
                      pendingClipRef.current.errors
                    );
                  }}
                  className="shrink-0 rounded-md border border-err-border bg-ivory px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-oat"
                >
                  Retry scoring
                </button>
              )}
            {failedManualProvider && phase === "transcription_failed" && (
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

        {/* Controls */}
        <div className="flex flex-col items-center gap-4 border-t border-border-warm pt-6">
          <div className="flex flex-wrap items-center justify-center gap-3">
            {phase === "ready" && (
              <button
                type="button"
                onClick={handleStart}
                className={`inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-sage px-6 py-2.5 text-sm font-semibold hover:bg-sage-hover ${
                  comicView ? "text-paper" : "text-ivory transition-colors"
                }`}
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Start Timer
              </button>
            )}

            {phase === "running" && (
              <>
                <button
                  type="button"
                  onClick={() => setErrorsCount((c) => c + 1)}
                  className={`inline-flex min-h-[56px] min-w-[210px] items-center justify-center gap-2 rounded-xl border border-warn-border bg-warn-bg px-6 py-3 text-base font-semibold text-warn-ink ${
                    comicView ? "" : "transition-transform active:scale-[0.98]"
                  }`}
                >
                  Tap to Count Error
                  <span className="font-mono text-lg tabular-nums">
                    ({errorsCount})
                  </span>
                </button>

                <button
                  type="button"
                  disabled={errorsCount === 0}
                  onClick={() => setErrorsCount((c) => Math.max(0, c - 1))}
                  aria-label="Remove one error"
                  className={`inline-flex min-h-[48px] items-center gap-1 rounded-lg border border-border-warm px-3.5 py-2 text-sm font-medium text-ink hover:bg-oat disabled:opacity-40 ${
                    comicView ? "bg-oat" : "bg-paper transition-colors"
                  }`}
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />1
                </button>

                <button
                  type="button"
                  onClick={handleStop}
                  className={`inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-sage px-6 py-2.5 text-sm font-semibold hover:bg-sage-hover ${
                    comicView ? "text-paper" : "text-ivory transition-colors"
                  }`}
                >
                  <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                  Stop Timer
                </button>
              </>
            )}

            {phase === "checking" && (
              <div
                role="status"
                aria-live="polite"
                className="space-y-1 text-center"
              >
                {waitMessage && (
                  <p className="text-sm font-semibold text-warn-ink">
                    {waitMessage}
                  </p>
                )}
                <p className="text-sm text-ink-muted">
                  Checking recording with verbatim transcription...
                </p>
              </div>
            )}
          </div>

          {phase === "transcription_failed" && !pendingClipped && (
            <div className="w-full max-w-lg space-y-4 rounded-xl border border-warn-border bg-warn-bg/60 p-4 text-left">
              <div>
                <h3 className="text-sm font-semibold text-ink">
                  Manual marking (only when transcription fails)
                </h3>
                <p className="mt-1 text-xs text-ink-muted">
                  Recorded time:{" "}
                  <span className="font-mono font-semibold text-ink tabular-nums">
                    {elapsedSeconds.toFixed(1)} s
                  </span>{" "}
                  · Minimum {THRESHOLDS.ranMinSeconds} s required. To record a
                  time band without transcription, a grown-up must confirm all{" "}
                  {RAN_GRID.length} colours were named.
                </p>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={manualConfirmed}
                  onChange={(e) => setManualConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-sage"
                />
                <span>
                  I confirm that the child named all {RAN_GRID.length} colours.
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleRestart}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border-warm bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-oat"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Retry
                </button>

                <button
                  type="button"
                  disabled={!manualConfirmed}
                  onClick={handleManualContinue}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-sage px-5 py-2 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover disabled:opacity-45"
                >
                  Mark manually & continue
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {phase === "transcription_failed" && pendingClipped && (
            <button
              type="button"
              onClick={handleRestart}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border-warm bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-oat"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Start over
            </button>
          )}

          {phase === "done" && result && (
            <div className="w-full space-y-4">
              {result.reliable ? (
                comicView ? (
                  <p className="text-center text-sm font-medium text-ink">
                    You named every square from start to finish! Nice steady
                    focus.
                  </p>
                ) : (
                  <div className="text-center text-sm text-ink">
                    <span className="font-mono font-semibold tabular-nums">
                      {result.elapsedSeconds.toFixed(1)} s
                    </span>
                    <span className="mx-2 text-ink-muted">·</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {result.matchedColoursCount ?? RAN_GRID.length}/
                      {RAN_GRID.length} colours matched
                    </span>
                    <span className="mx-2 text-ink-muted">·</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {result.errorsCount}{" "}
                      {result.errorsCount === 1 ? "error" : "errors"}
                    </span>
                    <span className="ml-1.5 text-xs text-ink-muted">
                      (errors for information only)
                    </span>
                  </div>
                )
              ) : (
                <div className="rounded-xl border border-warn-border bg-warn-bg p-4 text-center">
                  <h3 className="text-base font-semibold text-warn-ink">
                    Not enough reliable data
                  </h3>
                  <p className="mt-1 text-sm text-ink">
                    {result.unreliableReason ||
                      "Could not confirm enough named colours for a time band."}{" "}
                    No time band will be given for this attempt.
                  </p>
                </div>
              )}

              {!comicView &&
                result.listener1Provider &&
                result.listener1Model && (
                  <p className="text-center text-xs text-ink-muted">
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

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleRestart}
                  className={`inline-flex min-h-[46px] items-center gap-2 rounded-lg border border-border-warm px-4 py-2 text-sm font-medium text-ink hover:bg-oat ${
                    comicView ? "bg-oat" : "bg-paper transition-colors"
                  }`}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Retry
                </button>

                <button
                  type="button"
                  onClick={handleContinue}
                  className={`inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-sage px-5 py-2.5 text-sm font-semibold hover:bg-sage-hover ${
                    comicView ? "text-paper" : "text-ivory transition-colors"
                  }`}
                >
                  {result.reliable
                    ? comicView
                      ? "Finish Chapter 2"
                      : "Continue to Spelling"
                    : "Continue without time band"}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
