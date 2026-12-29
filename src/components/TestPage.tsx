import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Download,
  Mic,
  Play,
  RotateCcw,
  Square,
  Upload,
} from "lucide-react";
import type {
  AppliedAudioSettings,
  ModelLoadState,
  PassageTaskResult,
  PronunciationDict,
  RecordedAudioClip,
} from "../types";
import { PASSAGE_TEXT, SPEAKO_PHONEME_SYMBOLS } from "../lib/constants";
import {
  TranscribeError,
  callListener1Transcribe,
  convertBlobTo16kMonoWav,
  formatAppliedSettingsSummary,
  startMicrophoneRecording,
  type MicrophoneSession,
} from "../lib/audio";
import {
  formatProviderName,
  setTranscribeServiceChoice,
  type ApiProvider,
} from "../lib/apiSettings";
import {
  retryListener2Worker,
  runListener2PhonemesDetailed,
  scorePassageInWorker,
} from "../lib/listener2";
import {
  DEFAULT_PRONUNCIATION_DICT,
  serializePronunciationDict,
  validatePronunciationDictJson,
} from "../lib/pronunciationDict";
import { ItemStatusLabel } from "./StatusBadge";

interface TestPageProps {
  modelState: ModelLoadState;
  pronDict: PronunciationDict;
  onUpdatePronDict: (next: PronunciationDict) => void;
}

