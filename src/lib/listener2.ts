import type {
  AudioQualityIssue,
  ModelLoadState,
  PassageTaskResult,
  PronunciationDict,
} from "../types";
import { SPEAKO_PHONEME_SYMBOLS } from "./constants";
import { scorePassage } from "./phonemeScoring";

let workerInstance: Worker | null = null;
let loadPromise: Promise<void> | null = null;
let modelReady = false;
let nextRequestId = 1;
let vocabSymbols: string[] = [...SPEAKO_PHONEME_SYMBOLS];

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
}

const pendingRequests = new Map<number, PendingRequest>();

type ProgressListener = (state: ModelLoadState) => void;
const listeners = new Set<ProgressListener>();

let currentState: ModelLoadState = {
  status: "idle",
  progress: 0,
  stageLabel: "Phoneme recognizer not started",
  error: null,
  vocabSymbols,
};

function notify(next: Partial<ModelLoadState>) {
  currentState = { ...currentState, ...next };
  for (const listener of listeners) {
    listener(currentState);
  }
}

export function getListener2State(): ModelLoadState {
  return currentState;
}

export function subscribeListener2(listener: ProgressListener): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

function rejectAllPending(reason: Error) {
  for (const [, entry] of pendingRequests) {
    entry.reject(reason);
  }
  pendingRequests.clear();
}

function teardownWorker(reasonMessage?: string) {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
  modelReady = false;
  loadPromise = null;
  if (reasonMessage) {
    rejectAllPending(new Error(reasonMessage));
  }
}

function getOrCreateWorker(): Worker {
  if (workerInstance) return workerInstance;

  if (typeof Worker === "undefined") {
    throw new Error("Web Workers are not supported in this browser.");
  }

  const worker = new Worker(
    new URL("../workers/scoringWorker.ts", import.meta.url),
    { type: "module" }
  );

  worker.onmessage = (event: MessageEvent<Record<string, unknown>>) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    const type = data.type;

    if (type === "model_progress") {
      notify({
        status: "loading",
        progress:
          typeof data.progress === "number"
            ? data.progress
            : currentState.progress,
        stageLabel:
          typeof data.stageLabel === "string"
            ? data.stageLabel
            : currentState.stageLabel,
        error: null,
      });
      return;
    }

    if (type === "model_vocab" && Array.isArray(data.vocabSymbols)) {
      vocabSymbols = data.vocabSymbols as string[];
      notify({ vocabSymbols });
      return;
    }

    if (type === "model_ready") {
      if (Array.isArray(data.vocabSymbols)) {
        vocabSymbols = data.vocabSymbols as string[];
      }
      modelReady = true;
      notify({
        status: "ready",
        progress: 100,
        stageLabel: "Phoneme recognizer ready",
        error: null,
        vocabSymbols,
      });
      return;
    }

    if (type === "model_error") {
      const msg =
        typeof data.error === "string"
          ? data.error
          : "Failed to load the browser phoneme recognizer.";
      modelReady = false;
      loadPromise = null;
      notify({
        status: "error",
        progress: 0,
        stageLabel: "Phoneme recognizer failed to load",
        error: msg,
      });
      return;
    }

    const id = typeof data.id === "number" ? data.id : null;
    if (id === null) return;
    const pending = pendingRequests.get(id);
    if (!pending) return;
    pendingRequests.delete(id);

    if (type === "request_error") {
      pending.reject(
        new Error(
          typeof data.error === "string"
            ? data.error
            : "Phoneme worker task failed."
        )
      );
      return;
    }

    pending.resolve(data);
  };

  worker.onerror = (event) => {
    const msg =
      event.message || "The background scoring worker crashed unexpectedly.";
    console.error("[Listener 2 worker error]", msg);
    notify({
      status: "error",
      progress: 0,
      stageLabel: "Background worker failed",
      error: msg,
    });
    teardownWorker(`Listener 2 worker failed: ${msg}`);
  };

  worker.onmessageerror = () => {
    const msg = "Could not receive data from the background scoring worker.";
    console.error("[Listener 2 worker messageerror]", msg);
    notify({
      status: "error",
      progress: 0,
      stageLabel: "Background worker error",
      error: msg,
    });
    teardownWorker(msg);
  };

  workerInstance = worker;
  return worker;
}

function sendWorkerRequest<T>(
  message: Record<string, unknown>,
  transfer?: Transferable[]
): Promise<T> {
  const worker = getOrCreateWorker();
  const id = nextRequestId++;
  return new Promise<T>((resolve, reject) => {
    pendingRequests.set(id, {
      resolve: resolve as (value: unknown) => void,
      reject,
    });
    try {
      if (transfer && transfer.length > 0) {
        worker.postMessage({ ...message, id }, transfer);
      } else {
        worker.postMessage({ ...message, id });
      }
    } catch (err) {
      pendingRequests.delete(id);
      reject(
        err instanceof Error
          ? err
          : new Error("Failed to send task to background worker.")
      );
    }
  });
}

export async function ensureListener2Loaded(): Promise<void> {
  if (modelReady && workerInstance) return;
  if (loadPromise) return loadPromise;

  notify({
    status: "loading",
    progress: 1,
    stageLabel: "Starting background phoneme recognizer...",
    error: null,
  });

  loadPromise = sendWorkerRequest<{ type: "load_done"; vocabSymbols?: string[] }>({
    type: "load",
  })
    .then((res) => {
      if (Array.isArray(res.vocabSymbols)) {
        vocabSymbols = res.vocabSymbols;
      }
      modelReady = true;
      notify({
        status: "ready",
        progress: 100,
        stageLabel: "Phoneme recognizer ready",
        error: null,
        vocabSymbols,
      });
    })
    .catch((err) => {
      loadPromise = null;
      modelReady = false;
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to load the browser phoneme recognizer.";
      notify({
        status: "error",
        progress: 0,
        stageLabel: "Phoneme recognizer failed to load",
        error: msg,
      });
      throw new Error(`Listener 2 failed to load: ${msg}`);
    });

  return loadPromise;
}

