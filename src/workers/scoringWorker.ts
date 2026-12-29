import { pipeline, env } from "@huggingface/transformers";
import type { PronunciationDict } from "../types";
import { MODEL_ID, SPEAKO_PHONEME_SYMBOLS } from "../lib/constants";
import {
  encodeMonoWav,
  measureRawLevelStats,
  processAudioSamples,
  type RawLevelStats,
} from "../lib/audioProcessing";
import { scorePassage } from "../lib/phonemeScoring";

type AsrPipeline = (
  input: Float32Array,
  options?: Record<string, unknown>
) => Promise<{ text: string }>;

let cachedAsr: AsrPipeline | null = null;
let loadPromise: Promise<AsrPipeline> | null = null;
let vocabSymbols: string[] = [...SPEAKO_PHONEME_SYMBOLS];
const fileProgressMap = new Map<string, { loaded: number; total: number }>();

type WorkerRequest =
  | { type: "load"; id: number }
  | { type: "infer_phonemes"; id: number; audioBuffer: ArrayBuffer }
  | {
      type: "process_audio";
      id: number;
      rawChannelBuffers: ArrayBuffer[];
      resampledBuffer: ArrayBuffer;
      sampleRate: number;
      applyGain: boolean;
    }
  | {
      type: "score_passage";
      id: number;
      listener1Raw: string;
      listener1LanguageUsed: string;
      listener1FallbackUsed: boolean;
      listener2Raw: string;
      elapsedSeconds: number;
      dict: PronunciationDict;
      retriesUsed: number;
      vocabSymbols?: string[];
      options?: { isSilent?: boolean };
    };

function post(message: Record<string, unknown>, transfer?: Transferable[]) {
  if (transfer && transfer.length > 0) {
    (self as unknown as Worker).postMessage(message, transfer);
  } else {
    (self as unknown as Worker).postMessage(message);
  }
}

function computeAggregateProgress(fallback: number): number {
  let loaded = 0;
  let total = 0;
  for (const entry of fileProgressMap.values()) {
    if (entry.total > 0) {
      loaded += Math.min(entry.loaded, entry.total);
      total += entry.total;
    }
  }
  if (total <= 0) return fallback;
  return Math.min(99, Math.round((loaded / total) * 100));
}

