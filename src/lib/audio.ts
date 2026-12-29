import type {
  AppliedAudioSettings,
  RecordedAudioClip,
} from "../types";
import {
  encodeMonoWav,
  measureRawLevelStats,
  processAudioSamples,
  TARGET_SAMPLE_RATE,
  type ProcessedAudioResult,
  type RawLevelStats,
} from "./audioProcessing";
import { processAudioInWorker } from "./listener2";
import {
  getApiSettings,
  recordApiAttempts,
  type ApiProvider,
  type ServerAttemptReport,
} from "./apiSettings";

export {
  encodeMonoWav,
  measureRawLevelStats,
  processAudioSamples,
  type ProcessedAudioResult,
  type RawLevelStats,
};

export interface ConvertAudioOptions {
  applyGain?: boolean;
  appliedSettings?: AppliedAudioSettings;
}

/**
 * Decodes any browser-supported audio Blob/File, resamples to 16 kHz mono,
 * pads ~0.5 s around speech, checks quiet/clipping levels, and peak-normalizes.
 */
export async function convertBlobTo16kMonoWav(
  blob: Blob,
  sourceName = "recording.wav",
  options?: ConvertAudioOptions
): Promise<RecordedAudioClip> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();

  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const frameCount = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));

    const offlineCtx = new OfflineAudioContext(1, frameCount, TARGET_SAMPLE_RATE);
    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(offlineCtx.destination);
    source.start(0);

    const rendered = await offlineCtx.startRendering();
    const applyGain = options?.applyGain ?? true;

    if (typeof Worker !== "undefined") {
      // Transfer raw channel buffers and resampled mono buffer to the worker (zero copy back).
      const rawChannelBuffers: ArrayBuffer[] = [];
      for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
        rawChannelBuffers.push(decoded.getChannelData(ch).slice().buffer);
      }
      const resampledBuffer = rendered.getChannelData(0).slice().buffer;
      const workerResult = await processAudioInWorker(
        rawChannelBuffers,
        resampledBuffer,
        TARGET_SAMPLE_RATE,
        applyGain
      );
      const durationSeconds = workerResult.samples.length / TARGET_SAMPLE_RATE;

      return {
        wavBlob: workerResult.wavBlob,
        float32: workerResult.samples,
        sampleRate: TARGET_SAMPLE_RATE,
        durationSeconds,
        sourceName,
        appliedSettings: options?.appliedSettings,
        rawPeak: workerResult.rawPeak,
        clippedRatio: workerResult.clippedRatio,
        appliedGain: workerResult.appliedGain,
        padded: workerResult.padded,
        qualityIssue: workerResult.qualityIssue,
        qualityMessage: workerResult.qualityMessage,
      };
    }

    // Fallback when Worker is unavailable (e.g. non-browser test environments).
    let rawPeak = 0;
    let maxClippedRatio = 0;
    for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
      const stats = measureRawLevelStats(decoded.getChannelData(ch));
      if (stats.rawPeak > rawPeak) rawPeak = stats.rawPeak;
      if (stats.clippedRatio > maxClippedRatio) maxClippedRatio = stats.clippedRatio;
    }
    const rawStats: RawLevelStats = { rawPeak, clippedRatio: maxClippedRatio };
    const rawFloat32 = new Float32Array(rendered.getChannelData(0));
    const processed = processAudioSamples(rawFloat32, TARGET_SAMPLE_RATE, {
      applyGain,
      rawStats,
    });
    const wavBlob = encodeMonoWav(processed.samples, TARGET_SAMPLE_RATE);
    const durationSeconds = processed.samples.length / TARGET_SAMPLE_RATE;

    return {
      wavBlob,
      float32: processed.samples,
      sampleRate: TARGET_SAMPLE_RATE,
      durationSeconds,
      sourceName,
      appliedSettings: options?.appliedSettings,
      rawPeak: processed.rawPeak,
      clippedRatio: processed.clippedRatio,
      appliedGain: processed.appliedGain,
      padded: processed.padded,
      qualityIssue: processed.qualityIssue,
      qualityMessage: processed.qualityMessage,
    };
  } finally {
    await audioCtx.close().catch(() => {});
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(""));
}

export function formatAppliedSettingsSummary(
  settings?: AppliedAudioSettings
): string {
  if (!settings) return "Not reported by browser";
  const fmt = (label: string, val: boolean | null) =>
    `${label}: ${val === null ? "n/a" : val ? "on" : "off"}`;
  return [
    fmt("Noise suppression", settings.noiseSuppression),
    fmt("Echo cancellation", settings.echoCancellation),
    fmt("Auto gain", settings.autoGainControl),
  ].join(" · ");
}

export interface MicrophoneOptions {
  noiseProcessing?: boolean;
  applyGain?: boolean;
}