export async function retryListener2Worker(): Promise<void> {
  teardownWorker();
  return ensureListener2Loaded();
}

export interface Listener2RunResult {
  text: string;
  durationMs: number;
}

/**
 * Runs phoneme recognition inside the shared Web Worker using a transferred ArrayBuffer.
 * Set transferOwnership=true when the caller will not reuse float32Audio16k (zero copy);
 * when false, a copy buffer is transferred so the caller retains its buffer for replay/re-run.
 */
export async function runListener2PhonemesDetailed(
  float32Audio16k: Float32Array,
  options?: { transferOwnership?: boolean }
): Promise<Listener2RunResult> {
  if (!float32Audio16k || float32Audio16k.length === 0) {
    throw new Error("Audio buffer is empty for Listener 2.");
  }

  const totalStart = performance.now();
  await ensureListener2Loaded();

  const transferableBuffer =
    options?.transferOwnership &&
    float32Audio16k.byteOffset === 0 &&
    float32Audio16k.byteLength === float32Audio16k.buffer.byteLength
      ? (float32Audio16k.buffer as ArrayBuffer)
      : float32Audio16k.slice().buffer;

  const response = await sendWorkerRequest<{
    type: "infer_result";
    text: string;
    durationMs: number;
  }>(
    {
      type: "infer_phonemes",
      audioBuffer: transferableBuffer,
    },
    [transferableBuffer]
  );

  const wallMs = Math.round(performance.now() - totalStart);
  console.log(
    `[Listener 2] phoneme recognizer finished workerMs=${response.durationMs} totalMs=${wallMs} chars=${response.text.length}`
  );
  return {
    text: response.text,
    durationMs: wallMs,
  };
}

export async function runListener2Phonemes(
  float32Audio16k: Float32Array,
  options?: { transferOwnership?: boolean }
): Promise<string> {
  const res = await runListener2PhonemesDetailed(float32Audio16k, options);
  return res.text;
}

export interface WorkerAudioProcessResult {
  samples: Float32Array;
  wavBlob: Blob;
  rawPeak: number;
  clippedRatio: number;
  appliedGain: number;
  padded: boolean;
  qualityIssue: AudioQualityIssue;
  qualityMessage: string | null;
  sampleRate: number;
  durationMs: number;
}

/**
 * Offloads raw peak/clipping measurement, 0.5 s speech padding, peak normalization,
 * and 16-bit WAV encoding to the Web Worker using transferred ArrayBuffers.
 */
export async function processAudioInWorker(
  rawChannelBuffers: ArrayBuffer[],
  resampledBuffer: ArrayBuffer,
  sampleRate: number,
  applyGain: boolean
): Promise<WorkerAudioProcessResult> {
  const res = await sendWorkerRequest<{
    type: "process_audio_result";
    samplesBuffer: ArrayBuffer;
    wavBuffer: ArrayBuffer;
    rawPeak: number;
    clippedRatio: number;
    appliedGain: number;
    padded: boolean;
    qualityIssue: AudioQualityIssue;
    qualityMessage: string | null;
    sampleRate: number;
    durationMs: number;
  }>(
    {
      type: "process_audio",
      rawChannelBuffers,
      resampledBuffer,
      sampleRate,
      applyGain,
    },
    [...rawChannelBuffers, resampledBuffer]
  );

  console.log(
    `[Audio worker] processed sampleRate=${res.sampleRate} workerMs=${res.durationMs}`
  );

  return {
    samples: new Float32Array(res.samplesBuffer),
    wavBlob: new Blob([res.wavBuffer], { type: "audio/wav" }),
    rawPeak: res.rawPeak,
    clippedRatio: res.clippedRatio,
    appliedGain: res.appliedGain,
    padded: res.padded,
    qualityIssue: res.qualityIssue,
    qualityMessage: res.qualityMessage,
    sampleRate: res.sampleRate,
    durationMs: res.durationMs,
  };
}

/**
 * Runs exact dual-listener passage DP alignment inside the Web Worker so large
 * phoneme alignments never freeze the UI thread.
 */
export async function scorePassageInWorker(
  listener1Raw: string,
  listener1LanguageUsed: string,
  listener1FallbackUsed: boolean,
  listener2Raw: string,
  elapsedSeconds: number,
  dict: PronunciationDict,
  retriesUsed: number,
  activeVocabSymbols?: string[],
  options?: { isSilent?: boolean }
): Promise<{ result: PassageTaskResult; durationMs: number }> {
  if (typeof Worker === "undefined") {
    const start = performance.now();
    const result = scorePassage(
      listener1Raw,
      listener1LanguageUsed,
      listener1FallbackUsed,
      listener2Raw,
      elapsedSeconds,
      dict,
      retriesUsed,
      activeVocabSymbols,
      options
    );
    return { result, durationMs: Math.round(performance.now() - start) };
  }

  const res = await sendWorkerRequest<{
    type: "score_passage_result";
    result: PassageTaskResult;
    durationMs: number;
  }>({
    type: "score_passage",
    listener1Raw,
    listener1LanguageUsed,
    listener1FallbackUsed,
    listener2Raw,
    elapsedSeconds,
    dict,
    retriesUsed,
    vocabSymbols: activeVocabSymbols,
    options,
  });

  console.log(`[Alignment worker] passage aligned workerMs=${res.durationMs}`);
  return { result: res.result, durationMs: res.durationMs };
}