async function ensureModelLoaded(): Promise<AsrPipeline> {
  if (cachedAsr) return cachedAsr;
  if (loadPromise) return loadPromise;

  fileProgressMap.clear();
  let lastProgress = 1;
  post({
    type: "model_progress",
    progress: 1,
    stageLabel: "Initializing WebAssembly phoneme recognizer...",
  });

  loadPromise = (async () => {
    try {
      env.allowLocalModels = false;
      env.useBrowserCache = true;

      // Best-effort live vocab.json fetch to double-check exact model symbols.
      fetch(`https://huggingface.co/${MODEL_ID}/resolve/main/vocab.json`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: Record<string, number> | null) => {
          if (data && typeof data === "object") {
            const syms = Object.keys(data).filter(
              (s) => s !== " " && s !== "|" && !s.startsWith("[")
            );
            if (syms.length > 0) {
              vocabSymbols = syms;
              post({ type: "model_vocab", vocabSymbols });
            }
          }
        })
        .catch(() => {
          // Keep verified embedded SPEAKO_PHONEME_SYMBOLS.
        });

      const asr = (await pipeline("automatic-speech-recognition", MODEL_ID, {
        dtype: "q8",
        device: "wasm",
        progress_callback: (info: {
          status?: string;
          file?: string;
          loaded?: number;
          total?: number;
        }) => {
          if (info.status === "progress" && info.file) {
            if (
              typeof info.loaded === "number" &&
              typeof info.total === "number"
            ) {
              fileProgressMap.set(info.file, {
                loaded: info.loaded,
                total: info.total,
              });
            }
            lastProgress = Math.max(computeAggregateProgress(lastProgress), 1);
            const shortFile = info.file.split("/").pop() || info.file;
            post({
              type: "model_progress",
              progress: lastProgress,
              stageLabel: `Downloading ${shortFile}...`,
            });
          } else if (info.status === "download" && info.file) {
            const shortFile = info.file.split("/").pop() || info.file;
            post({
              type: "model_progress",
              progress: lastProgress,
              stageLabel: `Preparing ${shortFile}...`,
            });
          } else if (info.status === "ready") {
            lastProgress = 99;
            post({
              type: "model_progress",
              progress: 99,
              stageLabel: "Finalizing phoneme recognizer...",
            });
          }
        },
      })) as unknown as AsrPipeline;

      cachedAsr = asr;
      post({ type: "model_ready", vocabSymbols });
      return asr;
    } catch (err) {
      loadPromise = null;
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to load the browser phoneme recognizer.";
      post({ type: "model_error", error: msg });
      throw err;
    }
  })();

  return loadPromise;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;

  try {
    if (msg.type === "load") {
      await ensureModelLoaded();
      post({ type: "load_done", id: msg.id, vocabSymbols });
      return;
    }

    if (msg.type === "infer_phonemes") {
      const start = performance.now();
      const float32 = new Float32Array(msg.audioBuffer);
      if (float32.length === 0) {
        throw new Error("Audio buffer is empty for Listener 2.");
      }
      const asr = await ensureModelLoaded();
      const output = await asr(float32);
      const text = typeof output?.text === "string" ? output.text.trim() : "";
      const durationMs = Math.round(performance.now() - start);
      post({ type: "infer_result", id: msg.id, text, durationMs });
      return;
    }

    if (msg.type === "process_audio") {
      const start = performance.now();
      let rawPeak = 0;
      let maxClippedRatio = 0;
      for (const chBuf of msg.rawChannelBuffers) {
        const stats = measureRawLevelStats(new Float32Array(chBuf));
        if (stats.rawPeak > rawPeak) rawPeak = stats.rawPeak;
        if (stats.clippedRatio > maxClippedRatio) {
          maxClippedRatio = stats.clippedRatio;
        }
      }
      const rawStats: RawLevelStats = { rawPeak, clippedRatio: maxClippedRatio };
      const resampled = new Float32Array(msg.resampledBuffer);
      const processed = processAudioSamples(resampled, msg.sampleRate, {
        applyGain: msg.applyGain,
        rawStats,
      });
      const wavBlob = encodeMonoWav(processed.samples, msg.sampleRate);
      const wavBuffer = await wavBlob.arrayBuffer();
      const samplesBuffer = processed.samples.buffer;
      const durationMs = Math.round(performance.now() - start);

      post(
        {
          type: "process_audio_result",
          id: msg.id,
          samplesBuffer,
          wavBuffer,
          rawPeak: processed.rawPeak,
          clippedRatio: processed.clippedRatio,
          appliedGain: processed.appliedGain,
          padded: processed.padded,
          qualityIssue: processed.qualityIssue,
          qualityMessage: processed.qualityMessage,
          sampleRate: msg.sampleRate,
          durationMs,
        },
        [samplesBuffer, wavBuffer]
      );
      return;
    }

    if (msg.type === "score_passage") {
      const start = performance.now();
      const result = scorePassage(
        msg.listener1Raw,
        msg.listener1LanguageUsed,
        msg.listener1FallbackUsed,
        msg.listener2Raw,
        msg.elapsedSeconds,
        msg.dict,
        msg.retriesUsed,
        msg.vocabSymbols,
        msg.options
      );
      const durationMs = Math.round(performance.now() - start);
      post({ type: "score_passage_result", id: msg.id, result, durationMs });
      return;
    }
  } catch (err) {
    const error =
      err instanceof Error ? err.message : "Worker operation failed.";
    post({ type: "request_error", id: msg.id, error });
  }
};