export function TestPage({
  modelState,
  pronDict,
  onUpdatePronDict,
}: TestPageProps) {
  const [noiseProcessingEnabled, setNoiseProcessingEnabled] = useState(true);
  const [appliedMicSettings, setAppliedMicSettings] =
    useState<AppliedAudioSettings | null>(null);

  const [clip, setClip] = useState<RecordedAudioClip | null>(null);
  const [clipPreviewUrl, setClipPreviewUrl] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const micRef = useRef<MicrophoneSession | null>(null);
  const timerRef = useRef<number | null>(null);

  const [isRunning, setIsRunning] = useState(false);
  const runningLockRef = useRef(false);
  const [l1Progress, setL1Progress] = useState<
    "idle" | "running" | "done" | "error"
  >("idle");
  const [l2Progress, setL2Progress] = useState<
    "idle" | "running" | "done" | "error"
  >("idle");
  const [l1Ms, setL1Ms] = useState<number | null>(null);
  const [l2Ms, setL2Ms] = useState<number | null>(null);
  const [l1WaitMessage, setL1WaitMessage] = useState<string | null>(null);
  const [workerFailed, setWorkerFailed] = useState(false);
  const [listener1Error, setListener1Error] = useState<string | null>(null);
  const [failedManualProvider, setFailedManualProvider] =
    useState<ApiProvider | null>(null);
  const [listener2Error, setListener2Error] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const [listener1Raw, setListener1Raw] = useState<string>("");
  const [listener1Lang, setListener1Lang] = useState<string>("");
  const [listener1Fallback, setListener1Fallback] = useState<boolean>(false);
  const [listener1Provider, setListener1Provider] = useState<"gemini" | "groq" | "sarvam" | null>(null);
  const [listener1Model, setListener1Model] = useState<string>("");
  const [listener1ChunksUsed, setListener1ChunksUsed] = useState<number>(1);
  const [listener1FallbackReason, setListener1FallbackReason] = useState<string | null>(null);
  const [listener2Raw, setListener2Raw] = useState<string>("");
  const [hasListener1Output, setHasListener1Output] = useState(false);
  const [hasListener2Output, setHasListener2Output] = useState(false);
  const [lastDurationSeconds, setLastDurationSeconds] = useState<number>(0);

  const [passageResult, setPassageResult] = useState<PassageTaskResult | null>(null);

  // Human-marked true errors keyed by passage word index (0..N-1)
  const [trueErrors, setTrueErrors] = useState<Record<number, boolean>>({});

  // Editable JSON pronunciation dictionary panel
  const [showDictEditor, setShowDictEditor] = useState(true);
  const [jsonDraft, setJsonDraft] = useState<string>(() =>
    serializePronunciationDict(pronDict)
  );
  const [dictStatus, setDictStatus] = useState<{
    type: "idle" | "ok" | "error";
    message: string;
    warnings?: string[];
  }>({ type: "idle", message: "" });

  // Revoke previous object URL when clip changes or unmounts (zero persistence).
  useEffect(() => {
    return () => {
      if (clipPreviewUrl) URL.revokeObjectURL(clipPreviewUrl);
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (micRef.current) micRef.current.cancel();
    };
  }, [clipPreviewUrl]);

  const setNewClip = (nextClip: RecordedAudioClip) => {
    if (clipPreviewUrl) URL.revokeObjectURL(clipPreviewUrl);
    setClip(nextClip);
    setClipPreviewUrl(URL.createObjectURL(nextClip.wavBlob));
    setAppliedMicSettings(nextClip.appliedSettings ?? null);
    setListener1Error(null);
    setFailedManualProvider(null);
    setListener2Error(null);
    setL1WaitMessage(null);
    setFileError(nextClip.qualityIssue ? nextClip.qualityMessage ?? null : null);
    setListener1Raw("");
    setListener1Lang("");
    setListener1Fallback(false);
    setListener1Provider(null);
    setListener1Model("");
    setListener1ChunksUsed(1);
    setListener1FallbackReason(null);
    setListener2Raw("");
    setHasListener1Output(false);
    setHasListener2Output(false);
    setLastDurationSeconds(nextClip.durationSeconds);
    setPassageResult(null);
    setTrueErrors({});
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setFileError(null);
    try {
      const converted = await convertBlobTo16kMonoWav(file, file.name, {
        applyGain: noiseProcessingEnabled,
      });
      setNewClip(converted);
    } catch (err) {
      setFileError(
        err instanceof Error
          ? `Could not decode audio file: ${err.message}`
          : "Could not decode the uploaded audio file."
      );
    }
  };

  const handleStartRecording = async () => {
    setFileError(null);
    try {
      const session = await startMicrophoneRecording({
        noiseProcessing: noiseProcessingEnabled,
        applyGain: noiseProcessingEnabled,
      });
      micRef.current = session;
      setAppliedMicSettings(session.appliedSettings);
      setIsRecording(true);
      setRecordSeconds(0);
      const started = performance.now();
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((performance.now() - started) / 1000);
      }, 100);
    } catch (err) {
      setFileError(
        err instanceof Error
          ? err.message
          : "Could not access microphone. Please check browser permissions."
      );
    }
  };

  const handleStopRecording = async () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const session = micRef.current;
    micRef.current = null;
    setIsRecording(false);
    if (!session) return;
    try {
      const recorded = await session.stop();
      setNewClip(recorded);
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : "Failed to finish recording."
      );
    }
  };

  const runScoring = async (
    activeDict: PronunciationDict = pronDict,
    allowClipped = false
  ) => {
    if (!clip) {
      setFileError("Upload or record an audio clip first.");
      return;
    }
    if (clip.qualityIssue === "too_quiet") {
      setFileError(
        clip.qualityMessage ||
          "Recording quality check failed. Please record again."
      );
      return;
    }
    if (clip.qualityIssue === "clipping" && !allowClipped) {
      setFileError(
        clip.qualityMessage ||
          "Clipping detected. Click 'Use this recording anyway' or record again."
      );
      return;
    }

    if (runningLockRef.current) return;
    runningLockRef.current = true;
    setIsRunning(true);
    setFileError(null);
    setListener1Error(null);
    setFailedManualProvider(null);
    setListener2Error(null);
    setL1WaitMessage(null);
    setWorkerFailed(false);
    setPassageResult(null);
    setL1Progress(hasListener1Output ? "done" : "running");
    setL2Progress(hasListener2Output ? "done" : "running");
    if (!hasListener1Output) setL1Ms(null);
    if (!hasListener2Output) setL2Ms(null);

    try {
      // Reuse saved Listener 1 / Listener 2 outputs for the current clip so re-scoring never makes extra requests.
      const l1Promise = hasListener1Output
        ? Promise.resolve({
            transcript: listener1Raw,
            languageUsed: listener1Lang || "en-IN",
            fallbackUsed: listener1Fallback,
            durationMs: l1Ms ?? 0,
            provider: listener1Provider ?? "gemini",
            model: listener1Model || "gemini-3.5-transcribe",
            chunksUsed: listener1ChunksUsed,
            geminiError: listener1FallbackReason,
            groqError: null,
          })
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

      // Keep clip.float32 intact on Test Page so the user can re-run scoring if needed.
      const l2Promise = hasListener2Output
        ? Promise.resolve({
            text: listener2Raw,
            durationMs: l2Ms ?? 0,
          })
        : runListener2PhonemesDetailed(clip.float32, {
            transferOwnership: false,
          }).then(
            (val) => {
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

      let l1Text = "";
      let l1Used = "";
      let l1Fb = false;
      let l2Text = "";

      if (l1Outcome.status === "fulfilled") {
        l1Text = l1Outcome.value.transcript;
        l1Used = l1Outcome.value.languageUsed;
        l1Fb = l1Outcome.value.fallbackUsed;
        const combinedReason = hasListener1Output
          ? listener1FallbackReason
          : [
              l1Outcome.value.geminiError
                ? `Gemini: ${l1Outcome.value.geminiError}`
                : null,
              l1Outcome.value.groqError
                ? `Groq: ${l1Outcome.value.groqError}`
                : null,
            ]
              .filter(Boolean)
              .join(" | ") || null;
        setListener1Raw(l1Text);
        setListener1Lang(l1Used);
        setListener1Fallback(l1Fb);
        setListener1Provider(l1Outcome.value.provider);
        setListener1Model(l1Outcome.value.model);
        setListener1ChunksUsed(l1Outcome.value.chunksUsed);
        setListener1FallbackReason(combinedReason);
        setHasListener1Output(true);
      } else {
        const reason = l1Outcome.reason;
        if (reason instanceof TranscribeError && reason.manualProvider) {
          setFailedManualProvider(reason.manualProvider);
          setListener1Error(
            `${formatProviderName(reason.manualProvider)}: ${reason.message}`
          );
        } else {
          setFailedManualProvider(null);
          setListener1Error(
            reason instanceof Error
              ? reason.message
              : "Listener 1 failed."
          );
        }
      }

      if (l2Outcome.status === "fulfilled") {
        l2Text = l2Outcome.value.text;
        setListener2Raw(l2Text);
        setHasListener2Output(true);
      } else {
        setListener2Error(
          l2Outcome.reason instanceof Error
            ? l2Outcome.reason.message
            : "Listener 2 failed."
        );
      }

      // Only compute combined dual-listener score when both listeners succeeded cleanly.
      if (l1Outcome.status === "fulfilled" && l2Outcome.status === "fulfilled") {
        setLastDurationSeconds(clip.durationSeconds);
        const aligned = await scorePassageInWorker(
          l1Text,
          l1Used,
          l1Fb,
          l2Text,
          clip.durationSeconds,
          activeDict,
          0,
          modelState.vocabSymbols
        );
        const combinedReason = hasListener1Output
          ? listener1FallbackReason
          : [
              l1Outcome.value.geminiError
                ? `Gemini: ${l1Outcome.value.geminiError}`
                : null,
              l1Outcome.value.groqError
                ? `Groq: ${l1Outcome.value.groqError}`
                : null,
            ]
              .filter(Boolean)
              .join(" | ") || null;
        const resultWithMeta: PassageTaskResult = {
          ...aligned.result,
          listener1Provider: l1Outcome.value.provider,
          listener1Model: l1Outcome.value.model,
          listener1FallbackReason: combinedReason,
          listener1ChunksUsed: l1Outcome.value.chunksUsed,
        };
        console.log(
          `[TestPage scoring] listener1=${l1Outcome.value.durationMs}ms (${l1Outcome.value.provider}:${l1Outcome.value.model}) listener2=${l2Outcome.value.durationMs}ms align=${aligned.durationMs}ms`
        );
        setPassageResult(resultWithMeta);
      }
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : "Failed to score passage."
      );
    } finally {
      setL1WaitMessage(null);
      runningLockRef.current = false;
      setIsRunning(false);
    }
  };

  const handleRetryWorker = () => {
    setWorkerFailed(false);
    setListener2Error(null);
    retryListener2Worker().catch(() => {
      // Surfaced cleanly via ModelProgressBar.
    });
  };

  const canRescore = hasListener1Output && hasListener2Output;

  const handleRescore = (activeDict: PronunciationDict = pronDict) => {
    if (!canRescore || runningLockRef.current) return;
    void scorePassageInWorker(
      listener1Raw,
      listener1Lang || "en-IN",
      listener1Fallback,
      listener2Raw,
      lastDurationSeconds || clip?.durationSeconds || passageResult?.elapsedSeconds || 0,
      activeDict,
      0,
      modelState.vocabSymbols
    )
      .then((aligned) => {
        setPassageResult(aligned.result);
      })
      .catch((err) => {
        setFileError(
          err instanceof Error ? err.message : "Failed to re-score passage."
        );
      });
  };

  const handleApplyDict = () => {
    const validation = validatePronunciationDictJson(
      jsonDraft,
      modelState.vocabSymbols
    );
    if (!validation.valid || !validation.dict) {
      setDictStatus({
        type: "error",
        message: validation.error || "Invalid pronunciation JSON.",
      });
      return;
    }

    onUpdatePronDict(validation.dict);
    setDictStatus({
      type: "ok",
      message: `Applied ${Object.keys(validation.dict).length} dictionary entries.`,
      warnings: validation.warnings,
    });

    // Re-score immediately from existing raw listener outputs (no extra API call needed!).
    if (canRescore) {
      handleRescore(validation.dict);
    }
  };

  const handleResetDict = () => {
    const serialized = serializePronunciationDict(DEFAULT_PRONUNCIATION_DICT);
    setJsonDraft(serialized);
    onUpdatePronDict(DEFAULT_PRONUNCIATION_DICT);
    setDictStatus({
      type: "ok",
      message: "Reset dictionary to default Indian English + General English variants.",
    });
  };

  const handleExportDict = () => {
    const jsonText = serializePronunciationDict(pronDict);
    const blob = new Blob([jsonText], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "reading-check-pronunciation.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const toggleTrueError = (index: number) => {
    setTrueErrors((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  // Live evaluation metrics: compare human-marked true errors vs automated scoring.
  const evalMetrics = (() => {
    if (passageResult) {
      let trueErrorCount = 0;
      let missedErrors = 0; // Human says True Error, scorer said Correct
      let falseFlags = 0; // Human says OK, scorer said Error
      let notSureCount = 0;

      for (const w of passageResult.words) {
        const isTrueError = Boolean(trueErrors[w.index]);
        if (isTrueError) trueErrorCount++;
        if (w.status === "not_sure") notSureCount++;
        if (isTrueError && w.status === "correct") missedErrors++;
        if (!isTrueError && w.status === "error") falseFlags++;
      }

      return { trueErrorCount, missedErrors, falseFlags, notSureCount };
    }

    return null;
  })();

  const activeSymbols =
    modelState.vocabSymbols.length > 0
      ? modelState.vocabSymbols
      : [...SPEAKO_PHONEME_SYMBOLS];

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <div className="space-y-1">
        <p className="text-xs font-medium text-ink-muted">
          Speech Scoring Workbench · Raw Dual-Listener Inspection
        </p>
        <h1 className="text-3xl font-semibold text-ink">Test Page</h1>
        <p className="max-w-2xl text-sm text-ink-muted">
          Upload or record audio to inspect raw output from Listener 1 (Gemini,
          then Groq, then Sarvam verbatim fallback) and Listener 2 (in-browser
          phoneme recognizer), mark true errors, and check missed errors and
          false flags. Audio is never saved.
        </p>
      </div>

      {/* Audio input & Run controls */}
      <section className="rounded-2xl border border-border-warm bg-ivory p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <h2 className="text-lg font-semibold text-ink">
              1. Audio Input (converted to 16 kHz mono WAV)
            </h2>
            <p className="max-w-xl text-xs leading-relaxed text-ink-muted">
              Target passage (never sent to Listener 1): “{PASSAGE_TEXT}”
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-border-warm bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-oat">
              <Upload className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              Upload Audio
              <input
                type="file"
                accept="audio/*"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>

            {!isRecording ? (
              <button
                type="button"
                disabled={isRunning}
                onClick={handleStartRecording}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border-warm bg-paper px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-oat disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Mic className="h-4 w-4 text-sage" aria-hidden="true" />
                Start Recording
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStopRecording}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-err-ink px-4 py-2 text-sm font-semibold text-ivory transition-opacity hover:opacity-90"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span className="font-mono tabular-nums">
                  Stop ({recordSeconds.toFixed(1)}s)
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={!clip || clip.qualityIssue === "too_quiet" || isRunning}
              onClick={() => runScoring(pronDict, clip?.qualityIssue === "clipping")}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-sage px-5 py-2 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? "Scoring..." : "Run Scoring"}
            </button>

            <button
              type="button"
              disabled={!canRescore || isRunning}
              onClick={() => handleRescore()}
              title="Re-score using the last recording's listener outputs kept in memory"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-sage bg-sage-soft px-4 py-2 text-sm font-semibold text-pass-ink transition-colors hover:bg-oat disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Re-score
            </button>
          </div>
        </div>

        {/* Pre-recording noise processing & gain switch */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border-warm pt-4 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2.5 text-ink">
            <input
              type="checkbox"
              checked={noiseProcessingEnabled}
              disabled={isRecording}
              onChange={(e) => setNoiseProcessingEnabled(e.target.checked)}
              className="h-4 w-4 rounded accent-sage disabled:opacity-50"
            />
            <span className="font-medium">
              Noise processing &amp; gain (-3 dBFS, max 4×)
            </span>
            <span className="text-ink-muted">
              {noiseProcessingEnabled ? "On" : "Off"} · set before recording
            </span>
          </label>

          <span className="text-ink-muted">
            Browser mic applied:{" "}
            <strong className="font-medium text-ink">
              {formatAppliedSettingsSummary(appliedMicSettings ?? undefined)}
            </strong>
          </span>
        </div>

        {(isRunning || l1Progress !== "idle" || l2Progress !== "idle") && (
          <div
            role="status"
            aria-live="polite"
            className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border-warm/60 pt-3 text-xs"
          >
            {l1WaitMessage && (
              <span className="font-semibold text-warn-ink">
                {l1WaitMessage}
              </span>
            )}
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
            <span className="text-ink-muted" aria-hidden="true">
              ·
            </span>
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
            {workerFailed && !isRunning && (
              <button
                type="button"
                onClick={handleRetryWorker}
                className="rounded border border-err-border bg-err-bg px-2.5 py-0.5 font-semibold text-err-ink transition-colors hover:bg-err-bg/70"
              >
                Retry worker
              </button>
            )}
          </div>
        )}

        {fileError && (
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-err-border bg-err-bg px-3.5 py-2.5 text-sm text-err-ink">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{fileError}</span>
            </div>
            {clip?.qualityIssue === "clipping" && !isRunning && !isRecording && (
              <button
                type="button"
                onClick={() => runScoring(pronDict, true)}
                className="shrink-0 rounded-md border border-err-border bg-ivory px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-oat"
              >
                Use this recording anyway
              </button>
            )}
          </div>
        )}

        {clip && (
          <div className="mt-4 flex flex-col gap-3 border-t border-border-warm pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span className="font-medium text-ink">{clip.sourceName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {clip.durationSeconds.toFixed(2)}s
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {clip.sampleRate} Hz mono WAV
              </span>
              {typeof clip.appliedGain === "number" && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    gain {clip.appliedGain.toFixed(2)}×
                  </span>
                </>
              )}
              {typeof clip.rawPeak === "number" && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    raw peak {clip.rawPeak.toFixed(3)}
                  </span>
                </>
              )}
              {typeof clip.clippedRatio === "number" && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    ≥0.99: {(clip.clippedRatio * 100).toFixed(2)}%
                  </span>
                </>
              )}
              {clip.padded && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>0.5s padding kept</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>Held in memory only</span>
            </div>
            {clipPreviewUrl && (
              <audio
                controls
                src={clipPreviewUrl}
                className="h-9 w-full sm:w-72"
              />
            )}
          </div>
        )}
      </section>

      {/* Raw Outputs Side-by-Side */}
      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-border-warm bg-ivory p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">
              Listener 1 Raw Output
            </h2>
            <span className="text-xs text-ink-muted">
              {listener1Provider && listener1Model
                ? `${
                    listener1Provider === "gemini"
                      ? "Gemini"
                      : listener1Provider === "groq"
                        ? "Groq"
                        : "Sarvam"
                  } · ${listener1Model} · verbatim · ${listener1Lang || "en-IN"}${
                    listener1FallbackReason || listener1Fallback ? " (fallback)" : ""
                  }${listener1ChunksUsed > 1 ? `, ${listener1ChunksUsed} chunks` : ""}`
                : "Gemini (Groq, Sarvam fallback) · verbatim · en-IN"}
            </span>
          </div>

          {listener1FallbackReason && !listener1Error && (
            <p className="mt-2 text-xs text-warn-ink break-words">
              Fallback reason: {listener1FallbackReason}
            </p>
          )}

          {listener1Error ? (
            <div className="mt-3 flex flex-wrap items-start justify-between gap-2 rounded-lg border border-err-border bg-err-bg px-3 py-2.5 text-sm text-err-ink">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="break-words">{listener1Error}</span>
              </div>
              {failedManualProvider && (
                <button
                  type="button"
                  onClick={() => {
                    setTranscribeServiceChoice("auto");
                    setFailedManualProvider(null);
                  }}
                  className="shrink-0 rounded-md border border-err-border bg-ivory px-2.5 py-1 text-xs font-semibold text-ink transition-colors hover:bg-oat"
                >
                  Switch to Auto
                </button>
              )}
            </div>
          ) : (
            <div className="mt-3 min-h-[96px] rounded-xl bg-paper p-3.5 text-sm leading-relaxed text-ink">
              {listener1Raw ? (
                listener1Raw
              ) : (
                <span className="text-ink-muted">
                  Run scoring on a passage recording to view the raw verbatim
                  transcript.
                </span>
              )}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-border-warm bg-ivory p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">
              Listener 2 Raw Output
            </h2>
            <span className="text-xs text-ink-muted">
              speako-phoneme-recognizer · q8 · wasm
            </span>
          </div>

          {listener2Error ? (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-err-border bg-err-bg px-3 py-2.5 text-sm text-err-ink">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{listener2Error}</span>
            </div>
          ) : (
            <div className="mt-3 min-h-[96px] rounded-xl bg-paper p-3.5 font-mono text-sm leading-relaxed text-ink">
              {listener2Raw ? (
                listener2Raw
              ) : (
                <span className="font-sans text-ink-muted">
                  {modelState.status === "loading"
                    ? `Phoneme model is loading (${modelState.progress}%).`
                    : "Run scoring to view the raw recognized IPA phoneme sequence."}
                </span>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Error Flagging Evaluation Summary + Alignment Table */}
      {evalMetrics && (
        <section className="space-y-4 rounded-2xl border border-border-warm bg-ivory p-5 sm:p-6">
          <div className="flex flex-col gap-4 border-b border-border-warm pb-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-ink">
                2. Mark True Errors & Check Flags
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Passage sound check: passes if d / n ≤ 0.5 (no recognised phonemes = fail). Dual-listener: match + pass = Correct · fail + fail = Error · disagree = Not sure.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-sm tabular-nums">
              <div>
                <div className="text-xs text-ink-muted">True errors marked</div>
                <div className="font-mono text-xl font-semibold text-ink">
                  {evalMetrics.trueErrorCount}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">Missed errors</div>
                <div className="font-mono text-xl font-semibold text-err-ink">
                  {evalMetrics.missedErrors}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">False flags</div>
                <div className="font-mono text-xl font-semibold text-warn-ink">
                  {evalMetrics.falseFlags}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">Not sure</div>
                <div className="font-mono text-xl font-semibold text-ink">
                  {evalMetrics.notSureCount}
                </div>
              </div>
            </div>
          </div>

          {passageResult && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
              <span>
                Score:{" "}
                <strong className="font-mono text-ink tabular-nums">
                  {passageResult.score !== null
                    ? `${Math.round(passageResult.score * 100)}%`
                    : "Not enough reliable data"}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {passageResult.correctCount} correct / {passageResult.errorCount}{" "}
                error / {passageResult.notSureCount} not sure
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Not sure ratio: {Math.round(passageResult.notSureRatio * 100)}%
              </span>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-warm text-xs font-medium text-ink-muted">
                  <th className="py-2 pr-3">True Error?</th>
                  <th className="py-2 pr-3">Target</th>
                  <th className="py-2 pr-3">Listener 1</th>
                  <th className="py-2 pr-3">L2 Tokens</th>
                  <th className="py-2 pr-3">Closest Variant</th>
                  <th className="py-2 pr-3">Edit Dist.</th>
                  <th className="py-2 pr-3">L2 Status</th>
                  <th className="py-2 pr-3">Final Status</th>
                  <th className="py-2">Comparison</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-warm/60">
                {passageResult?.words.map((w) => {
                    const isTrueErr = Boolean(trueErrors[w.index]);
                    const missed = isTrueErr && w.status === "correct";
                    const falseFlag = !isTrueErr && w.status === "error";
                    return (
                      <tr
                        key={w.index}
                        className={
                          missed
                            ? "bg-err-bg/60"
                            : falseFlag
                              ? "bg-warn-bg/60"
                              : ""
                        }
                      >
                        <td className="py-2 pr-3">
                          <label className="inline-flex cursor-pointer items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={isTrueErr}
                              onChange={() => toggleTrueError(w.index)}
                              className="h-4 w-4 rounded accent-sage"
                            />
                            <span className="text-xs text-ink-muted">
                              {isTrueErr ? "Error" : "OK"}
                            </span>
                          </label>
                        </td>
                        <td className="py-2 pr-3 font-medium text-ink">
                          {w.target}
                        </td>
                        <td className="py-2 pr-3 text-xs">
                          <span
                            className={
                              w.listener1Match ? "text-pass-ink" : "text-err-ink"
                            }
                          >
                            {w.listener1Match ? "Match" : "Fail"}
                          </span>
                          <span className="ml-1.5 font-mono text-ink-muted">
                            ({w.listener1HeardWord ?? "—"})
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono text-xs text-ink">
                          {w.listener2Tokens.length > 0
                            ? w.listener2Tokens.join(" ")
                            : "—"}
                        </td>
                        <td className="py-2 pr-3 font-mono text-xs text-ink-muted">
                          {w.listener2ClosestVariant
                            ? w.listener2ClosestVariant.join(" ")
                            : "—"}
                        </td>
                        <td className="py-2 pr-3 font-mono text-xs tabular-nums text-ink">
                          {w.listener2EditDistance !== null &&
                          w.listener2VariantLength !== null &&
                          w.listener2Ratio !== null
                            ? `${w.listener2EditDistance}/${w.listener2VariantLength} (${w.listener2Ratio.toFixed(2)})`
                            : "empty"}
                        </td>
                        <td className="py-2 pr-3 text-xs">
                          <span
                            className={
                              w.listener2Status === "correct"
                                ? "font-medium text-pass-ink"
                                : "font-medium text-err-ink"
                            }
                          >
                            {w.listener2Status === "correct" ? "Pass" : "Fail"}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-xs">
                          <ItemStatusLabel status={w.status} />
                        </td>
                        <td className="py-2 text-xs font-medium">
                          {missed ? (
                            <span className="text-err-ink">Missed error</span>
                          ) : falseFlag ? (
                            <span className="text-warn-ink">False flag</span>
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}

              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Editable JSON Pronunciation Dictionary */}
      <section className="rounded-2xl border border-border-warm bg-ivory p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-ink">
              Editable Pronunciation List (JSON)
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Uses the exact IPA symbols from{" "}
              <span className="font-mono">robg/speako-phoneme-recognizer</span>.
              Applying updates re-scores the current raw outputs immediately.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowDictEditor((v) => !v)}
              className="rounded-lg border border-border-warm bg-paper px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-oat"
            >
              {showDictEditor ? "Hide JSON" : "Edit JSON"}
            </button>
          </div>
        </div>

        {showDictEditor && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl bg-paper px-3.5 py-2.5 text-xs text-ink-muted">
              <span className="font-medium text-ink">Model symbol set: </span>
              <span className="font-mono leading-relaxed text-ink">
                {activeSymbols.join("  ")}
              </span>
            </div>

            <textarea
              aria-label="Editable JSON pronunciation dictionary"
              value={jsonDraft}
              onChange={(e) => setJsonDraft(e.target.value)}
              spellCheck={false}
              rows={12}
              className="w-full rounded-xl border border-border-warm bg-paper p-3.5 font-mono text-xs leading-relaxed text-ink"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleApplyDict}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-sage px-4 py-2 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Apply Dictionary
                </button>
                <button
                  type="button"
                  onClick={handleExportDict}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-sage bg-sage-soft px-3.5 py-2 text-sm font-semibold text-pass-ink transition-colors hover:bg-oat"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={handleResetDict}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border-warm bg-paper px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-oat"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Reset Defaults
                </button>
              </div>

              {dictStatus.type !== "idle" && (
                <div
                  className={`text-xs ${
                    dictStatus.type === "error" ? "text-err-ink" : "text-pass-ink"
                  }`}
                >
                  <span>{dictStatus.message}</span>
                  {dictStatus.warnings && dictStatus.warnings.length > 0 && (
                    <span className="ml-2 text-warn-ink">
                      ({dictStatus.warnings.join(" ")})
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
