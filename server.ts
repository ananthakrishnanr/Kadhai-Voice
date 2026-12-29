import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { GoogleGenAI } from "@google/genai";

const PORT = 3000;
const app = express();

// Limit JSON payloads while allowing short passage 16 kHz mono WAV base64 (~2 MB/min).
app.use(express.json({ limit: "25mb" }));

// Dedicated v1beta client for Gemini speech models (TTS and transcription).
const GEMINI_TTS_MODEL = "gemini-3.8-flash-lite-tts";
const GEMINI_TTS_VOICE = "Kore";
const GEMINI_TTS_LANGUAGE = "en-US";
const GEMINI_STT_MODEL = "gemini-3.5-transcribe";

const TTS_MODEL = "bulbul:v3";
const TTS_VOICE = "priya";
const TTS_LANGUAGE = "en-IN";
const TTS_PACE = 0.9;
const ALLOWED_SARVAM_SPEAKERS = new Set(["priya", "kavya", "shubh"]);
const SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech";
const GROQ_TTS_MODEL = "canopylabs/orpheus-v1-english";
const GROQ_TTS_VOICE = "hannah";
const GROQ_TTS_URL = "https://api.groq.com/openai/v1/audio/speech";
const GROQ_TTS_MAX_CHUNK_CHARS = 199; // strictly under 200 characters
const GROQ_STT_MODEL = "whisper-large-v3-turbo";
const GROQ_STT_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const SARVAM_STT_MODEL = "saaras:v4";
const SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text";
const MAX_TTS_CHARS = 2499; // strictly under 2500 characters
const GEMINI_FALLBACK_TIMEOUT_MS = 8000;
const GROQ_FALLBACK_TIMEOUT_MS = 8000;
const SARVAM_STT_MAX_CHUNK_SECONDS = 27.5; // strictly under 28 seconds

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
    retryOptions: {
      attempts: 1,
    },
  },
});

const NO_RETRY_REQUEST_OPTIONS = {
  maxRetries: 0,
  retries: { strategy: "none" as const },
};

const modelRateLimitCooldowns = new Map<
  string,
  { untilMs: number; error: string }
>();

function getActiveCooldown(
  model: string
): { remainingSeconds: number; error: string } | null {
  const entry = modelRateLimitCooldowns.get(model);
  if (!entry) return null;
  const remainingMs = entry.untilMs - Date.now();
  if (remainingMs <= 0) {
    modelRateLimitCooldowns.delete(model);
    return null;
  }
  return {
    remainingSeconds: Math.ceil(remainingMs / 1000),
    error: entry.error,
  };
}

function recordCooldown(
  model: string,
  retryAfterSeconds: number | null,
  error: string,
  defaultSeconds = 60
): number {
  const waitSeconds =
    retryAfterSeconds !== null && retryAfterSeconds > 0
      ? retryAfterSeconds
      : defaultSeconds;
  modelRateLimitCooldowns.set(model, {
    untilMs: Date.now() + waitSeconds * 1000,
    error,
  });
  return waitSeconds;
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  // Prevent unhandled rejection if the underlying promise fails after timeout wins.
  promise.catch(() => {});
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(
        `${label} timed out after ${Math.round(ms / 1000)}s.`
      ) as Error & { isTimeout?: boolean; status?: number };
      err.isTimeout = true;
      err.status = 504;
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

const ALLOWED_LANGUAGES = new Set(["en-IN", "en-US"]);
const FORBIDDEN_FIELDS = [
  "targetText",
  "target",
  "passage",
  "expectedText",
  "vocabulary",
  "customVocabulary",
  "phrases",
  "hints",
];

function isLanguageUnsupportedError(err: unknown): boolean {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : JSON.stringify(err ?? "");
  const lower = message.toLowerCase();
  return (
    (lower.includes("en-in") || lower.includes("language")) &&
    (lower.includes("unsupported") ||
      lower.includes("not supported") ||
      lower.includes("invalid") ||
      lower.includes("unrecognized"))
  );
}

function isRateLimitError(err: unknown): boolean {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : JSON.stringify(err ?? "");
  const lower = message.toLowerCase();
  const status =
    err && typeof err === "object" && "status" in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  return (
    status === 429 ||
    lower.includes("429") ||
    lower.includes("rate limit") ||
    lower.includes("rate_limit") ||
    lower.includes("resource_exhausted") ||
    lower.includes("too many requests") ||
    lower.includes("quota")
  );
}

function isDailyLimitError(err: unknown): boolean {
  const message = extractFullErrorMessage(err);
  return /per\s*day|per_day|daily\s+(?:limit|quota)|requests?\s+per\s+day|\brpd\b|quota\s+exceeded.*day/i.test(
    message
  );
}

function extractErrorStatus(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const obj = err as {
    status?: unknown;
    statusCode?: unknown;
    code?: unknown;
    response?: { status?: unknown };
  };
  if (typeof obj.status === "number") return obj.status;
  if (typeof obj.statusCode === "number") return obj.statusCode;
  if (typeof obj.response?.status === "number") return obj.response.status;
  if (typeof obj.code === "number" && obj.code >= 400 && obj.code <= 599) {
    return obj.code;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/\b(4\d\d|5\d\d)\b/);
  return match ? Number(match[1]) : null;
}

function extractFullErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message || String(err);
  }
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function parseRetryAfterHeaderValue(raw: unknown): number | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const str = String(raw).trim();
  if (!str) return null;
  const num = Number(str);
  if (Number.isFinite(num) && num >= 0) {
    return Math.ceil(num);
  }
  const dateMs = Date.parse(str);
  if (Number.isFinite(dateMs)) {
    const delta = Math.ceil((dateMs - Date.now()) / 1000);
    return delta > 0 ? delta : 0;
  }
  return null;
}

function parseRetryAfterSeconds(err: unknown): number | null {
  if (err && typeof err === "object") {
    const obj = err as {
      retryAfter?: unknown;
      retryAfterSeconds?: unknown;
      headers?: { get?: (k: string) => string | null } | Record<string, unknown>;
      response?: { headers?: Record<string, unknown> };
    };
    const direct =
      parseRetryAfterHeaderValue(obj.retryAfterSeconds) ??
      parseRetryAfterHeaderValue(obj.retryAfter);
    if (direct !== null) return direct;

    if (obj.headers && typeof obj.headers === "object") {
      if (
        "get" in obj.headers &&
        typeof obj.headers.get === "function"
      ) {
        const hdr = parseRetryAfterHeaderValue(obj.headers.get("retry-after"));
        if (hdr !== null) return hdr;
      } else {
        const map = obj.headers as Record<string, unknown>;
        const hdr =
          parseRetryAfterHeaderValue(map["retry-after"]) ??
          parseRetryAfterHeaderValue(map["Retry-After"]);
        if (hdr !== null) return hdr;
      }
    }

    if (obj.response?.headers && typeof obj.response.headers === "object") {
      const hdr =
        parseRetryAfterHeaderValue(obj.response.headers["retry-after"]) ??
        parseRetryAfterHeaderValue(obj.response.headers["Retry-After"]);
      if (hdr !== null) return hdr;
    }
  }

  const msg = extractFullErrorMessage(err);
  const hmsMatch = msg.match(
    /(?:retry|try\s+again)\s+(?:in|after)\s+(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?\s*(?:(\d+(?:\.\d+)?)\s*s)?\b/i
  );
  if (hmsMatch && (hmsMatch[1] || hmsMatch[2] || hmsMatch[3])) {
    const hrs = Number(hmsMatch[1] || 0);
    const mins = Number(hmsMatch[2] || 0);
    const secs = Number(hmsMatch[3] || 0);
    const total = Math.ceil(hrs * 3600 + mins * 60 + secs);
    if (Number.isFinite(total) && total > 0) {
      return total;
    }
  }
  const patterns: Array<{ regex: RegExp; mult: number }> = [
    { regex: /retryDelay["'\s:=]+(\d+(?:\.\d+)?)s/i, mult: 1 },
    { regex: /retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s)\b/i, mult: 1 },
    { regex: /try\s+again\s+in\s+(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s)\b/i, mult: 1 },
    { regex: /retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|m)\b/i, mult: 60 },
    { regex: /try\s+again\s+in\s+(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|m)\b/i, mult: 60 },
    { regex: /retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i, mult: 3600 },
    { regex: /try\s+again\s+in\s+(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i, mult: 3600 },
  ];
  for (const { regex, mult } of patterns) {
    const m = msg.match(regex);
    if (m) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val > 0) {
        return Math.ceil(val * mult);
      }
    }
  }
  return null;
}

function logSpeechRequest(params: {
  endpoint: string;
  text: string;
  model: string;
  durationMs: number;
  status: number;
  outcome: string;
  error?: string | null;
}) {
  const clean = params.text.replace(/\s+/g, " ").trim();
  const preview = clean.length > 80 ? `${clean.slice(0, 80)}…` : clean;
  const errSuffix = params.error ? ` error=${JSON.stringify(params.error)}` : "";
  console.log(
    `[TTS] endpoint=${params.endpoint} outcome=${params.outcome} text=${JSON.stringify(preview)} model=${params.model} timeMs=${params.durationMs} status=${params.status}${errSuffix}`
  );
}