export interface MicrophoneSession {
  appliedSettings: AppliedAudioSettings;
  stop: () => Promise<RecordedAudioClip>;
  cancel: () => void;
}

export async function startMicrophoneRecording(
  options?: MicrophoneOptions
): Promise<MicrophoneSession> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone recording is not supported in this browser.");
  }

  const noiseProcessing = options?.noiseProcessing ?? true;
  const applyGain = options?.applyGain ?? noiseProcessing;

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      noiseSuppression: noiseProcessing,
      echoCancellation: noiseProcessing,
      autoGainControl: false,
    },
  });

  const track = stream.getAudioTracks()[0];
  const rawSettings = (track?.getSettings?.() ?? {}) as MediaTrackSettings & {
    autoGainControl?: boolean;
    noiseSuppression?: boolean;
    echoCancellation?: boolean;
  };

  const appliedSettings: AppliedAudioSettings = {
    noiseSuppression:
      typeof rawSettings.noiseSuppression === "boolean"
        ? rawSettings.noiseSuppression
        : null,
    echoCancellation:
      typeof rawSettings.echoCancellation === "boolean"
        ? rawSettings.echoCancellation
        : null,
    autoGainControl:
      typeof rawSettings.autoGainControl === "boolean"
        ? rawSettings.autoGainControl
        : null,
  };

  const preferredTypes = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  const supportedMime = preferredTypes.find(
    (t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)
  );

  const recorder = supportedMime
    ? new MediaRecorder(stream, { mimeType: supportedMime })
    : new MediaRecorder(stream);

  const chunks: Blob[] = [];
  const startTime = performance.now();

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  const stopTracks = () => {
    for (const t of stream.getTracks()) {
      t.stop();
    }
  };

  recorder.start(100);

  return {
    appliedSettings,
    stop: () =>
      new Promise<RecordedAudioClip>((resolve, reject) => {
        recorder.onerror = () => {
          stopTracks();
          reject(new Error("Recording encountered a microphone error."));
        };
        recorder.onstop = async () => {
          stopTracks();
          try {
            const rawBlob = new Blob(chunks, {
              type: recorder.mimeType || "audio/webm",
            });
            if (rawBlob.size === 0) {
              reject(new Error("No audio was captured. Please check your microphone and try again."));
              return;
            }
            const clip = await convertBlobTo16kMonoWav(
              rawBlob,
              "microphone-recording.wav",
              { applyGain, appliedSettings }
            );
            if (clip.durationSeconds <= 0.05) {
              const fallbackDuration = (performance.now() - startTime) / 1000;
              resolve({ ...clip, durationSeconds: fallbackDuration });
              return;
            }
            resolve(clip);
          } catch (err) {
            reject(
              err instanceof Error
                ? err
                : new Error("Failed to convert recording to 16 kHz mono WAV.")
            );
          }
        };
        try {
          if (recorder.state !== "inactive") {
            recorder.stop();
          } else {
            stopTracks();
            reject(new Error("Recorder was already stopped."));
          }
        } catch (err) {
          stopTracks();
          reject(err instanceof Error ? err : new Error("Failed to stop recording."));
        }
      }),
    cancel: () => {
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        // Ignore cleanup errors
      }
      stopTracks();
    },
  };
}

export interface TranscribeStatusUpdate {
  state: "waiting" | "requesting";
  waitSeconds?: number;
  message?: string;
}

export interface TranscribeOptions {
  onStatus?: (status: TranscribeStatusUpdate) => void;
}

export class TranscribeError extends Error {
  status: number;
  retryAfterSeconds: number | null;
  isDailyLimit: boolean;
  geminiError: string | null;
  groqError: string | null;
  sarvamError: string | null;
  manualProvider: ApiProvider | null;

  constructor(
    message: string,
    opts: {
      status?: number;
      retryAfterSeconds?: number | null;
      isDailyLimit?: boolean;
      geminiError?: string | null;
      groqError?: string | null;
      sarvamError?: string | null;
      manualProvider?: ApiProvider | null;
    } = {}
  ) {
    super(message);
    this.name = "TranscribeError";
    this.status = opts.status ?? 500;
    this.retryAfterSeconds = opts.retryAfterSeconds ?? null;
    this.isDailyLimit = Boolean(opts.isDailyLimit);
    this.geminiError = opts.geminiError ?? null;
    this.groqError = opts.groqError ?? null;
    this.sarvamError = opts.sarvamError ?? null;
    this.manualProvider = opts.manualProvider ?? null;
  }
}

export function isDailyLimitMessage(message: string): boolean {
  return /per\s*day|per_day|daily\s+(?:limit|quota)|requests?\s+per\s+day|\brpd\b|quota\s+exceeded.*day/i.test(
    message
  );
}