interface TtsAudioCachePayload {
  audioBase64: string;
  mimeType: string;
  voice: string;
  languageUsed: string;
  model: string;
  provider: "gemini" | "groq" | "sarvam";
  pace: number;
  generationMs: number;
}

interface TtsTimingsCachePayload {
  wordTimings: RawWordTiming[];
  timingsAvailable: boolean;
  timingsError: string | null;
  timingMs: number;
}

const MAX_TTS_CACHE_ENTRIES = 64;
const ttsServerCache = new Map<string, TtsAudioCachePayload>();
const ttsInFlight = new Map<string, Promise<TtsAudioCachePayload>>();
const ttsTimingsCache = new Map<string, TtsTimingsCachePayload>();
const ttsTimingsInFlight = new Map<string, Promise<TtsTimingsCachePayload>>();

function buildTtsCacheKey(
  cleanText: string,
  provider: "gemini" | "groq" | "sarvam",
  model: string,
  voice: string,
  pace: number
): string {
  return `${provider}::${model}::${voice}::pace=${pace.toFixed(1)}::${cleanText}`;
}

/**
 * Strips bracketed vocal directions and markup for Groq Orpheus TTS.
 */
function cleanTextForGroqTts(input: string): string {
  return input
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/[·•\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Splits text at sentence boundaries into chunks strictly under maxChars (200).
 */
function splitTextForGroqTts(
  text: string,
  maxChars = GROQ_TTS_MAX_CHUNK_CHARS
): string[] {
  const clean = cleanTextForGroqTts(text);
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const sentences =
    clean.match(/[^.!?]+[.!?]+["'”’)]*|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ??
    [clean];

  const chunks: string[] = [];
  let current = "";

  const pushWordSafe = (segment: string) => {
    const words = segment.split(/\s+/).filter(Boolean);
    let buf = "";
    for (const word of words) {
      if (word.length > maxChars) {
        if (buf) {
          chunks.push(buf);
          buf = "";
        }
        for (let i = 0; i < word.length; i += maxChars) {
          chunks.push(word.slice(i, i + maxChars));
        }
        continue;
      }
      const next = buf ? `${buf} ${word}` : word;
      if (next.length <= maxChars) {
        buf = next;
      } else {
        if (buf) chunks.push(buf);
        buf = word;
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      pushWordSafe(sentence);
      continue;
    }
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Cleans text for Sarvam bulbul:v3: strips syllable dots, zero-width chars,
 * and markup, and ends single spelling words with a full stop.
 */
function normalizeTextForSarvam(input: string): string {
  let clean = input
    .replace(/<[^>]*>/g, "")
    .replace(/[·•\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  const isSingleWord = !/\s/.test(clean);
  if (isSingleWord && !/[.!?]$/.test(clean)) {
    clean = `${clean}.`;
  }
  return clean;
}

function storeBoundedCache<T>(map: Map<string, T>, key: string, value: T): void {
  if (!map.has(key) && map.size >= MAX_TTS_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

function isValidBase64Audio(base64: string): boolean {
  const cleanBase64 = base64.replace(/\s+/g, "");
  return cleanBase64.length > 0 && /^[A-Za-z0-9+/=]+$/.test(cleanBase64);
}

function extractTranscriptText(interaction: unknown): string {
  if (!interaction || typeof interaction !== "object") {
    return "";
  }
  const obj = interaction as {
    output_text?: string;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };
  if (typeof obj.output_text === "string" && obj.output_text.trim().length > 0) {
    return obj.output_text.trim();
  }
  if (Array.isArray(obj.steps)) {
    const parts: string[] = [];
    for (const step of obj.steps) {
      if (step?.type === "model_output" && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item?.type === "text" && typeof item.text === "string") {
            parts.push(item.text);
          }
        }
      }
    }
    return parts.join(" ").trim();
  }
  return "";
}

interface RawWordTiming {
  word: string;
  start: number;
  end: number;
}

function parseTimeValue(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) {
    return val;
  }
  if (typeof val === "string") {
    const trimmed = val.trim().toLowerCase();
    if (trimmed.endsWith("ms")) {
      const n = Number(trimmed.slice(0, -2));
      return Number.isFinite(n) ? n / 1000 : null;
    }
    if (trimmed.endsWith("s")) {
      const n = Number(trimmed.slice(0, -1));
      return Number.isFinite(n) ? n : null;
    }
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  if (val && typeof val === "object") {
    const rec = val as { seconds?: unknown; nanos?: unknown };
    const sec = Number(rec.seconds ?? 0);
    const nanos = Number(rec.nanos ?? 0);
    if (Number.isFinite(sec) && Number.isFinite(nanos)) {
      return sec + nanos / 1e9;
    }
  }
  return null;
}

function collectWordTimingsFromObject(
  node: unknown,
  found: RawWordTiming[],
  visited: Set<unknown>
): void {
  if (!node || typeof node !== "object" || visited.has(node)) return;
  visited.add(node);

  if (Array.isArray(node)) {
    for (const item of node) {
      collectWordTimingsFromObject(item, found, visited);
    }
    return;
  }

  const obj = node as Record<string, unknown>;

  // Recognise common word-timestamp annotation shapes returned by Gemini transcription.
  const wordVal =
    typeof obj.word === "string"
      ? obj.word
      : typeof obj.token === "string"
        ? obj.token
        : null;
  const startRaw =
    obj.start_offset ?? obj.startOffset ?? obj.start_time ?? obj.startTime ?? obj.start;
  const endRaw =
    obj.end_offset ?? obj.endOffset ?? obj.end_time ?? obj.endTime ?? obj.end;

  if (wordVal && wordVal.trim().length > 0 && startRaw !== undefined && endRaw !== undefined) {
    const start = parseTimeValue(startRaw);
    const end = parseTimeValue(endRaw);
    if (start !== null && end !== null && end >= start) {
      found.push({ word: wordVal.trim(), start, end });
      return;
    }
  }

  // Also check explicit word_info / words arrays inside annotations or text segments.
  for (const key of Object.keys(obj)) {
    if (key === "data") continue; // skip base64 audio payloads
    collectWordTimingsFromObject(obj[key], found, visited);
  }
}

function extractWordTimings(interaction: unknown): RawWordTiming[] {
  const found: RawWordTiming[] = [];
  collectWordTimingsFromObject(interaction, found, new Set());
  // Ensure chronological non-overlapping order
  found.sort((a, b) => a.start - b.start || a.end - b.end);
  return found;
}

function wrapRawPcmInWav(pcmBuffer: Buffer, sampleRate = 24000): Buffer {
  const dataByteLength = pcmBuffer.length;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + dataByteLength, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // byte rate
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write("data", 36, "ascii");
  header.writeUInt32LE(dataByteLength, 40);
  return Buffer.concat([header, pcmBuffer]);
}

function ensurePlayableWav(
  audioBase64: string,
  mimeType: string | undefined
): { base64: string; mimeType: string } {
  const buf = Buffer.from(audioBase64, "base64");
  const isRiffWav =
    buf.length >= 12 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WAVE";

  if (isRiffWav) {
    return { base64: audioBase64, mimeType: "audio/wav" };
  }

  const lowerMime = (mimeType || "").toLowerCase();
  if (
    lowerMime.includes("l16") ||
    lowerMime.includes("pcm") ||
    !lowerMime ||
    lowerMime === "audio/wav"
  ) {
    // Parse sample rate if present (e.g., audio/l16;rate=24000)
    const rateMatch = lowerMime.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
    const wrapped = wrapRawPcmInWav(
      buf,
      Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 24000
    );
    return { base64: wrapped.toString("base64"), mimeType: "audio/wav" };
  }

  return { base64: audioBase64, mimeType: mimeType || "audio/wav" };
}

interface ParsedWav {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcmData: Buffer;
}

function parsePcmWavBuffer(wavBuffer: Buffer): ParsedWav | null {
  if (
    wavBuffer.length < 44 ||
    wavBuffer.toString("ascii", 0, 4) !== "RIFF" ||
    wavBuffer.toString("ascii", 8, 12) !== "WAVE"
  ) {
    return null;
  }

  let offset = 12;
  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 16000;
  let bitsPerSample = 16;
  let pcmData: Buffer | null = null;

  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString("ascii", offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(wavBuffer.length, dataStart + chunkSize);

    if (chunkId === "fmt " && chunkSize >= 16 && dataEnd - dataStart >= 16) {
      audioFormat = wavBuffer.readUInt16LE(dataStart);
      numChannels = wavBuffer.readUInt16LE(dataStart + 2);
      sampleRate = wavBuffer.readUInt32LE(dataStart + 4);
      bitsPerSample = wavBuffer.readUInt16LE(dataStart + 14);
    } else if (chunkId === "data") {
      pcmData = wavBuffer.subarray(dataStart, dataEnd);
      break;
    }

    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  if (
    !pcmData ||
    audioFormat !== 1 ||
    numChannels < 1 ||
    sampleRate <= 0 ||
    bitsPerSample !== 16
  ) {
    return null;
  }

  return { sampleRate, numChannels, bitsPerSample, pcmData };
}

function encodePcmWavBuffer(
  pcmData: Buffer,
  sampleRate: number,
  numChannels: number,
  bitsPerSample: number
): Buffer {
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcmData.length, 40);
  return Buffer.concat([header, pcmData]);
}

/**
 * Splits a PCM WAV buffer into chunks strictly under 28 seconds, preferring quiet pauses.
 */
function splitWavBufferAtPauses(
  wavBuffer: Buffer,
  maxChunkSeconds = SARVAM_STT_MAX_CHUNK_SECONDS
): Buffer[] {
  const parsed = parsePcmWavBuffer(wavBuffer);
  if (!parsed) {
    return [wavBuffer];
  }

  const { sampleRate, numChannels, bitsPerSample, pcmData } = parsed;
  const bytesPerFrame = numChannels * (bitsPerSample / 8);
  const totalFrames = Math.floor(pcmData.length / bytesPerFrame);
  const maxChunkFrames = Math.max(
    1,
    Math.floor(maxChunkSeconds * sampleRate)
  );

  if (totalFrames <= maxChunkFrames) {
    return [wavBuffer];
  }

  // Compute RMS energy in 50 ms windows to find quiet pauses between words/sentences.
  const windowFrames = Math.max(1, Math.round(sampleRate * 0.05));
  const numWindows = Math.ceil(totalFrames / windowFrames);
  const rms = new Float32Array(numWindows);
  let maxRms = 0;

  for (let w = 0; w < numWindows; w++) {
    const startFrame = w * windowFrames;
    const endFrame = Math.min(totalFrames, startFrame + windowFrames);
    let sumSq = 0;
    let count = 0;
    for (let f = startFrame; f < endFrame; f++) {
      const byteOffset = f * bytesPerFrame;
      if (byteOffset + 1 < pcmData.length) {
        const sample = pcmData.readInt16LE(byteOffset) / 32768;
        sumSq += sample * sample;
        count++;
      }
    }
    const val = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rms[w] = val;
    if (val > maxRms) maxRms = val;
  }

  // Smooth over 4 adjacent windows (~200 ms) so short stop-consonant closures aren't mistaken for pauses.
  const smoothed = new Float32Array(numWindows);
  for (let w = 0; w < numWindows; w++) {
    let acc = 0;
    let cnt = 0;
    for (let k = Math.max(0, w - 1); k <= Math.min(numWindows - 1, w + 2); k++) {
      acc += rms[k];
      cnt++;
    }
    smoothed[w] = cnt > 0 ? acc / cnt : 0;
  }

  const pauseThreshold = Math.max(0.008, maxRms * 0.12);
  const chunks: Buffer[] = [];
  let cursorFrame = 0;

  while (cursorFrame < totalFrames) {
    const remaining = totalFrames - cursorFrame;
    if (remaining <= maxChunkFrames) {
      const slice = pcmData.subarray(
        cursorFrame * bytesPerFrame,
        totalFrames * bytesPerFrame
      );
      chunks.push(
        encodePcmWavBuffer(slice, sampleRate, numChannels, bitsPerSample)
      );
      break;
    }

    const hardEndFrame = cursorFrame + maxChunkFrames;
    const preferredMinFrame = Math.min(
      hardEndFrame - windowFrames,
      cursorFrame + Math.floor(sampleRate * 16)
    );
    const fallbackMinFrame = Math.min(
      hardEndFrame - windowFrames,
      cursorFrame + Math.floor(sampleRate * 10)
    );

    const startWin = Math.max(0, Math.floor(preferredMinFrame / windowFrames));
    const endWin = Math.min(
      numWindows - 1,
      Math.floor(hardEndFrame / windowFrames) - 1
    );

    // Prefer the latest quiet pause window inside the target tail; else the quietest window overall.
    let splitFrame = -1;
    let quietestWin = endWin;
    let quietestVal = Number.POSITIVE_INFINITY;

    for (let w = endWin; w >= startWin; w--) {
      if (smoothed[w] <= pauseThreshold) {
        splitFrame = Math.min(hardEndFrame, (w + 1) * windowFrames);
        break;
      }
      if (smoothed[w] < quietestVal) {
        quietestVal = smoothed[w];
        quietestWin = w;
      }
    }

    if (splitFrame === -1) {
      const fbStartWin = Math.max(
        0,
        Math.floor(fallbackMinFrame / windowFrames)
      );
      for (let w = endWin; w >= fbStartWin; w--) {
        if (smoothed[w] < quietestVal) {
          quietestVal = smoothed[w];
          quietestWin = w;
        }
      }
      splitFrame = Math.min(
        hardEndFrame,
        Math.max(cursorFrame + windowFrames, (quietestWin + 1) * windowFrames)
      );
    }

    if (splitFrame <= cursorFrame) {
      splitFrame = hardEndFrame;
    }

    const slice = pcmData.subarray(
      cursorFrame * bytesPerFrame,
      splitFrame * bytesPerFrame
    );
    chunks.push(
      encodePcmWavBuffer(slice, sampleRate, numChannels, bitsPerSample)
    );
    cursorFrame = splitFrame;
  }

  return chunks;
}

async function runVerbatimTranscription(
  audioBase64: string,
  languageCode: string,
  withWordTimestamps = false,
  mimeType = "audio/wav"
) {
  // Strictly VERBATIM mode, no SMART mode, no custom vocabulary, no target text.
  const modeConfig: Record<string, unknown> = { type: "verbatim" };
  if (withWordTimestamps) {
    modeConfig.timestamp_granularities = ["word"];
  }

  const requestBody: Record<string, unknown> = {
    model: GEMINI_STT_MODEL,
    input: [
      {
        type: "audio",
        data: audioBase64,
        mime_type: mimeType,
      },
    ],
    generation_config: {
      transcription_config: {
        language_codes: [languageCode],
        mode: modeConfig,
      },
    },
    store: false,
  };

  return await withTimeout(
    audioAi.interactions.create(
      requestBody as unknown as Parameters<typeof audioAi.interactions.create>[0],
      NO_RETRY_REQUEST_OPTIONS
    ),
    GEMINI_FALLBACK_TIMEOUT_MS,
    "Gemini transcription"
  );
}

interface ServerAttemptReport {
  provider: "gemini" | "groq" | "sarvam";
  ok: boolean;
  called: boolean;
  error?: string | null;
  retryAfterSeconds?: number | null;
  rateLimitHeaders?: Record<string, string> | null;
}

const ALLOWED_SERVICE_MODES = new Set(["auto", "gemini", "groq", "sarvam"]);

function extractRateLimitHeaders(
  rawHeaders: unknown
): Record<string, string> | null {
  if (!rawHeaders || typeof rawHeaders !== "object") return null;
  const result: Record<string, string> = {};
  const keepHeader = (name: string, value: unknown) => {
    const lower = name.toLowerCase();
    if (
      lower === "retry-after" ||
      lower.includes("ratelimit-remaining") ||
      lower.includes("ratelimit-limit") ||
      lower.includes("ratelimit-reset")
    ) {
      if (typeof value === "string" && value.trim().length > 0) {
        result[lower] = value.trim();
      }
    }
  };

  if ("forEach" in rawHeaders && typeof rawHeaders.forEach === "function") {
    try {
      (rawHeaders as Headers).forEach((value, key) => keepHeader(key, value));
    } catch {
      return null;
    }
  } else {
    for (const [key, value] of Object.entries(rawHeaders as Record<string, unknown>)) {
      keepHeader(key, value);
    }
  }

  return Object.keys(result).length > 0 ? result : null;
}

function extractHeadersFromError(err: unknown): Record<string, string> | null {
  if (!err || typeof err !== "object") return null;
  const obj = err as { headers?: unknown; response?: { headers?: unknown } };
  return (
    extractRateLimitHeaders(obj.headers) ??
    extractRateLimitHeaders(obj.response?.headers)
  );
}

async function runGroqTranscription(
  cleanBase64: string
): Promise<{ transcript: string; rateLimitHeaders: Record<string, string> | null }> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      "Groq transcription service is not configured (GROQ_API_KEY missing)."
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  const wavBuffer = Buffer.from(cleanBase64, "base64");
  const audioArray = new Uint8Array(wavBuffer);
  const form = new FormData();
  form.append(
    "file",
    new Blob([audioArray], { type: "audio/wav" }),
    "recording.wav"
  );
  form.append("model", GROQ_STT_MODEL);
  form.append("language", "en");
  form.append("temperature", "0");
  // Strictly no prompt, target text, or colour words ever appended.

  const controller = new AbortController();
  const abortTimer = setTimeout(() => {
    controller.abort();
  }, GROQ_FALLBACK_TIMEOUT_MS);

  try {
    const groqRes = await withTimeout(
      fetch(GROQ_STT_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        body: form,
        signal: controller.signal,
      }),
      GROQ_FALLBACK_TIMEOUT_MS,
      "Groq transcription"
    );

    const rawBody = await groqRes.text();
    if (!groqRes.ok) {
      let detail = rawBody.trim();
      try {
        const parsed = JSON.parse(rawBody) as {
          error?: { message?: string } | string;
          message?: string;
        };
        if (typeof parsed.error === "string") {
          detail = parsed.error;
        } else if (
          parsed.error &&
          typeof parsed.error === "object" &&
          parsed.error.message
        ) {
          detail = parsed.error.message;
        } else if (parsed.message) {
          detail = parsed.message;
        }
      } catch {
        // Keep raw body text.
      }
      const err = new Error(
        detail || `Groq transcription returned HTTP ${groqRes.status}.`
      ) as Error & { status?: number; headers?: Headers };
      err.status = groqRes.status;
      err.headers = groqRes.headers;
      throw err;
    }

    let payload: { text?: unknown };
    try {
      payload = JSON.parse(rawBody) as { text?: unknown };
    } catch {
      throw new Error("Groq transcription returned invalid JSON.");
    }

    const transcript =
      typeof payload.text === "string"
        ? payload.text.replace(/\s+/g, " ").trim()
        : "";
    if (!transcript) {
      const err = new Error(
        "Groq whisper-large-v3-turbo returned an empty transcript."
      ) as Error & { status?: number };
      err.status = 502;
      throw err;
    }

    return {
      transcript,
      rateLimitHeaders: extractRateLimitHeaders(groqRes.headers),
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      const timeoutErr = new Error(
        `Groq transcription timed out after ${Math.round(GROQ_FALLBACK_TIMEOUT_MS / 1000)}s.`
      ) as Error & { isTimeout?: boolean; status?: number };
      timeoutErr.isTimeout = true;
      timeoutErr.status = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(abortTimer);
  }
}

async function runSarvamTranscription(
  cleanBase64: string,
  languageCode: string
): Promise<{
  transcript: string;
  chunksUsed: number;
  rateLimitHeaders: Record<string, string> | null;
}> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      "Sarvam transcription service is not configured (SARVAM_API_KEY missing)."
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  const wavBuffer = Buffer.from(cleanBase64, "base64");
  const chunks = splitWavBufferAtPauses(wavBuffer, SARVAM_STT_MAX_CHUNK_SECONDS);
  const parts: string[] = [];
  let lastHeaders: Record<string, string> | null = null;

  for (let i = 0; i < chunks.length; i++) {
    const form = new FormData();
    const audioArray = new Uint8Array(chunks[i]);
    form.append(
      "file",
      new Blob([audioArray], { type: "audio/wav" }),
      `chunk-${i + 1}.wav`
    );
    form.append("model", SARVAM_STT_MODEL);
    form.append("mode", "verbatim");
    form.append("language_code", languageCode || "en-IN");

    const sarvamRes = await fetch(SARVAM_STT_URL, {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
      },
      body: form,
    });

    lastHeaders = extractRateLimitHeaders(sarvamRes.headers) ?? lastHeaders;
    const rawBody = await sarvamRes.text();
    if (!sarvamRes.ok) {
      let detail = rawBody.trim();
      try {
        const parsed = JSON.parse(rawBody) as {
          error?: { message?: string } | string;
          message?: string;
          detail?: string;
        };
        if (typeof parsed.error === "string") {
          detail = parsed.error;
        } else if (
          parsed.error &&
          typeof parsed.error === "object" &&
          parsed.error.message
        ) {
          detail = parsed.error.message;
        } else if (parsed.message) {
          detail = parsed.message;
        } else if (parsed.detail) {
          detail =
            typeof parsed.detail === "string"
              ? parsed.detail
              : JSON.stringify(parsed.detail);
        }
      } catch {
        // Keep raw body text.
      }
      const err = new Error(
        detail || `Sarvam transcription returned HTTP ${sarvamRes.status}.`
      ) as Error & { status?: number; headers?: Headers };
      err.status = sarvamRes.status;
      err.headers = sarvamRes.headers;
      throw err;
    }

    let payload: { transcript?: unknown };
    try {
      payload = JSON.parse(rawBody) as { transcript?: unknown };
    } catch {
      throw new Error("Sarvam transcription returned invalid JSON.");
    }

    const chunkText =
      typeof payload.transcript === "string" ? payload.transcript.trim() : "";
    if (chunkText) {
      parts.push(chunkText);
    }
  }

  const transcript = parts.join(" ").replace(/\s+/g, " ").trim();
  if (!transcript) {
    const err = new Error(
      "Sarvam saaras:v4 returned an empty transcript."
    ) as Error & { status?: number };
    err.status = 502;
    throw err;
  }

  return { transcript, chunksUsed: chunks.length, rateLimitHeaders: lastHeaders };
}

app.post("/api/transcribe", async (req, res) => {
  try {
    const body = req.body;
    if (!body || typeof body !== "object") {
      res.status(400).json({ error: "Invalid request body." });
      return;
    }

    // Refuse any attempt to bias transcription with target text or custom vocabulary.
    for (const key of FORBIDDEN_FIELDS) {
      if (key in body && body[key] !== undefined && body[key] !== null) {
        res.status(400).json({
          error: `Field "${key}" is not permitted on verbatim transcription requests.`,
        });
        return;
      }
    }

    const { audioBase64, mimeType, language, preferredProvider } = body as {
      audioBase64?: unknown;
      mimeType?: unknown;
      language?: unknown;
      preferredProvider?: unknown;
    };

    const mode: "auto" | "gemini" | "groq" | "sarvam" =
      typeof preferredProvider === "string" &&
      ALLOWED_SERVICE_MODES.has(preferredProvider)
        ? (preferredProvider as "auto" | "gemini" | "groq" | "sarvam")
        : "auto";
    const isAuto = mode === "auto";
    const attempts: ServerAttemptReport[] = [];

    if (typeof audioBase64 !== "string" || audioBase64.trim().length === 0) {
      res.status(400).json({ error: "No audio data was provided." });
      return;
    }

    if (mimeType !== "audio/wav") {
      res.status(400).json({
        error: "Audio must be converted to 16 kHz mono WAV (audio/wav) before transcription.",
      });
      return;
    }

    // Basic base64 sanity validation without writing or logging audio bytes.
    const cleanBase64 = audioBase64.replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
      res.status(400).json({ error: "Audio data is not valid base64." });
      return;
    }
    const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
    if (approxBytes < 44) {
      res.status(400).json({ error: "Recorded audio appears to be empty." });
      return;
    }
    if (approxBytes > 16 * 1024 * 1024) {
      res.status(413).json({ error: "Audio recording exceeds the 16 MB limit." });
      return;
    }

    const requestedLang =
      typeof language === "string" && ALLOWED_LANGUAGES.has(language)
        ? language
        : "en-IN";

    let geminiError: string | null = null;
    let geminiStatus: number | null = null;
    let geminiRetryAfter: number | null = null;
    let groqError: string | null = null;
    let groqStatus: number | null = null;
    let groqRetryAfter: number | null = null;
    let sarvamError: string | null = null;
    let sarvamStatus: number | null = null;
    let sarvamRetryAfter: number | null = null;

    // 1. Gemini (Auto or manual Gemini)
    if (isAuto || mode === "gemini") {
      const activeCooldown = getActiveCooldown(GEMINI_STT_MODEL);
      if (!process.env.GEMINI_API_KEY) {
        geminiError = "GEMINI_API_KEY is not configured.";
        geminiStatus = 503;
        attempts.push({
          provider: "gemini",
          ok: false,
          called: false,
          error: geminiError,
        });
      } else if (activeCooldown) {
        geminiError = `Skipped Gemini (quota cooldown active for ${activeCooldown.remainingSeconds}s): ${activeCooldown.error}`;
        geminiStatus = 429;
        geminiRetryAfter = activeCooldown.remainingSeconds;
        attempts.push({
          provider: "gemini",
          ok: false,
          called: false,
          error: geminiError,
          retryAfterSeconds: activeCooldown.remainingSeconds,
        });
      } else {
        try {
          const interaction = await runVerbatimTranscription(
            cleanBase64,
            requestedLang
          );
          const transcript = extractTranscriptText(interaction);
          if (transcript) {
            attempts.push({
              provider: "gemini",
              ok: true,
              called: true,
            });
            res.json({
              transcript,
              languageUsed: requestedLang,
              fallbackUsed: false,
              mode: "verbatim",
              provider: "gemini",
              model: GEMINI_STT_MODEL,
              chunksUsed: 1,
              attempts,
            });
            return;
          }
          geminiError = "Gemini transcription returned an empty transcript.";
          geminiStatus = 502;
          attempts.push({
            provider: "gemini",
            ok: false,
            called: true,
            error: geminiError,
          });
        } catch (err) {
          const fullMessage = extractFullErrorMessage(err);
          const status = extractErrorStatus(err);
          const headers = extractHeadersFromError(err);
          geminiError = fullMessage;
          geminiStatus = status;

          if (isRateLimitError(err) || status === 429) {
            const daily = isDailyLimitError(err);
            const parsedRetry = parseRetryAfterSeconds(err);
            const waitSeconds = recordCooldown(
              GEMINI_STT_MODEL,
              parsedRetry,
              fullMessage,
              daily ? 3600 : 60
            );
            geminiRetryAfter = waitSeconds;
            attempts.push({
              provider: "gemini",
              ok: false,
              called: true,
              error: fullMessage,
              retryAfterSeconds: waitSeconds,
              rateLimitHeaders: headers,
            });
            console.log(
              `[Transcribe] Gemini rate-limited (${waitSeconds}s cooldown)${isAuto ? `, switching immediately to Groq ${GROQ_STT_MODEL}` : " (manual mode)"}`
            );
          } else {
            attempts.push({
              provider: "gemini",
              ok: false,
              called: true,
              error: fullMessage,
              rateLimitHeaders: headers,
            });
            console.log(
              `[Transcribe] Gemini failed (${fullMessage})${isAuto ? `, switching immediately to Groq ${GROQ_STT_MODEL}` : " (manual mode)"}`
            );
          }
        }
      }

      if (!isAuto) {
        const responseStatus =
          geminiStatus && geminiStatus >= 400 && geminiStatus <= 599
            ? geminiStatus
            : 502;
        if (geminiRetryAfter !== null) {
          res.setHeader("Retry-After", String(geminiRetryAfter));
        }
        res.status(responseStatus).json({
          error: geminiError || "Gemini transcription failed.",
          geminiError: geminiError || "unavailable",
          status: responseStatus,
          retryAfterSeconds: geminiRetryAfter,
          provider: null,
          attempts,
        });
        return;
      }
    }

    // 2. Groq whisper-large-v3-turbo (Auto fallback or manual Groq)
    if (isAuto || mode === "groq") {
      const activeGroqCooldown = getActiveCooldown(GROQ_STT_MODEL);
      if (!process.env.GROQ_API_KEY?.trim()) {
        groqError = "GROQ_API_KEY is not configured.";
        groqStatus = 503;
        attempts.push({
          provider: "groq",
          ok: false,
          called: false,
          error: groqError,
        });
      } else if (activeGroqCooldown) {
        groqError = `Skipped Groq (quota cooldown active for ${activeGroqCooldown.remainingSeconds}s): ${activeGroqCooldown.error}`;
        groqStatus = 429;
        groqRetryAfter = activeGroqCooldown.remainingSeconds;
        attempts.push({
          provider: "groq",
          ok: false,
          called: false,
          error: groqError,
          retryAfterSeconds: activeGroqCooldown.remainingSeconds,
        });
      } else {
        try {
          const groq = await runGroqTranscription(cleanBase64);
          attempts.push({
            provider: "groq",
            ok: true,
            called: true,
            rateLimitHeaders: groq.rateLimitHeaders,
          });
          console.log(
            `[Transcribe] provider=groq model=${GROQ_STT_MODEL} fallbackUsed=${isAuto}`
          );
          res.json({
            transcript: groq.transcript,
            languageUsed: "en",
            fallbackUsed: isAuto,
            mode: "verbatim",
            provider: "groq",
            model: GROQ_STT_MODEL,
            chunksUsed: 1,
            geminiError: isAuto ? geminiError : null,
            attempts,
          });
          return;
        } catch (err) {
          const fullMessage = extractFullErrorMessage(err);
          const status = extractErrorStatus(err);
          const headers = extractHeadersFromError(err);
          groqError = fullMessage;
          groqStatus = status;

          if (isRateLimitError(err) || status === 429) {
            const daily = isDailyLimitError(err);
            const parsedRetry = parseRetryAfterSeconds(err);
            const waitSeconds = recordCooldown(
              GROQ_STT_MODEL,
              parsedRetry,
              fullMessage,
              daily ? 3600 : 60
            );
            groqRetryAfter = waitSeconds;
            attempts.push({
              provider: "groq",
              ok: false,
              called: true,
              error: fullMessage,
              retryAfterSeconds: waitSeconds,
              rateLimitHeaders: headers,
            });
            console.log(
              `[Transcribe] Groq rate-limited (${waitSeconds}s cooldown)${isAuto ? `, switching immediately to Sarvam ${SARVAM_STT_MODEL}` : " (manual mode)"}`
            );
          } else {
            attempts.push({
              provider: "groq",
              ok: false,
              called: true,
              error: fullMessage,
              rateLimitHeaders: headers,
            });
            console.log(
              `[Transcribe] Groq failed (${fullMessage})${isAuto ? `, switching immediately to Sarvam ${SARVAM_STT_MODEL}` : " (manual mode)"}`
            );
          }
        }
      }

      if (!isAuto) {
        const responseStatus =
          groqStatus && groqStatus >= 400 && groqStatus <= 599
            ? groqStatus
            : 502;
        if (groqRetryAfter !== null) {
          res.setHeader("Retry-After", String(groqRetryAfter));
        }
        res.status(responseStatus).json({
          error: groqError || "Groq transcription failed.",
          groqError: groqError || "unavailable",
          status: responseStatus,
          retryAfterSeconds: groqRetryAfter,
          provider: null,
          attempts,
        });
        return;
      }
    }

    // 3. Sarvam saaras:v4 (Auto fallback or manual Sarvam)
    try {
      const sarvam = await runSarvamTranscription(cleanBase64, requestedLang);
      attempts.push({
        provider: "sarvam",
        ok: true,
        called: true,
        rateLimitHeaders: sarvam.rateLimitHeaders,
      });
      console.log(
        `[Transcribe] provider=sarvam model=${SARVAM_STT_MODEL} chunks=${sarvam.chunksUsed} fallbackUsed=${isAuto}`
      );
      res.json({
        transcript: sarvam.transcript,
        languageUsed: requestedLang,
        fallbackUsed: isAuto,
        mode: "verbatim",
        provider: "sarvam",
        model: SARVAM_STT_MODEL,
        chunksUsed: sarvam.chunksUsed,
        geminiError: isAuto ? geminiError : null,
        groqError: isAuto ? groqError : null,
        attempts,
      });
      return;
    } catch (sarvamErr) {
      const sarvamMessage = extractFullErrorMessage(sarvamErr);
      const parsedStatus = extractErrorStatus(sarvamErr) ?? 502;
      const headers = extractHeadersFromError(sarvamErr);
      sarvamError = sarvamMessage;
      sarvamStatus = parsedStatus;
      if (isRateLimitError(sarvamErr) || parsedStatus === 429) {
        sarvamRetryAfter = parseRetryAfterSeconds(sarvamErr);
      }
      attempts.push({
        provider: "sarvam",
        ok: false,
        called: process.env.SARVAM_API_KEY?.trim() ? true : false,
        error: sarvamMessage,
        retryAfterSeconds: sarvamRetryAfter,
        rateLimitHeaders: headers,
      });
      if (!isAuto) {
        const responseStatus =
          sarvamStatus >= 400 && sarvamStatus <= 599 ? sarvamStatus : 502;
        if (sarvamRetryAfter !== null) {
          res.setHeader("Retry-After", String(sarvamRetryAfter));
        }
        res.status(responseStatus).json({
          error: sarvamMessage,
          sarvamError: sarvamMessage,
          status: responseStatus,
          retryAfterSeconds: sarvamRetryAfter,
          provider: null,
          attempts,
        });
        return;
      }
      const combinedError = `All transcription services failed. Gemini: ${geminiError || "unavailable"} | Groq: ${groqError || "unavailable"} | Sarvam: ${sarvamError}`;
      console.error(`[Transcribe] ${combinedError}`);
      const responseStatus =
        geminiStatus === 429 && groqStatus === 429 && sarvamStatus === 429
          ? 429
          : 502;
      res.status(responseStatus).json({
        error: combinedError,
        geminiError: geminiError || "unavailable",
        groqError: groqError || "unavailable",
        sarvamError,
        status: responseStatus,
        provider: null,
        attempts,
      });
    }
  } catch (err) {
    const fullMessage = extractFullErrorMessage(err);
    const status = extractErrorStatus(err) ?? 502;
    console.error(`[Transcribe] unexpected error status=${status}`, fullMessage);
    res.status(status >= 400 && status <= 599 ? status : 502).json({
      error: `Transcription request failed: ${fullMessage}`,
      status,
    });
  }
});

async function generateGeminiTts(cleanText: string): Promise<TtsAudioCachePayload> {
  const genStart = Date.now();
  const requestBody: Record<string, unknown> = {
    model: GEMINI_TTS_MODEL,
    input: [
      {
        type: "text",
        text: cleanText,
        annotations: [
          {
            type: "speech_metadata",
            style:
              "Clear, warm, calm teacher speaking English naturally for an 8 to 10 year old child.",
          },
        ],
      },
    ],
    response_format: { type: "audio" },
    generation_config: {
      speech_config: [
        {
          language: GEMINI_TTS_LANGUAGE,
          voice: GEMINI_TTS_VOICE,
        },
      ],
    },
    store: false,
  };

  const interaction = await withTimeout(
    audioAi.interactions.create(
      requestBody as unknown as Parameters<typeof audioAi.interactions.create>[0],
      NO_RETRY_REQUEST_OPTIONS
    ),
    GEMINI_FALLBACK_TIMEOUT_MS,
    "Gemini TTS"
  );

  const outputAudio = (
    interaction as {
      output_audio?: { data?: string; mime_type?: string };
    }
  )?.output_audio;
  const rawBase64 =
    typeof outputAudio?.data === "string"
      ? outputAudio.data.replace(/\s+/g, "")
      : "";
  if (!rawBase64) {
    throw new Error("Gemini TTS returned empty audio.");
  }

  const playable = ensurePlayableWav(rawBase64, outputAudio?.mime_type);
  if (!isValidBase64Audio(playable.base64)) {
    throw new Error("Gemini TTS returned invalid base64 audio.");
  }

  return {
    audioBase64: playable.base64,
    mimeType: playable.mimeType,
    voice: GEMINI_TTS_VOICE,
    languageUsed: GEMINI_TTS_LANGUAGE,
    model: GEMINI_TTS_MODEL,
    provider: "gemini",
    pace: 1.0,
    generationMs: Date.now() - genStart,
  };
}

async function generateSarvamTts(
  cleanText: string,
  speaker = TTS_VOICE,
  pace = TTS_PACE
): Promise<
  TtsAudioCachePayload & { rateLimitHeaders?: Record<string, string> | null }
> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      "Sarvam speech service is not configured (SARVAM_API_KEY missing)."
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  const sarvamText = normalizeTextForSarvam(cleanText);
  // Per current Sarvam REST API docs (docs.sarvam.ai), POST /text-to-speech uses
  // `language_code` (WebSocket configs use `target_language_code`).
  const requestPayload = {
    text: sarvamText,
    language_code: TTS_LANGUAGE,
    speaker,
    model: TTS_MODEL,
    pace,
    output_audio_codec: "wav",
  };

  console.log(
    `[TTS] Sarvam request POST ${SARVAM_TTS_URL} headers={"Content-Type":"application/json","api-subscription-key":"[REDACTED]"} body=${JSON.stringify(requestPayload)}`
  );

  const genStart = Date.now();
  const sarvamRes = await fetch(SARVAM_TTS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify(requestPayload),
  });

  const rawBody = await sarvamRes.text();
  if (!sarvamRes.ok) {
    let detail = rawBody.trim();
    try {
      const parsed = JSON.parse(rawBody) as {
        error?: { message?: string } | string;
        message?: string;
        detail?: string;
      };
      if (typeof parsed.error === "string") {
        detail = parsed.error;
      } else if (
        parsed.error &&
        typeof parsed.error === "object" &&
        parsed.error.message
      ) {
        detail = parsed.error.message;
      } else if (parsed.message) {
        detail = parsed.message;
      } else if (parsed.detail) {
        detail =
          typeof parsed.detail === "string"
            ? parsed.detail
            : JSON.stringify(parsed.detail);
      }
    } catch {
      // Keep raw text response verbatim.
    }

    const err = new Error(
      detail || `Sarvam TTS returned HTTP ${sarvamRes.status}.`
    ) as Error & {
      status?: number;
      headers?: Headers;
    };
    err.status = sarvamRes.status;
    err.headers = sarvamRes.headers;
    throw err;
  }

  let payload: { audios?: unknown };
  try {
    payload = JSON.parse(rawBody) as { audios?: unknown };
  } catch {
    throw new Error("Sarvam TTS returned invalid JSON.");
  }

  const firstAudio =
    Array.isArray(payload.audios) && typeof payload.audios[0] === "string"
      ? payload.audios[0].trim()
      : "";

  if (!firstAudio) {
    throw new Error("Sarvam TTS returned no audio in audios[0].");
  }

  // Strip any optional data URL prefix / whitespace; do NOT add another WAV header.
  const base64Audio = firstAudio
    .replace(/^data:audio\/[a-z0-9.+-]+;base64,/i, "")
    .replace(/\s+/g, "");

  if (!isValidBase64Audio(base64Audio)) {
    throw new Error("Sarvam TTS returned invalid base64 audio.");
  }

  return {
    audioBase64: base64Audio,
    mimeType: "audio/wav",
    voice: speaker,
    languageUsed: TTS_LANGUAGE,
    model: TTS_MODEL,
    provider: "sarvam",
    pace,
    generationMs: Date.now() - genStart,
    rateLimitHeaders: extractRateLimitHeaders(sarvamRes.headers),
  };
}

async function generateGroqTts(
  cleanText: string
): Promise<
  TtsAudioCachePayload & { rateLimitHeaders?: Record<string, string> | null }
> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      "Groq speech service is not configured (GROQ_API_KEY missing)."
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  const chunks = splitTextForGroqTts(cleanText, GROQ_TTS_MAX_CHUNK_CHARS);
  if (chunks.length === 0) {
    throw new Error("No clean English text left for Groq TTS.");
  }

  const genStart = Date.now();
  const wavBuffers: Buffer[] = [];
  let lastHeaders: Record<string, string> | null = null;

  for (let i = 0; i < chunks.length; i++) {
    const requestPayload = {
      model: GROQ_TTS_MODEL,
      input: chunks[i],
      voice: GROQ_TTS_VOICE,
      response_format: "wav",
    };

    console.log(
      `[TTS] Groq request POST ${GROQ_TTS_URL} headers={"Content-Type":"application/json","Authorization":"[REDACTED]"} chunk=${i + 1}/${chunks.length} body=${JSON.stringify(requestPayload)}`
    );

    const groqRes = await fetch(GROQ_TTS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestPayload),
    });

    if (!groqRes.ok) {
      const rawBody = await groqRes.text();
      let detail = rawBody.trim();
      try {
        const parsed = JSON.parse(rawBody) as {
          error?: { message?: string } | string;
          message?: string;
        };
        if (typeof parsed.error === "string") {
          detail = parsed.error;
        } else if (
          parsed.error &&
          typeof parsed.error === "object" &&
          parsed.error.message
        ) {
          detail = parsed.error.message;
        } else if (parsed.message) {
          detail = parsed.message;
        }
      } catch {
        // Keep raw body text.
      }
      const err = new Error(
        detail || `Groq TTS returned HTTP ${groqRes.status}.`
      ) as Error & { status?: number; headers?: Headers };
      err.status = groqRes.status;
      err.headers = groqRes.headers;
      throw err;
    }

    lastHeaders = extractRateLimitHeaders(groqRes.headers) ?? lastHeaders;
    const buf = Buffer.from(await groqRes.arrayBuffer());
    if (buf.length < 44) {
      throw new Error("Groq TTS returned empty or invalid WAV audio.");
    }
    wavBuffers.push(buf);
  }

  let finalWav: Buffer;
  if (wavBuffers.length === 1) {
    finalWav = wavBuffers[0];
  } else {
    const parsedChunks = wavBuffers.map((b) => parsePcmWavBuffer(b));
    if (parsedChunks.some((p) => !p)) {
      throw new Error("Groq TTS returned multi-chunk non-PCM WAV audio that cannot be joined.");
    }
    const first = parsedChunks[0]!;
    const compatible = parsedChunks.every(
      (p) =>
        p!.sampleRate === first.sampleRate &&
        p!.numChannels === first.numChannels &&
        p!.bitsPerSample === first.bitsPerSample
    );
    if (!compatible) {
      throw new Error("Groq TTS chunks returned mismatched WAV formats.");
    }
    const mergedPcm = Buffer.concat(parsedChunks.map((p) => p!.pcmData));
    finalWav = encodePcmWavBuffer(
      mergedPcm,
      first.sampleRate,
      first.numChannels,
      first.bitsPerSample
    );
  }

  return {
    audioBase64: finalWav.toString("base64"),
    mimeType: "audio/wav",
    voice: GROQ_TTS_VOICE,
    languageUsed: "en",
    model: GROQ_TTS_MODEL,
    provider: "groq",
    pace: 1.0,
    generationMs: Date.now() - genStart,
    rateLimitHeaders: lastHeaders,
  };
}