let transcribeQueueTail: Promise<void> = Promise.resolve();

function enqueueTranscribe<T>(job: () => Promise<T>): Promise<T> {
  const run = transcribeQueueTail.then(job, job);
  transcribeQueueTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

/**
 * Calls server-side Listener 1 endpoint (/api/transcribe) through one shared queue.
 * The server tries Gemini first, then Groq whisper-large-v3-turbo (language=en,
 * temperature=0, no prompt), then Sarvam saaras:v4 verbatim (chunked < 28s at pauses).
 * Moves immediately to the next service on error, rate limit, empty result, or 8s timeout.
 * Never sends target text, never saves audio.
 */
export async function callListener1Transcribe(
  clip: RecordedAudioClip,
  options?: TranscribeOptions
): Promise<{
  transcript: string;
  languageUsed: string;
  fallbackUsed: boolean;
  durationMs: number;
  provider: "gemini" | "groq" | "sarvam";
  model: string;
  chunksUsed: number;
  geminiError: string | null;
  groqError: string | null;
}> {
  const onStatus = options?.onStatus;
  const preferredProvider = getApiSettings().transcribeMode;
  const manualProvider: ApiProvider | null =
    preferredProvider === "auto" ? null : preferredProvider;
  const audioDurationSeconds = Math.max(0, clip.durationSeconds || 0);
  const start = performance.now();
  const audioBase64 = await blobToBase64(clip.wavBlob);

  return enqueueTranscribe(async () => {
    onStatus?.({ state: "requesting" });

    const response = await fetch("/api/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audioBase64,
        mimeType: "audio/wav",
        language: "en-IN",
        preferredProvider,
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as {
      transcript?: string;
      languageUsed?: string;
      fallbackUsed?: boolean;
      provider?: "gemini" | "groq" | "sarvam" | null;
      model?: string;
      chunksUsed?: number;
      geminiError?: string | null;
      groqError?: string | null;
      sarvamError?: string | null;
      error?: string;
      status?: number;
      isDailyLimit?: boolean;
      retryAfterSeconds?: number | null;
      attempts?: ServerAttemptReport[];
    };

    recordApiAttempts("transcription", payload.attempts, audioDurationSeconds);

    if (!response.ok) {
      const durationMs = Math.round(performance.now() - start);
      const geminiErr = payload.geminiError || null;
      const groqErr = payload.groqError || null;
      const sarvamErr = payload.sarvamError || null;
      const rawError =
        payload.error ||
        `Listener 1 transcription failed (HTTP ${response.status}).`;
      console.log(
        `[Listener 1] transcribe failed durationMs=${durationMs} status=${response.status}`
      );
      throw new TranscribeError(rawError, {
        status: response.status,
        retryAfterSeconds: payload.retryAfterSeconds ?? null,
        isDailyLimit: false,
        geminiError: geminiErr,
        groqError: groqErr,
        sarvamError: sarvamErr,
        manualProvider,
      });
    }

    if (!payload.transcript || !payload.transcript.trim()) {
      const durationMs = Math.round(performance.now() - start);
      console.log(`[Listener 1] transcribe empty durationMs=${durationMs}`);
      throw new TranscribeError(
        manualProvider
          ? `${manualProvider} returned an empty transcript.`
          : "All transcription services returned an empty transcript.",
        {
          status: 502,
          geminiError: payload.geminiError ?? "Empty transcript",
          groqError: payload.groqError ?? "Empty transcript",
          sarvamError: payload.sarvamError ?? "Empty transcript",
          manualProvider,
        }
      );
    }

    const durationMs = Math.round(performance.now() - start);
    const transcript = payload.transcript.trim();
    const provider: "gemini" | "groq" | "sarvam" =
      payload.provider === "sarvam"
        ? "sarvam"
        : payload.provider === "groq"
          ? "groq"
          : "gemini";
    const model =
      payload.model ||
      (provider === "sarvam"
        ? "saaras:v4"
        : provider === "groq"
          ? "whisper-large-v3-turbo"
          : "gemini-3.5-transcribe");
    console.log(
      `[Listener 1] transcribe finished provider=${provider} model=${model} chunks=${payload.chunksUsed ?? 1} durationMs=${durationMs} lang=${payload.languageUsed || "en-IN"} chars=${transcript.length}`
    );

    return {
      transcript,
      languageUsed: payload.languageUsed || "en-IN",
      fallbackUsed: Boolean(payload.fallbackUsed),
      durationMs,
      provider,
      model,
      chunksUsed: payload.chunksUsed ?? 1,
      geminiError: payload.geminiError ?? null,
      groqError: payload.groqError ?? null,
    };
  });
}