// Natural voice endpoint: Gemini TTS -> Groq Orpheus -> Sarvam AI bulbul:v3.
app.post("/api/tts", async (req, res) => {
  const reqStart = Date.now();
  let loggedText = "";
  try {
    const body = req.body;
    if (!body || typeof body !== "object") {
      const errorMsg = "Invalid request body.";
      logSpeechRequest({
        endpoint: "/api/tts",
        text: loggedText,
        model: GEMINI_TTS_MODEL,
        durationMs: Date.now() - reqStart,
        status: 400,
        outcome: "error",
        error: errorMsg,
      });
      res.status(400).json({ error: errorMsg, status: 400, retryable: false });
      return;
    }

    const { text, force, provider, speaker, pace } = body as {
      text?: unknown;
      force?: unknown;
      provider?: unknown;
      speaker?: unknown;
      pace?: unknown;
    };

    if (typeof text !== "string" || text.trim().length === 0) {
      const errorMsg = "Text is required to generate speech.";
      logSpeechRequest({
        endpoint: "/api/tts",
        text: "",
        model: GEMINI_TTS_MODEL,
        durationMs: Date.now() - reqStart,
        status: 400,
        outcome: "error",
        error: errorMsg,
      });
      res.status(400).json({ error: errorMsg, status: 400, retryable: false });
      return;
    }

    const cleanText = text.trim();
    loggedText = cleanText;
    if (cleanText.length > MAX_TTS_CHARS) {
      const errorMsg = `Text chunk must be under 2500 characters (got ${cleanText.length}).`;
      logSpeechRequest({
        endpoint: "/api/tts",
        text: cleanText,
        model: GEMINI_TTS_MODEL,
        durationMs: Date.now() - reqStart,
        status: 400,
        outcome: "error",
        error: errorMsg,
      });
      res.status(400).json({ error: errorMsg, status: 400, retryable: false });
      return;
    }

    const mode: "auto" | "gemini" | "groq" | "sarvam" =
      typeof provider === "string" && ALLOWED_SERVICE_MODES.has(provider)
        ? (provider as "auto" | "gemini" | "groq" | "sarvam")
        : "auto";
    const isAuto = mode === "auto";
    const sarvamOnly = mode === "sarvam";
    const attempts: ServerAttemptReport[] = [];

    const sarvamSpeaker =
      typeof speaker === "string" && ALLOWED_SARVAM_SPEAKERS.has(speaker)
        ? speaker
        : TTS_VOICE;
    const sarvamPace =
      typeof pace === "number" && Number.isFinite(pace) && pace >= 0.5 && pace <= 2.0
        ? Math.round(pace * 10) / 10
        : TTS_PACE;

    const forceRefresh = Boolean(force);
    const geminiCacheKey = buildTtsCacheKey(
      cleanText,
      "gemini",
      GEMINI_TTS_MODEL,
      GEMINI_TTS_VOICE,
      1.0
    );
    const groqCacheKey = buildTtsCacheKey(
      cleanText,
      "groq",
      GROQ_TTS_MODEL,
      GROQ_TTS_VOICE,
      1.0
    );
    const sarvamCacheKey = buildTtsCacheKey(
      cleanText,
      "sarvam",
      TTS_MODEL,
      sarvamSpeaker,
      sarvamPace
    );

    if (!forceRefresh) {
      const cached =
        mode === "gemini"
          ? ttsServerCache.get(geminiCacheKey)
          : mode === "groq"
            ? ttsServerCache.get(groqCacheKey)
            : mode === "sarvam"
              ? ttsServerCache.get(sarvamCacheKey)
              : ttsServerCache.get(geminiCacheKey) ??
                ttsServerCache.get(groqCacheKey);
      if (cached) {
        logSpeechRequest({
          endpoint: "/api/tts",
          text: cleanText,
          model: cached.model,
          durationMs: Date.now() - reqStart,
          status: 200,
          outcome: "server-cache-hit",
        });
        res.json({
          ...cached,
          cached: true,
          fallbackUsed: isAuto && cached.provider !== "gemini",
          attempts,
        });
        return;
      }
    }

    let geminiError: string | null = null;
    let geminiStatus: number | null = null;
    let geminiRetryAfter: number | null = null;
    let groqError: string | null = null;
    let groqStatus: number | null = null;
    let groqRetryAfter: number | null = null;

    // 1. Gemini TTS (Auto or manual Gemini)
    if (isAuto || mode === "gemini") {
      const activeGeminiCooldown = getActiveCooldown(GEMINI_TTS_MODEL);
      if (!process.env.GEMINI_API_KEY) {
        geminiError = "GEMINI_API_KEY is not configured.";
        geminiStatus = 503;
        attempts.push({
          provider: "gemini",
          ok: false,
          called: false,
          error: geminiError,
        });
      } else if (activeGeminiCooldown) {
        geminiError = `Skipped Gemini TTS (quota cooldown active for ${activeGeminiCooldown.remainingSeconds}s): ${activeGeminiCooldown.error}`;
        geminiStatus = 429;
        geminiRetryAfter = activeGeminiCooldown.remainingSeconds;
        attempts.push({
          provider: "gemini",
          ok: false,
          called: false,
          error: geminiError,
          retryAfterSeconds: activeGeminiCooldown.remainingSeconds,
        });
      } else {
        try {
          let inFlight = forceRefresh ? undefined : ttsInFlight.get(geminiCacheKey);
          if (!inFlight) {
            inFlight = generateGeminiTts(cleanText).then((entry) => {
              storeBoundedCache(ttsServerCache, geminiCacheKey, entry);
              return entry;
            });
            ttsInFlight.set(geminiCacheKey, inFlight);
            const cleanup = () => {
              if (ttsInFlight.get(geminiCacheKey) === inFlight) {
                ttsInFlight.delete(geminiCacheKey);
              }
            };
            inFlight.then(cleanup, cleanup);
          }
          const generated = await inFlight;
          attempts.push({ provider: "gemini", ok: true, called: true });
          logSpeechRequest({
            endpoint: "/api/tts",
            text: cleanText,
            model: generated.model,
            durationMs: Date.now() - reqStart,
            status: 200,
            outcome: isAuto ? "generated" : "generated-gemini-direct",
          });
          res.json({
            ...generated,
            cached: false,
            fallbackUsed: false,
            attempts,
          });
          return;
        } catch (err) {
          const fullMessage = extractFullErrorMessage(err);
          const status = extractErrorStatus(err);
          const headers = extractHeadersFromError(err);
          geminiError = fullMessage;
          geminiStatus = status;
          if (isRateLimitError(err) || status === 429) {
            const daily = isDailyLimitError(err);
            const waitSeconds = recordCooldown(
              GEMINI_TTS_MODEL,
              parseRetryAfterSeconds(err),
              fullMessage,
              daily ? 3600 : 60
            );
            geminiRetryAfter = waitSeconds;
            attempts.push({
              provider: "gemini",
              ok: false,
              called: true,
              error: fullMessage,
              retryAfterSeconds: waitSeconds,
              rateLimitHeaders: headers,
            });
            console.log(
              `[TTS] Gemini rate-limited (${waitSeconds}s cooldown)${isAuto ? `, switching immediately to Groq ${GROQ_TTS_MODEL}` : " (manual mode)"}`
            );
          } else {
            attempts.push({
              provider: "gemini",
              ok: false,
              called: true,
              error: fullMessage,
              rateLimitHeaders: headers,
            });
            console.log(
              `[TTS] Gemini failed (${fullMessage})${isAuto ? `, switching immediately to Groq ${GROQ_TTS_MODEL}` : " (manual mode)"}`
            );
          }
        }
      }

      if (!isAuto) {
        const responseStatus =
          geminiStatus && geminiStatus >= 400 && geminiStatus <= 599
            ? geminiStatus
            : 502;
        if (geminiRetryAfter !== null) {
          res.setHeader("Retry-After", String(geminiRetryAfter));
        }
        res.status(responseStatus).json({
          error: geminiError || "Gemini speech generation failed.",
          geminiError: geminiError || "unavailable",
          status: responseStatus,
          retryable: responseStatus === 429,
          retryAfterSeconds: geminiRetryAfter,
          attempts,
        });
        return;
      }
    }

    // 2. Groq orpheus-v1-english (Auto fallback or manual Groq)
    if (isAuto || mode === "groq") {
      const activeGroqTtsCooldown = getActiveCooldown(GROQ_TTS_MODEL);
      if (!process.env.GROQ_API_KEY?.trim()) {
        groqError = "GROQ_API_KEY is not configured.";
        groqStatus = 503;
        attempts.push({
          provider: "groq",
          ok: false,
          called: false,
          error: groqError,
        });
      } else if (activeGroqTtsCooldown) {
        groqError = `Skipped Groq TTS (quota cooldown active for ${activeGroqTtsCooldown.remainingSeconds}s): ${activeGroqTtsCooldown.error}`;
        groqStatus = 429;
        groqRetryAfter = activeGroqTtsCooldown.remainingSeconds;
        attempts.push({
          provider: "groq",
          ok: false,
          called: false,
          error: groqError,
          retryAfterSeconds: activeGroqTtsCooldown.remainingSeconds,
        });
      } else {
        try {
          let groqHeaders: Record<string, string> | null = null;
          let inFlight = forceRefresh ? undefined : ttsInFlight.get(groqCacheKey);
          if (!inFlight) {
            inFlight = generateGroqTts(cleanText).then((entry) => {
              groqHeaders = entry.rateLimitHeaders ?? null;
              const { rateLimitHeaders: _rl, ...cacheEntry } = entry;
              storeBoundedCache(ttsServerCache, groqCacheKey, cacheEntry);
              return cacheEntry;
            });
            ttsInFlight.set(groqCacheKey, inFlight);
            const cleanup = () => {
              if (ttsInFlight.get(groqCacheKey) === inFlight) {
                ttsInFlight.delete(groqCacheKey);
              }
            };
            inFlight.then(cleanup, cleanup);
          }
          const generated = await inFlight;
          attempts.push({
            provider: "groq",
            ok: true,
            called: true,
            rateLimitHeaders: groqHeaders,
          });
          logSpeechRequest({
            endpoint: "/api/tts",
            text: cleanText,
            model: `${generated.model}:${GROQ_TTS_VOICE}`,
            durationMs: Date.now() - reqStart,
            status: 200,
            outcome: isAuto ? "generated-fallback-groq" : "generated-groq-direct",
          });
          res.json({
            ...generated,
            cached: false,
            fallbackUsed: isAuto,
            geminiError: isAuto ? geminiError : null,
            attempts,
          });
          return;
        } catch (err) {
          const fullMessage = extractFullErrorMessage(err);
          const status = extractErrorStatus(err);
          const headers = extractHeadersFromError(err);
          groqError = fullMessage;
          groqStatus = status;
          if (isRateLimitError(err) || status === 429) {
            const daily = isDailyLimitError(err);
            const waitSeconds = recordCooldown(
              GROQ_TTS_MODEL,
              parseRetryAfterSeconds(err),
              fullMessage,
              daily ? 3600 : 60
            );
            groqRetryAfter = waitSeconds;
            attempts.push({
              provider: "groq",
              ok: false,
              called: true,
              error: fullMessage,
              retryAfterSeconds: waitSeconds,
              rateLimitHeaders: headers,
            });
            console.log(
              `[TTS] Groq rate-limited (${waitSeconds}s cooldown)${isAuto ? `, switching immediately to Sarvam ${TTS_MODEL} (${sarvamSpeaker}, pace ${sarvamPace})` : " (manual mode)"}`
            );
          } else {
            attempts.push({
              provider: "groq",
              ok: false,
              called: true,
              error: fullMessage,
              rateLimitHeaders: headers,
            });
            console.log(
              `[TTS] Groq failed (${fullMessage})${isAuto ? `, switching immediately to Sarvam ${TTS_MODEL} (${sarvamSpeaker}, pace ${sarvamPace})` : " (manual mode)"}`
            );
          }
        }
      }

      if (!isAuto) {
        const responseStatus =
          groqStatus && groqStatus >= 400 && groqStatus <= 599
            ? groqStatus
            : 502;
        if (groqRetryAfter !== null) {
          res.setHeader("Retry-After", String(groqRetryAfter));
        }
        res.status(responseStatus).json({
          error: groqError || "Groq speech generation failed.",
          groqError: groqError || "unavailable",
          status: responseStatus,
          retryable: responseStatus === 429,
          retryAfterSeconds: groqRetryAfter,
          attempts,
        });
        return;
      }

      // Auto mode order: saved Gemini/Groq clips -> Gemini -> Groq -> Browser -> Sarvam.
      // Do not call Sarvam automatically here; the client tries browser voice first
      // and requests provider="sarvam" only if the browser voice fails or times out.
      const autoStatus =
        geminiStatus === 429 && groqStatus === 429 ? 429 : 502;
      const autoRetryAfter =
        autoStatus === 429
          ? Math.min(
              geminiRetryAfter ?? Number.MAX_SAFE_INTEGER,
              groqRetryAfter ?? Number.MAX_SAFE_INTEGER
            )
          : null;
      const combinedAutoError = `Gemini and Groq voice services failed. Gemini: ${geminiError || "unavailable"} | Groq: ${groqError || "unavailable"}`;
      if (autoRetryAfter !== null && Number.isFinite(autoRetryAfter)) {
        res.setHeader("Retry-After", String(autoRetryAfter));
      }
      logSpeechRequest({
        endpoint: "/api/tts",
        text: cleanText,
        model: GEMINI_TTS_MODEL,
        durationMs: Date.now() - reqStart,
        status: autoStatus,
        outcome: "auto-fallback-to-browser",
        error: combinedAutoError,
      });
      res.status(autoStatus).json({
        error: combinedAutoError,
        geminiError: geminiError || "unavailable",
        groqError: groqError || "unavailable",
        status: autoStatus,
        retryable: autoStatus === 429,
        retryAfterSeconds:
          autoRetryAfter !== null && Number.isFinite(autoRetryAfter)
            ? autoRetryAfter
            : null,
        attempts,
      });
      return;
    }

    // 3. Sarvam bulbul:v3 (called only when explicitly requested with provider="sarvam")
    const activeSarvamCooldown = getActiveCooldown(TTS_MODEL);
    if (activeSarvamCooldown) {
      attempts.push({
        provider: "sarvam",
        ok: false,
        called: false,
        error: activeSarvamCooldown.error,
        retryAfterSeconds: activeSarvamCooldown.remainingSeconds,
      });
      const combinedError = sarvamOnly
        ? `Sarvam cooldown active (${activeSarvamCooldown.remainingSeconds}s): ${activeSarvamCooldown.error}`
        : `All voice services failed. Gemini: ${geminiError || "unavailable"} | Groq: ${groqError || "unavailable"} | Sarvam: Cooldown active (${activeSarvamCooldown.remainingSeconds}s): ${activeSarvamCooldown.error}`;
      res.setHeader("Retry-After", String(activeSarvamCooldown.remainingSeconds));
      res.status(429).json({
        error: combinedError,
        geminiError: sarvamOnly ? null : geminiError || "unavailable",
        groqError: sarvamOnly ? null : groqError || "unavailable",
        sarvamError: activeSarvamCooldown.error,
        status: 429,
        retryable: true,
        retryAfterSeconds: activeSarvamCooldown.remainingSeconds,
        attempts,
      });
      return;
    }

    try {
      let sarvamHeaders: Record<string, string> | null = null;
      let inFlight = forceRefresh ? undefined : ttsInFlight.get(sarvamCacheKey);
      if (!inFlight) {
        inFlight = generateSarvamTts(cleanText, sarvamSpeaker, sarvamPace).then((entry) => {
          sarvamHeaders = entry.rateLimitHeaders ?? null;
          const { rateLimitHeaders: _rl, ...cacheEntry } = entry;
          storeBoundedCache(ttsServerCache, sarvamCacheKey, cacheEntry);
          return cacheEntry;
        });
        ttsInFlight.set(sarvamCacheKey, inFlight);
        const cleanup = () => {
          if (ttsInFlight.get(sarvamCacheKey) === inFlight) {
            ttsInFlight.delete(sarvamCacheKey);
          }
        };
        inFlight.then(cleanup, cleanup);
      }
      const generated = await inFlight;
      attempts.push({
        provider: "sarvam",
        ok: true,
        called: true,
        rateLimitHeaders: sarvamHeaders,
      });
      logSpeechRequest({
        endpoint: "/api/tts",
        text: cleanText,
        model: `${generated.model}:${sarvamSpeaker}:pace=${sarvamPace}`,
        durationMs: Date.now() - reqStart,
        status: 200,
        outcome: sarvamOnly ? "generated-sarvam-direct" : "generated-fallback-sarvam",
      });
      res.json({
        ...generated,
        cached: false,
        fallbackUsed: !sarvamOnly,
        geminiError: sarvamOnly ? null : geminiError,
        groqError: sarvamOnly ? null : groqError,
        attempts,
      });
    } catch (sarvamErr) {
      const sarvamMessage =
        extractFullErrorMessage(sarvamErr) || "Sarvam speech generation failed.";
      const durationMs = Date.now() - reqStart;
      const sarvamStatus = extractErrorStatus(sarvamErr) ?? 502;
      const headers = extractHeadersFromError(sarvamErr);
      const responseStatus =
        sarvamStatus >= 400 && sarvamStatus <= 599 ? sarvamStatus : 502;
      const combinedError = sarvamOnly
        ? sarvamMessage
        : `All voice services failed. Gemini: ${geminiError || "unavailable"} | Groq: ${groqError || "unavailable"} | Sarvam: ${sarvamMessage}`;

      if (responseStatus === 429 || isRateLimitError(sarvamErr)) {
        const parsedSeconds = parseRetryAfterSeconds(sarvamErr);
        const waitSeconds = recordCooldown(TTS_MODEL, parsedSeconds, sarvamMessage);
        attempts.push({
          provider: "sarvam",
          ok: false,
          called: true,
          error: sarvamMessage,
          retryAfterSeconds: waitSeconds,
          rateLimitHeaders: headers,
        });
        res.setHeader("Retry-After", String(waitSeconds));
        logSpeechRequest({
          endpoint: "/api/tts",
          text: loggedText,
          model: TTS_MODEL,
          durationMs,
          status: 429,
          outcome: "rate-limited",
          error: combinedError,
        });
        res.status(429).json({
          error: combinedError,
          geminiError: sarvamOnly ? null : geminiError || "unavailable",
          groqError: sarvamOnly ? null : groqError || "unavailable",
          sarvamError: sarvamMessage,
          status: 429,
          retryable: true,
          retryAfterSeconds: waitSeconds,
          attempts,
        });
        return;
      }

      attempts.push({
        provider: "sarvam",
        ok: false,
        called: Boolean(process.env.SARVAM_API_KEY?.trim()),
        error: sarvamMessage,
        rateLimitHeaders: headers,
      });
      logSpeechRequest({
        endpoint: "/api/tts",
        text: loggedText,
        model: TTS_MODEL,
        durationMs,
        status: responseStatus,
        outcome: "error",
        error: combinedError,
      });
      res.status(responseStatus).json({
        error: combinedError,
        geminiError: sarvamOnly ? null : geminiError || "unavailable",
        groqError: sarvamOnly ? null : groqError || "unavailable",
        sarvamError: sarvamMessage,
        status: responseStatus,
        retryable: false,
        attempts,
      });
    }
  } catch (err) {
    const fullMessage =
      extractFullErrorMessage(err) || "Speech generation failed.";
    const durationMs = Date.now() - reqStart;
    logSpeechRequest({
      endpoint: "/api/tts",
      text: loggedText,
      model: GEMINI_TTS_MODEL,
      durationMs,
      status: 502,
      outcome: "error",
      error: fullMessage,
    });
    res.status(502).json({
      error: fullMessage,
      status: 502,
      retryable: false,
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  const distDir = path.resolve(process.cwd(), "dist");

  if (!isProd) {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Reading Check server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
