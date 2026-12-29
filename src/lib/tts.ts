import {
  BASE_PLAYBACK_RATE_MULTIPLIER,
  PASSAGE_TEXT,
  SPELLING_WORDS,
} from "./constants";
import {
  deleteVoicesFromDb,
  getSavedVoiceByText,
  getVoiceFromDb,
  isSarvamDbEntry,
  listVoicesInDb,
  saveVoiceToDb,
  type StoredVoiceEntry,
} from "./voiceCache";
import {
  getApiSettings,
  recordApiAttempts,
  type ApiProvider,
  type ServerAttemptReport,
  type VoiceServiceChoice,
} from "./apiSettings";

export type TtsProvider = ApiProvider;

export const GEMINI_TTS_MODEL = "gemini-3.8-flash-lite-tts";
export const GEMINI_TTS_VOICE = "Kore";
export const GEMINI_TTS_SPEAKERS = [GEMINI_TTS_VOICE] as const;
export const GROQ_TTS_MODEL = "canopylabs/orpheus-v1-english";
export const GROQ_TTS_VOICE = "hannah";
export const GROQ_TTS_SPEAKERS = [GROQ_TTS_VOICE] as const;
export const TTS_MODEL = "bulbul:v3";
export const SARVAM_SPEAKERS = ["priya", "kavya", "shubh"] as const;
export type SarvamSpeaker = (typeof SARVAM_SPEAKERS)[number];
export const TTS_VOICE: SarvamSpeaker = "priya";
export const TTS_LANGUAGE = "en-IN";
export const TTS_PACE = 0.9;
export const LEAD_SILENCE_SECONDS = 0.3;
export const LEAD_SILENCE_MS = 300;
export const BROWSER_VOICE_START_TIMEOUT_MS = 3000;
export const MAX_TTS_CHUNK_CHARS = 2499; // strictly under 2500 characters

const SPEAKER_PREF_KEY = "reading-check-sarvam-speaker";
const SARVAM_MIGRATION_FLAG = "reading-check-sarvam-migrated-v2";

function loadSavedSpeaker(): SarvamSpeaker {
  if (typeof window === "undefined") return TTS_VOICE;
  try {
    const saved = window.localStorage.getItem(SPEAKER_PREF_KEY);
    if (saved && (SARVAM_SPEAKERS as readonly string[]).includes(saved)) {
      return saved as SarvamSpeaker;
    }
  } catch {
    // Ignore storage errors.
  }
  return TTS_VOICE;
}

let activeSarvamSpeaker: SarvamSpeaker = loadSavedSpeaker();

export function getSelectedSarvamSpeaker(): SarvamSpeaker {
  return activeSarvamSpeaker;
}

export function formatTtsProviderLabel(
  provider: TtsProvider | "browser"
): string {
  switch (provider) {
    case "gemini":
      return "Gemini";
    case "groq":
      return "Groq";
    case "sarvam":
      return "Sarvam";
    default:
      return "Browser";
  }
}

/**
 * The x1.1 playback multiplier applies ONLY to Gemini audio.
 * Groq, Sarvam, and browser audio play at the slider value (1.0 = 1.0).
 */
export function getPlaybackRateForProvider(
  sliderValue: number,
  provider: TtsProvider | "browser"
): number {
  const multiplier = provider === "gemini" ? BASE_PLAYBACK_RATE_MULTIPLIER : 1.0;
  return Math.round(sliderValue * multiplier * 100) / 100;
}

export function applyAudioPlaybackRate(
  audio: HTMLAudioElement,
  rate: number
): void {
  audio.defaultPlaybackRate = rate;
  audio.playbackRate = rate;
  audio.preservesPitch = true;
  const anyAudio = audio as HTMLAudioElement & {
    webkitPreservesPitch?: boolean;
    mozPreservesPitch?: boolean;
  };
  if ("webkitPreservesPitch" in anyAudio) anyAudio.webkitPreservesPitch = true;
  if ("mozPreservesPitch" in anyAudio) anyAudio.mozPreservesPitch = true;
}

/**
 * Waits until the HTML audio element has fully loaded (canplaythrough / HAVE_ENOUGH_DATA).
 */
export async function waitForAudioFullyLoaded(
  audio: HTMLAudioElement
): Promise<void> {
  if (audio.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error("Could not load generated audio for playback."));
    };
    const cleanup = () => {
      audio.removeEventListener("canplaythrough", onReady);
      audio.removeEventListener("error", onErr);
    };
    audio.addEventListener("canplaythrough", onReady);
    audio.addEventListener("error", onErr);
    audio.load();
  });
}

/**
 * Waits for full load, resets playback to time 0, sets rate + preservesPitch, and plays.
 */
export async function waitForAudioReadyAndPlay(
  audio: HTMLAudioElement,
  rate: number,
  shouldAbort?: () => boolean
): Promise<void> {
  await waitForAudioFullyLoaded(audio);
  if (shouldAbort?.()) return;
  audio.currentTime = 0;
  applyAudioPlaybackRate(audio, rate);
  await audio.play();
}

export interface WordTiming {
  word: string;
  start: number;
  end: number;
}

export interface GeneratedSpeechClip {
  cacheKey: string;
  audioUrl: string;
  audioBase64: string;
  mimeType: string;
  voice: string;
  model: string;
  provider: TtsProvider;
  pace: number;
  languageUsed: string;
  fallbackUsed: boolean;
  geminiError: string | null;
  groqError: string | null;
  wordTimings: WordTiming[];
  timingsAvailable: boolean;
  timingsChecked: boolean;
  timingsError: string | null;
  generationMs: number | null;
  timingMs: number | null;
  source: "memory" | "indexeddb" | "server-cache" | "generated";
}

export type VoiceItemStatus =
  | "idle"
  | "checking"
  | "generating"
  | "saved"
  | "stopped"
  | "error";

export interface SavedDbClipSummary {
  cacheKey: string;
  label: string;
  provider: TtsProvider;
  model: string;
  voice: string;
  pace: number;
  updatedAt: number;
}

export interface VoicePreloadItemState {
  id: string;
  label: string;
  kind: "word" | "passage";
  text: string;
  cacheKey: string;
  status: VoiceItemStatus;
  source: "none" | "indexeddb" | "generated";
  generationMs: number | null;
  error: string | null;
  errorStatus: number | null;
  retryAfterSeconds: number | null;
}

export interface SkippedServiceReason {
  provider: TtsProvider | "browser";
  reason: string;
}

export interface VoiceTestResult {
  status: number;
  ok: boolean;
  message: string;
  timeMs: number;
  model: string;
  voice: string;
  pace?: number;
  provider?: TtsProvider | "browser";
  requestedMode?: VoiceServiceChoice;
  actualRate?: number;
  reused?: boolean;
  fallbackUsed?: boolean;
  sampleLabel?: string;
  cacheKey?: string;
  skippedReasons?: SkippedServiceReason[];
}

export interface VoicePreloadState {
  status: "idle" | "loading" | "ready" | "partial";
  completed: number;
  processed: number;
  total: number;
  failedCount: number;
  rebuilding: boolean;
  activeSpeaker: SarvamSpeaker;
  activePace: number;
  stoppedReason: string | null;
  rateLimitMessage: string | null;
  rateLimitWaitSeconds: number | null;
  items: VoicePreloadItemState[];
  savedDbClips: SavedDbClipSummary[];
  lastTest: VoiceTestResult | null;
}

export function buildVoiceCacheKey(
  text: string,
  options: {
    provider?: TtsProvider;
    voice?: string;
    model?: string;
    pace?: number;
  } = {}
): string {
  const cleanText = text.trim();
  const model = options.model || TTS_MODEL;
  const provider = options.provider || inferProviderFromModel(model);
  const voice =
    options.voice ||
    (provider === "gemini"
      ? GEMINI_TTS_VOICE
      : provider === "groq"
        ? GROQ_TTS_VOICE
        : activeSarvamSpeaker);
  const pace =
    typeof options.pace === "number" && Number.isFinite(options.pace)
      ? options.pace
      : provider === "sarvam"
        ? TTS_PACE
        : 1.0;
  return `${provider}::${model}::${voice}::pace=${pace.toFixed(1)}::${cleanText}`;
}

/**
 * Splits a block of text into sentence strings.
 */
export function splitTextIntoSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const parts = normalized.match(/[^.!?]+[.!?]+["'”’)]*|[^.!?]+$/g) ?? [normalized];
  return parts.map((p) => p.trim()).filter(Boolean);
}

/**
 * Splits a long string into word-safe chunks strictly under maxChars.
 */
export function splitTextUnderLimit(
  text: string,
  maxChars = MAX_TTS_CHUNK_CHARS
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const words = clean.split(/\s+/);
  const chunks: string[] = [];
  let current = "";

  for (const word of words) {
    if (word.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      for (let i = 0; i < word.length; i += maxChars) {
        chunks.push(word.slice(i, i + maxChars));
      }
      continue;
    }

    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = word;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

function decodeBase64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

function writeAscii(bytes: Uint8Array, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    bytes[offset + i] = text.charCodeAt(i);
  }
}

/**
 * Prepends leading PCM silence to a RIFF/WAVE clip while emitting strictly
 * one single WAV header (never adds a second header). Returns the original
 * bytes unchanged if the input is not a parseable PCM WAV buffer.
 */
function prependSilenceToWavBytes(
  bytes: Uint8Array<ArrayBuffer>,
  silenceMs = LEAD_SILENCE_MS
): Uint8Array<ArrayBuffer> {
  if (silenceMs <= 0 || bytes.byteLength < 44) return bytes;
  if (
    readAscii(bytes, 0, 4) !== "RIFF" ||
    readAscii(bytes, 8, 4) !== "WAVE"
  ) {
    return bytes;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let blockAlign = 0;
  let dataOffset = -1;
  let dataSize = 0;
  let foundFmt = false;

  while (offset + 8 <= bytes.byteLength) {
    const chunkId = readAscii(bytes, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkDataStart = offset + 8;

    if (chunkId === "fmt " && chunkSize >= 16 && chunkDataStart + 16 <= bytes.byteLength) {
      audioFormat = view.getUint16(chunkDataStart, true);
      numChannels = view.getUint16(chunkDataStart + 2, true);
      sampleRate = view.getUint32(chunkDataStart + 4, true);
      blockAlign = view.getUint16(chunkDataStart + 12, true);
      bitsPerSample = view.getUint16(chunkDataStart + 14, true);
      if (audioFormat === 65534 && chunkSize >= 40 && chunkDataStart + 28 <= bytes.byteLength) {
        const subFormatTag = view.getUint16(chunkDataStart + 24, true);
        if (subFormatTag === 1) {
          audioFormat = 1;
        }
      }
      foundFmt = true;
    } else if (chunkId === "data") {
      dataOffset = chunkDataStart;
      dataSize = Math.min(chunkSize, Math.max(0, bytes.byteLength - chunkDataStart));
      break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    if (paddedSize <= 0 || chunkDataStart + paddedSize > bytes.byteLength) {
      break;
    }
    offset = chunkDataStart + paddedSize;
  }

  if (
    !foundFmt ||
    dataOffset < 0 ||
    audioFormat !== 1 ||
    numChannels <= 0 ||
    sampleRate <= 0 ||
    bitsPerSample <= 0 ||
    bitsPerSample % 8 !== 0
  ) {
    return bytes;
  }

  const effectiveBlockAlign =
    blockAlign > 0 ? blockAlign : numChannels * (bitsPerSample / 8);
  const usableDataSize = dataSize - (dataSize % effectiveBlockAlign);
  if (usableDataSize <= 0) return bytes;

  const silenceFrames = Math.round((sampleRate * silenceMs) / 1000);
  const silenceBytes = silenceFrames * effectiveBlockAlign;
  const totalDataSize = silenceBytes + usableDataSize;
  const byteRate = sampleRate * effectiveBlockAlign;

  const out = new Uint8Array(44 + totalDataSize);
  const outView = new DataView(out.buffer);
  writeAscii(out, 0, "RIFF");
  outView.setUint32(4, 36 + totalDataSize, true);
  writeAscii(out, 8, "WAVE");
  writeAscii(out, 12, "fmt ");
  outView.setUint32(16, 16, true);
  outView.setUint16(20, 1, true); // PCM
  outView.setUint16(22, numChannels, true);
  outView.setUint32(24, sampleRate, true);
  outView.setUint32(28, byteRate, true);
  outView.setUint16(32, effectiveBlockAlign, true);
  outView.setUint16(34, bitsPerSample, true);
  writeAscii(out, 36, "data");
  outView.setUint32(40, totalDataSize, true);
  // Leading silence bytes are already zero-initialized in Uint8Array.
  out.set(bytes.subarray(dataOffset, dataOffset + usableDataSize), 44 + silenceBytes);
  return out;
}

function buildPlayableWavBytes(base64: string): Uint8Array<ArrayBuffer> {
  const raw = decodeBase64ToBytes(base64);
  return prependSilenceToWavBytes(raw, LEAD_SILENCE_MS);
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const bytes = buildPlayableWavBytes(base64);
  const blob = new Blob([bytes], { type: mimeType || "audio/wav" });
  return URL.createObjectURL(blob);
}

function triggerBlobDownload(
  bytes: Uint8Array<ArrayBuffer>,
  mimeType: string,
  filename: string
): void {
  const blob = new Blob([bytes], { type: mimeType || "audio/wav" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function sanitizeFilenamePart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "clip";
}

function buildClipDownloadFilename(
  provider: string,
  voice: string,
  label: string
): string {
  return `reading-check-${sanitizeFilenamePart(provider)}-${sanitizeFilenamePart(voice)}-${sanitizeFilenamePart(label)}.wav`;
}

export class BrowserVoiceSelectedError extends Error {
  constructor() {
    super("Browser voice selected in API Settings.");
    this.name = "BrowserVoiceSelectedError";
  }
}

export class TtsRequestError extends Error {
  status: number;
  retryable: boolean;
  retryAfterSeconds: number | null;
  manualProvider: ApiProvider | null;

  constructor(
    message: string,
    status: number,
    retryable: boolean,
    retryAfterSeconds: number | null = null,
    manualProvider: ApiProvider | null = null
  ) {
    super(message);
    this.name = "TtsRequestError";
    this.status = status;
    this.retryable = retryable;
    this.retryAfterSeconds = retryAfterSeconds;
    this.manualProvider = manualProvider;
  }
}

function isRateLimitMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("429") ||
    lower.includes("rate limit") ||
    lower.includes("rate_limit") ||
    lower.includes("resource_exhausted") ||
    lower.includes("too many requests") ||
    lower.includes("quota")
  );
}

function parseRetryAfterSeconds(
  headerValue: string | null,
  bodySeconds: unknown,
  message: string
): number | null {
  if (typeof bodySeconds === "number" && Number.isFinite(bodySeconds) && bodySeconds >= 0) {
    return Math.ceil(bodySeconds);
  }
  if (headerValue) {
    const trimmed = headerValue.trim();
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric) && numeric >= 0) {
      return Math.ceil(numeric);
    }
    const parsedDate = Date.parse(trimmed);
    if (Number.isFinite(parsedDate)) {
      const delta = Math.ceil((parsedDate - Date.now()) / 1000);
      return delta > 0 ? delta : 0;
    }
  }
  const hmsMatch = message.match(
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
    const match = message.match(regex);
    if (match) {
      const val = Number(match[1]);
      if (Number.isFinite(val) && val > 0) {
        return Math.ceil(val * mult);
      }
    }
  }
  return null;
}

export function formatWaitDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) {
    return "until the rate limit resets";
  }
  if (seconds < 60) {
    return `${seconds} second${seconds === 1 ? "" : "s"}`;
  }
  if (seconds < 3600) {
    const mins = Math.ceil(seconds / 60);
    return `${mins} minute${mins === 1 ? "" : "s"}`;
  }
  const hours = Math.floor(seconds / 3600);
  const mins = Math.ceil((seconds % 3600) / 60);
  if (mins === 60) {
    return `${hours + 1} hours`;
  }
  if (mins === 0) {
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  return `${hours} hour${hours === 1 ? "" : "s"} ${mins} minute${mins === 1 ? "" : "s"}`;
}

const clientRateLimitCooldowns = new Map<
  string,
  { untilMs: number; message: string }
>();

function getClientCooldown(
  model: string
): { remainingSeconds: number; message: string } | null {
  const entry = clientRateLimitCooldowns.get(model);
  if (!entry) return null;
  const remainingMs = entry.untilMs - Date.now();
  if (remainingMs <= 0) {
    clientRateLimitCooldowns.delete(model);
    return null;
  }
  return {
    remainingSeconds: Math.ceil(remainingMs / 1000),
    message: entry.message,
  };
}

function recordClientCooldown(
  model: string,
  retryAfterSeconds: number | null,
  message: string
): number {
  const waitSeconds =
    retryAfterSeconds !== null && retryAfterSeconds > 0
      ? retryAfterSeconds
      : 60;
  clientRateLimitCooldowns.set(model, {
    untilMs: Date.now() + waitSeconds * 1000,
    message,
  });
  return waitSeconds;
}

export function formatTtsError(err: unknown): string {
  if (err instanceof TtsRequestError) {
    if (err.status === 429 || isRateLimitMessage(err.message)) {
      const waitText = formatWaitDuration(err.retryAfterSeconds);
      return `HTTP 429 (wait ${waitText}): ${err.message}`;
    }
    return `HTTP ${err.status}: ${err.message}`;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return String(err || "Unknown speech error.");
}

function shortLabel(text: string): string {
  const trimmed = text.trim();
  return trimmed.length > 40 ? `${trimmed.slice(0, 40)}…` : trimmed;
}

function logClientSpeechRequest(params: {
  text: string;
  model: string;
  timeMs: number;
  status: number | string;
  error: string | null;
  source?: string;
}) {
  const clean = params.text.replace(/\s+/g, " ").trim();
  const preview = clean.length > 80 ? `${clean.slice(0, 80)}…` : clean;
  const errSuffix = params.error ? ` error=${JSON.stringify(params.error)}` : "";
  console.log(
    `[TTS] request source=${params.source || "network"} text=${JSON.stringify(preview)} model=${params.model} timeMs=${params.timeMs} status=${params.status}${errSuffix}`
  );
}

const DEFAULT_PASSAGE_SENTENCES = splitTextIntoSentences(PASSAGE_TEXT);

export const COMPARISON_SAMPLES: ReadonlyArray<{
  id: string;
  label: string;
  text: string;
}> = [
  ...(DEFAULT_PASSAGE_SENTENCES[0]
    ? [
        {
          id: "passage-1",
          label: "Sentence 1",
          text: DEFAULT_PASSAGE_SENTENCES[0],
        },
      ]
    : []),
  ...SPELLING_WORDS.map((word) => ({
    id: `word:${word}`,
    label: word,
    text: word,
  })),
];

const DEFAULT_PRELOAD_ITEMS: ReadonlyArray<{
  id: string;
  label: string;
  kind: "word" | "passage";
  text: string;
}> = [
  ...SPELLING_WORDS.map((word) => ({
    id: `word:${word}`,
    label: word,
    kind: "word" as const,
    text: word,
  })),
  ...DEFAULT_PASSAGE_SENTENCES.map((sentence, idx) => ({
    id: `passage:sentence:${idx + 1}`,
    label: `Passage ${idx + 1}/${DEFAULT_PASSAGE_SENTENCES.length}`,
    kind: "passage" as const,
    text: sentence,
  })),
];

const DEFAULT_TEXT_SET = new Set(
  DEFAULT_PRELOAD_ITEMS.map((item) => item.text.trim())
);

function shouldPersistText(cleanText: string, explicit?: boolean): boolean {
  if (explicit !== undefined) return explicit;
  return DEFAULT_TEXT_SET.has(cleanText);
}

/**
 * In-memory cache keyed by `${model}::${voice}::${text.trim()}`.
 * Default items (6 spelling words + default passage sentences) are persisted in IndexedDB.
 */
const speechCache = new Map<string, GeneratedSpeechClip>();
const inFlightAudioRequests = new Map<string, Promise<GeneratedSpeechClip>>();

function inferProviderFromModel(model: string): TtsProvider {
  const lower = model.toLowerCase();
  if (lower.includes("gemini")) return "gemini";
  if (lower.includes("orpheus") || lower.includes("groq")) return "groq";
  return "sarvam";
}

function defaultVoiceForProvider(
  provider: TtsProvider,
  sarvamSpeaker: SarvamSpeaker = activeSarvamSpeaker
): string {
  if (provider === "gemini") return GEMINI_TTS_VOICE;
  if (provider === "groq") return GROQ_TTS_VOICE;
  return sarvamSpeaker;
}

function preferredKeysForText(
  cleanText: string
): string[] {
  // Auto order never plays saved Sarvam clips ahead of Gemini, Groq, or Browser.
  return [
    buildVoiceCacheKey(cleanText, {
      provider: "gemini",
      model: GEMINI_TTS_MODEL,
      voice: GEMINI_TTS_VOICE,
      pace: 1.0,
    }),
    buildVoiceCacheKey(cleanText, {
      provider: "groq",
      model: GROQ_TTS_MODEL,
      voice: GROQ_TTS_VOICE,
      pace: 1.0,
    }),
  ];
}

function hydrateClipFromDb(entry: StoredVoiceEntry): GeneratedSpeechClip {
  const model = entry.model || TTS_MODEL;
  const provider = entry.provider || inferProviderFromModel(model);
  return {
    cacheKey: entry.cacheKey,
    audioUrl: base64ToBlobUrl(entry.audioBase64, entry.mimeType || "audio/wav"),
    audioBase64: entry.audioBase64,
    mimeType: entry.mimeType || "audio/wav",
    voice: entry.voice || defaultVoiceForProvider(provider),
    model,
    provider,
    pace:
      typeof entry.pace === "number"
        ? entry.pace
        : provider === "sarvam"
          ? TTS_PACE
          : 1.0,
    languageUsed: entry.languageUsed || TTS_LANGUAGE,
    fallbackUsed: false,
    geminiError: null,
    groqError: null,
    wordTimings: [],
    timingsAvailable: false,
    timingsChecked: false,
    timingsError: null,
    generationMs: entry.generationMs ?? null,
    timingMs: null,
    source: "indexeddb",
  };
}

function cacheKeyForProvider(
  cleanText: string,
  provider: ApiProvider,
  sarvamSpeaker: SarvamSpeaker = activeSarvamSpeaker,
  sarvamPace: number = TTS_PACE
): string {
  if (provider === "gemini") {
    return buildVoiceCacheKey(cleanText, {
      provider: "gemini",
      model: GEMINI_TTS_MODEL,
      voice: GEMINI_TTS_VOICE,
      pace: 1.0,
    });
  }
  if (provider === "groq") {
    return buildVoiceCacheKey(cleanText, {
      provider: "groq",
      model: GROQ_TTS_MODEL,
      voice: GROQ_TTS_VOICE,
      pace: 1.0,
    });
  }
  return buildVoiceCacheKey(cleanText, {
    provider: "sarvam",
    model: TTS_MODEL,
    voice: sarvamSpeaker,
    pace: sarvamPace,
  });
}

function modelForProvider(provider: ApiProvider): string {
  if (provider === "gemini") return GEMINI_TTS_MODEL;
  if (provider === "groq") return GROQ_TTS_MODEL;
  return TTS_MODEL;
}

/**
 * Returns playable natural speech audio respecting API Settings:
 * - Auto: saved Gemini/Groq clips (memory/IndexedDB) -> Gemini -> Groq (caller tries Browser, then Sarvam).
 * - Manual (gemini/groq/sarvam): uses ONLY that service & caches by service + speaker.
 * - Browser: throws BrowserVoiceSelectedError so caller plays browser voice without API calls.
 */
export async function getNaturalSpeech(
  text: string,
  options: {
    force?: boolean;
    persistToDb?: boolean;
    provider?: ApiProvider;
    speaker?: SarvamSpeaker;
    pace?: number;
  } = {}
): Promise<GeneratedSpeechClip> {
  const cleanText = text.trim();
  const force = Boolean(options.force);
  const configuredMode = getApiSettings().voiceMode;
  const effectiveMode = options.provider ?? configuredMode;

  if (effectiveMode === "browser") {
    throw new BrowserVoiceSelectedError();
  }

  const isAuto = effectiveMode === "auto";
  const manualProvider: ApiProvider | null = isAuto ? null : effectiveMode;
  const sarvamSpeaker = options.speaker || activeSarvamSpeaker;
  const sarvamPace =
    typeof options.pace === "number" && Number.isFinite(options.pace)
      ? options.pace
      : TTS_PACE;
  const textLookupKey = `text::${cleanText}`;
  const manualCacheKey = manualProvider
    ? cacheKeyForProvider(cleanText, manualProvider, sarvamSpeaker, sarvamPace)
    : null;
  const persist = shouldPersistText(cleanText, options.persistToDb);

  if (!force) {
    if (manualCacheKey) {
      const cached = speechCache.get(manualCacheKey);
      if (cached) {
        return { ...cached, source: "memory" };
      }
      const existing = inFlightAudioRequests.get(manualCacheKey);
      if (existing) {
        return existing;
      }
    } else {
      for (const key of [
        ...preferredKeysForText(cleanText),
        textLookupKey,
      ]) {
        const cached = speechCache.get(key);
        if (cached && cached.provider !== "sarvam") {
          return { ...cached, source: "memory" };
        }
      }
      const existing = inFlightAudioRequests.get(textLookupKey);
      if (existing) {
        return existing;
      }
    }
  }

  const inFlightKey = manualCacheKey ?? textLookupKey;

  const promise = (async (): Promise<GeneratedSpeechClip> => {
    const clientStart = performance.now();

    if (!force && persist) {
      const dbEntry = manualCacheKey
        ? await getVoiceFromDb(manualCacheKey)
        : await getSavedVoiceByText(
            cleanText,
            preferredKeysForText(cleanText)
          );
      if (dbEntry && (!isAuto || !isSarvamDbEntry(dbEntry))) {
        const hydrated = hydrateClipFromDb(dbEntry);
        speechCache.set(dbEntry.cacheKey, hydrated);
        if (isAuto && hydrated.provider !== "sarvam") {
          speechCache.set(textLookupKey, hydrated);
        }
        const clientMs = Math.round(performance.now() - clientStart);
        logClientSpeechRequest({
          text: cleanText,
          model: hydrated.model,
          timeMs: clientMs,
          status: 200,
          error: null,
          source: "indexeddb",
        });
        return hydrated;
      }
    }

    let response: Response;
    try {
      response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: cleanText,
          force,
          provider: effectiveMode,
          speaker: sarvamSpeaker,
          pace: sarvamPace,
        }),
      });
    } catch (networkErr) {
      const clientMs = Math.round(performance.now() - clientStart);
      const errMsg =
        networkErr instanceof Error ? networkErr.message : String(networkErr);
      logClientSpeechRequest({
        text: cleanText,
        model: manualProvider ? modelForProvider(manualProvider) : GEMINI_TTS_MODEL,
        timeMs: clientMs,
        status: 0,
        error: errMsg,
        source: "network-error",
      });
      throw new TtsRequestError(errMsg, 0, false, null, manualProvider);
    }

    const payload = (await response.json().catch(() => ({}))) as {
      audioBase64?: string;
      mimeType?: string;
      voice?: string;
      model?: string;
      provider?: TtsProvider;
      pace?: number;
      languageUsed?: string;
      generationMs?: number;
      cached?: boolean;
      fallbackUsed?: boolean;
      geminiError?: string | null;
      groqError?: string | null;
      sarvamError?: string | null;
      retryable?: boolean;
      retryAfterSeconds?: number | null;
      error?: string;
      attempts?: ServerAttemptReport[];
    };

    recordApiAttempts("voice", payload.attempts, cleanText.length);

    const clientMs = Math.round(performance.now() - clientStart);

    if (!response.ok || !payload.audioBase64) {
      const msg =
        payload.error || `Voice request failed (HTTP ${response.status}).`;
      const is429 = response.status === 429 || isRateLimitMessage(msg);
      const retryAfterSeconds = is429
        ? recordClientCooldown(
            payload.model || (manualProvider ? modelForProvider(manualProvider) : TTS_MODEL),
            parseRetryAfterSeconds(
              response.headers.get("retry-after"),
              payload.retryAfterSeconds,
              msg
            ),
            msg
          )
        : null;
      logClientSpeechRequest({
        text: cleanText,
        model: payload.model || (manualProvider ? modelForProvider(manualProvider) : TTS_MODEL),
        timeMs: clientMs,
        status: response.status,
        error:
          retryAfterSeconds !== null
            ? `${msg} (wait ${formatWaitDuration(retryAfterSeconds)})`
            : msg,
        source: "api-error",
      });
      throw new TtsRequestError(
        msg,
        response.status,
        is429,
        retryAfterSeconds,
        manualProvider
      );
    }

    const generationMs =
      typeof payload.generationMs === "number" ? payload.generationMs : clientMs;
    const model = payload.model || TTS_MODEL;
    const provider = payload.provider || inferProviderFromModel(model);
    const voice = payload.voice || defaultVoiceForProvider(provider, sarvamSpeaker);
    const pace =
      typeof payload.pace === "number"
        ? payload.pace
        : provider === "sarvam"
          ? sarvamPace
          : 1.0;
    const cacheKey = buildVoiceCacheKey(cleanText, {
      provider,
      model,
      voice,
      pace,
    });

    const clip: GeneratedSpeechClip = {
      cacheKey,
      audioUrl: base64ToBlobUrl(
        payload.audioBase64,
        payload.mimeType || "audio/wav"
      ),
      audioBase64: payload.audioBase64,
      mimeType: payload.mimeType || "audio/wav",
      voice,
      model,
      provider,
      pace,
      languageUsed: payload.languageUsed || TTS_LANGUAGE,
      fallbackUsed: Boolean(payload.fallbackUsed),
      geminiError: payload.geminiError ?? null,
      groqError: payload.groqError ?? null,
      wordTimings: [],
      timingsAvailable: false,
      timingsChecked: false,
      timingsError: null,
      generationMs,
      timingMs: null,
      source: payload.cached ? "server-cache" : "generated",
    };

    speechCache.set(cacheKey, clip);
    if (isAuto && clip.provider !== "sarvam") {
      speechCache.set(textLookupKey, clip);
    }

    if (persist) {
      const existingExact = await getVoiceFromDb(cacheKey);
      if (!existingExact || force) {
        const dbEntry: StoredVoiceEntry = {
          cacheKey,
          text: cleanText,
          voice: clip.voice,
          model: clip.model,
          provider: clip.provider,
          pace: clip.pace,
          audioBase64: clip.audioBase64,
          mimeType: clip.mimeType,
          languageUsed: clip.languageUsed,
          wordTimings: [],
          timingsAvailable: false,
          timingsError: null,
          generationMs: clip.generationMs,
          timingMs: null,
          updatedAt: Date.now(),
        };
        await saveVoiceToDb(dbEntry);
        void refreshSavedDbClips();
      }
    }

    logClientSpeechRequest({
      text: cleanText,
      model: `${clip.model}:${clip.voice}:pace=${clip.pace}`,
      timeMs: clientMs,
      status: response.status,
      error: null,
      source: clip.fallbackUsed ? `${clip.provider}-fallback` : clip.provider,
    });

    return clip;
  })();

  if (!force) {
    inFlightAudioRequests.set(inFlightKey, promise);
  }
  try {
    return await promise;
  } finally {
    if (inFlightAudioRequests.get(inFlightKey) === promise) {
      inFlightAudioRequests.delete(inFlightKey);
    }
  }
}

let previewAudio: HTMLAudioElement | null = null;
let previewDelayTimer: number | null = null;
let testPreviewRunId = 0;
let lastTestClipData: {
  base64: string;
  mimeType: string;
  filename: string;
} | null = null;

function stopTestPreview(): void {
  if (previewDelayTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(previewDelayTimer);
    previewDelayTimer = null;
  }
  if (previewAudio) {
    previewAudio.pause();
    previewAudio.currentTime = 0;
    previewAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Checks memory and IndexedDB for an EXACT match on (provider, model, voice, pace, text).
 * Never returns a clip created by another service or speaker.
 */
async function checkExactSavedClip(
  cleanText: string,
  provider: ApiProvider,
  sarvamSpeaker: SarvamSpeaker,
  sarvamPace: number
): Promise<GeneratedSpeechClip | null> {
  const exactKey = cacheKeyForProvider(cleanText, provider, sarvamSpeaker, sarvamPace);
  const mem = speechCache.get(exactKey);
  if (mem && mem.provider === provider) {
    return { ...mem, source: "memory" };
  }
  const dbEntry = await getVoiceFromDb(exactKey);
  if (dbEntry) {
    const hydrated = hydrateClipFromDb(dbEntry);
    if (hydrated.provider === provider) {
      speechCache.set(exactKey, hydrated);
      return hydrated;
    }
  }
  return null;
}

function pickEnglishBrowserVoice(
  voices: SpeechSynthesisVoice[],
  preferredName?: string
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  if (preferredName) {
    const exact = voices.find((v) => v.name === preferredName);
    if (exact) return exact;
  }
  return (
    voices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ||
    voices.find((v) => v.lang.toLowerCase().startsWith("en-gb")) ||
    voices.find((v) => v.lang.toLowerCase().startsWith("en-")) ||
    voices.find((v) => v.lang.toLowerCase() === "en") ||
    voices[0]
  );
}

async function playBrowserVoiceTest(
  text: string,
  runId: number,
  preferredName?: string
): Promise<{ ok: boolean; voiceName: string; error: string | null }> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return {
      ok: false,
      voiceName: preferredName || "Browser voice",
      error: "Browser speech synthesis is not supported in this browser.",
    };
  }

  const synth = window.speechSynthesis;
  const voices = synth.getVoices();
  const chosen = pickEnglishBrowserVoice(voices, preferredName);
  const voiceName = chosen?.name || preferredName || "Default browser voice";

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean, error: string | null) => {
      if (settled) return;
      settled = true;
      resolve({ ok, voiceName, error });
    };

    previewDelayTimer = window.setTimeout(() => {
      previewDelayTimer = null;
      if (runId !== testPreviewRunId) {
        finish(false, "Cancelled.");
        return;
      }

      const utterance = new SpeechSynthesisUtterance(text);
      if (chosen) {
        utterance.voice = chosen;
        utterance.lang = chosen.lang;
      } else {
        utterance.lang = "en-IN";
      }
      utterance.rate = getPlaybackRateForProvider(1.0, "browser");
      utterance.pitch = 1.0;

      const startTimeoutTimer = window.setTimeout(() => {
        try {
          synth.cancel();
        } catch {
          // Ignore cancel error.
        }
        finish(
          false,
          `Browser voice did not start within ${BROWSER_VOICE_START_TIMEOUT_MS / 1000} seconds.`
        );
      }, BROWSER_VOICE_START_TIMEOUT_MS);

      utterance.onstart = () => {
        window.clearTimeout(startTimeoutTimer);
        finish(true, null);
      };
      utterance.onend = () => {
        window.clearTimeout(startTimeoutTimer);
        finish(true, null);
      };
      utterance.onerror = (ev) => {
        window.clearTimeout(startTimeoutTimer);
        if (ev.error === "canceled" || ev.error === "interrupted") {
          finish(false, "Browser speech was interrupted.");
          return;
        }
        finish(false, `Browser speech error: ${ev.error || "failed"}.`);
      };

      try {
        synth.cancel();
        synth.speak(utterance);
      } catch (err) {
        window.clearTimeout(startTimeoutTimer);
        finish(false, err instanceof Error ? err.message : String(err));
      }
    }, LEAD_SILENCE_MS);
  });
}

function recordLastTest(result: VoiceTestResult): VoiceTestResult {
  preloadState = { ...preloadState, lastTest: result };
  notifyPreloadListeners();
  return result;
}

/**
 * Downloads a saved clip from memory or IndexedDB with the 300ms leading silence
 * (single WAV header, matching playback).
 */
export async function downloadSavedVoiceClip(
  cacheKey: string,
  labelHint?: string
): Promise<boolean> {
  const mem = speechCache.get(cacheKey);
  if (mem) {
    const bytes = buildPlayableWavBytes(mem.audioBase64);
    triggerBlobDownload(
      bytes,
      mem.mimeType || "audio/wav",
      buildClipDownloadFilename(mem.provider, mem.voice, labelHint || mem.cacheKey)
    );
    return true;
  }

  const dbEntry = await getVoiceFromDb(cacheKey);
  if (!dbEntry) return false;
  const model = dbEntry.model || TTS_MODEL;
  const provider = dbEntry.provider || inferProviderFromModel(model);
  const voice = dbEntry.voice || defaultVoiceForProvider(provider);
  const bytes = buildPlayableWavBytes(dbEntry.audioBase64);
  triggerBlobDownload(
    bytes,
    dbEntry.mimeType || "audio/wav",
    buildClipDownloadFilename(provider, voice, labelHint || dbEntry.text || dbEntry.cacheKey)
  );
  return true;
}

/**
 * Downloads the most recent "Test voice" comparison sample clip.
 */
export function downloadLastTestClip(): boolean {
  if (!lastTestClipData) return false;
  const bytes = buildPlayableWavBytes(lastTestClipData.base64);
  triggerBlobDownload(bytes, lastTestClipData.mimeType, lastTestClipData.filename);
  return true;
}

/**
 * Runs a "Test voice" sample following the current API Settings:
 * - Manual mode (gemini / groq / sarvam / browser): uses ONLY that service.
 * - Auto mode: tries Gemini -> Groq -> Sarvam -> Browser in exact order,
 *   recording why any earlier service was skipped.
 * Reuses a saved clip ONLY when it matches the exact service, speaker, pace, and text.
 */
export async function runTestVoiceSample(
  text: string,
  sampleLabel: string,
  options: {
    mode?: VoiceServiceChoice;
    sarvamSpeaker?: SarvamSpeaker;
    browserVoiceName?: string;
  } = {}
): Promise<VoiceTestResult> {
  const cleanText = text.trim();
  const mode = options.mode ?? getApiSettings().voiceMode;
  const sarvamSpeaker = options.sarvamSpeaker ?? activeSarvamSpeaker;
  const startedAt = performance.now();
  const runId = ++testPreviewRunId;

  stopTestPreview();

  const playAndRecordApiClip = async (
    clip: GeneratedSpeechClip,
    skippedReasons: SkippedServiceReason[]
  ): Promise<VoiceTestResult> => {
    lastTestClipData = {
      base64: clip.audioBase64,
      mimeType: clip.mimeType || "audio/wav",
      filename: buildClipDownloadFilename(clip.provider, clip.voice, sampleLabel),
    };
    const rate = getPlaybackRateForProvider(1.0, clip.provider);
    const timeMs = Math.round(performance.now() - startedAt);
    let playbackError: string | null = null;
    try {
      const audio = new Audio();
      previewAudio = audio;
      applyAudioPlaybackRate(audio, rate);
      audio.src = clip.audioUrl;
      await waitForAudioReadyAndPlay(audio, rate, () => runId !== testPreviewRunId || previewAudio !== audio);
    } catch (err) {
      playbackError = err instanceof Error ? err.message : String(err);
    }

    const reused =
      clip.source === "memory" ||
      clip.source === "indexeddb" ||
      clip.source === "server-cache";
    const sourceLabel =
      clip.source === "memory" || clip.source === "indexeddb"
        ? "Reused saved"
        : clip.source === "server-cache"
          ? "Reused server-cached"
          : "Generated fresh";
    const paceNote = clip.provider === "sarvam" ? `${clip.pace}× Sarvam pace, ` : "";
    const playbackNote = playbackError ? ` Playback error: ${playbackError}` : "";

    return recordLastTest({
      status: 200,
      ok: true,
      message: `${sourceLabel} WAV (${paceNote}played at ${rate.toFixed(1)}× with ${LEAD_SILENCE_MS}ms lead-in).${playbackNote}`,
      timeMs,
      model: clip.model,
      voice: clip.voice,
      pace: clip.provider === "sarvam" ? clip.pace : undefined,
      provider: clip.provider,
      requestedMode: mode,
      actualRate: rate,
      reused,
      fallbackUsed: mode === "auto" && skippedReasons.length > 0,
      sampleLabel,
      cacheKey: clip.cacheKey,
      skippedReasons: skippedReasons.length > 0 ? skippedReasons : undefined,
    });
  };

  const cancelledResult = (): VoiceTestResult =>
    preloadState.lastTest ?? {
      status: 0,
      ok: false,
      message: "Cancelled.",
      timeMs: Math.round(performance.now() - startedAt),
      model: "",
      voice: "",
      requestedMode: mode,
      sampleLabel,
    };

  if (mode === "browser") {
    lastTestClipData = null;
    const outcome = await playBrowserVoiceTest(
      cleanText,
      runId,
      options.browserVoiceName
    );
    const timeMs = Math.round(performance.now() - startedAt);
    if (runId !== testPreviewRunId) {
      return cancelledResult();
    }
    return recordLastTest({
      status: outcome.ok ? 200 : 0,
      ok: outcome.ok,
      message: outcome.ok
        ? `Played with browser voice at 1.0× with ${LEAD_SILENCE_MS}ms lead-in.`
        : outcome.error || "Browser speech playback failed.",
      timeMs,
      model: "speechSynthesis",
      voice: outcome.voiceName,
      provider: "browser",
      requestedMode: "browser",
      actualRate: 1.0,
      reused: false,
      fallbackUsed: false,
      sampleLabel,
    });
  }

  const providersToTry: readonly ApiProvider[] =
    mode === "auto" ? ["gemini", "groq"] : [mode];
  const skippedReasons: SkippedServiceReason[] = [];

  const tryApiProvider = async (
    provider: ApiProvider,
    treatFailureAsFatal: boolean,
    skipExactCache = false
  ): Promise<VoiceTestResult | null> => {
    try {
      if (!skipExactCache) {
        const exactClip = await checkExactSavedClip(
          cleanText,
          provider,
          sarvamSpeaker,
          TTS_PACE
        );
        if (runId !== testPreviewRunId) {
          return cancelledResult();
        }
        if (exactClip) {
          return await playAndRecordApiClip(exactClip, skippedReasons);
        }
      }

      const freshClip = await getNaturalSpeech(cleanText, {
        provider,
        speaker: sarvamSpeaker,
        pace: TTS_PACE,
        persistToDb: false,
      });
      if (runId !== testPreviewRunId) {
        return cancelledResult();
      }
      return await playAndRecordApiClip(freshClip, skippedReasons);
    } catch (err) {
      if (runId !== testPreviewRunId) {
        return cancelledResult();
      }
      const formatted = formatTtsError(err);
      if (treatFailureAsFatal) {
        lastTestClipData = null;
        const timeMs = Math.round(performance.now() - startedAt);
        const status = err instanceof TtsRequestError ? err.status : 0;
        return recordLastTest({
          status,
          ok: false,
          message: err instanceof Error ? err.message : String(err),
          timeMs,
          model: modelForProvider(provider),
          voice: defaultVoiceForProvider(provider, sarvamSpeaker),
          pace: provider === "sarvam" ? TTS_PACE : undefined,
          provider,
          requestedMode: mode,
          actualRate: getPlaybackRateForProvider(1.0, provider),
          reused: false,
          fallbackUsed: mode === "auto" && skippedReasons.length > 0,
          sampleLabel,
          skippedReasons: skippedReasons.length > 0 ? skippedReasons : undefined,
        });
      }
      skippedReasons.push({ provider, reason: formatted });
      return null;
    }
  };

  // Auto order step 1: check saved Gemini or Groq clips first (never saved Sarvam clips).
  if (mode === "auto") {
    for (const provider of providersToTry) {
      if (runId !== testPreviewRunId) {
        return cancelledResult();
      }
      const exactClip = await checkExactSavedClip(
        cleanText,
        provider,
        sarvamSpeaker,
        TTS_PACE
      );
      if (runId !== testPreviewRunId) {
        return cancelledResult();
      }
      if (exactClip) {
        return await playAndRecordApiClip(exactClip, skippedReasons);
      }
    }
  }

  for (const provider of providersToTry) {
    if (runId !== testPreviewRunId) {
      return cancelledResult();
    }
    const result = await tryApiProvider(provider, mode !== "auto", mode === "auto");
    if (result) return result;
  }

  // Auto order after Gemini and Groq fail: try Browser voice first (3s start timeout).
  lastTestClipData = null;
  const browserOutcome = await playBrowserVoiceTest(
    cleanText,
    runId,
    options.browserVoiceName
  );
  if (runId !== testPreviewRunId) {
    return cancelledResult();
  }
  if (browserOutcome.ok) {
    const timeMs = Math.round(performance.now() - startedAt);
    return recordLastTest({
      status: 200,
      ok: true,
      message: `Fell back to browser voice at 1.0× with ${LEAD_SILENCE_MS}ms lead-in.`,
      timeMs,
      model: "speechSynthesis",
      voice: browserOutcome.voiceName,
      provider: "browser",
      requestedMode: "auto",
      actualRate: 1.0,
      reused: false,
      fallbackUsed: true,
      sampleLabel,
      skippedReasons,
    });
  }

  // Only reach Sarvam in Auto mode if Browser voice failed, was unavailable, or timed out after 3s.
  skippedReasons.push({
    provider: "browser",
    reason: browserOutcome.error || "Browser voice unavailable or failed.",
  });
  const sarvamResult = await tryApiProvider("sarvam", true);
  if (sarvamResult) return sarvamResult;
  return cancelledResult();
}

/**
 * Plays a comparison sample respecting the current API Settings.
 */
export async function playComparisonSample(
  speaker: SarvamSpeaker,
  text: string,
  sampleLabel: string
): Promise<VoiceTestResult> {
  return runTestVoiceSample(text, sampleLabel, { sarvamSpeaker: speaker });
}

/**
 * Tests voice synthesis directly for the word "friend" using current API Settings.
 */
export async function testVoiceFriend(): Promise<VoiceTestResult> {
  return runTestVoiceSample("friend", "friend");
}

function createInitialItems(
  speaker: SarvamSpeaker = activeSarvamSpeaker
): VoicePreloadItemState[] {
  return DEFAULT_PRELOAD_ITEMS.map((item) => ({
    id: item.id,
    label: item.label,
    kind: item.kind,
    text: item.text,
    cacheKey: buildVoiceCacheKey(item.text, {
      provider: "sarvam",
      model: TTS_MODEL,
      voice: speaker,
      pace: TTS_PACE,
    }),
    status: "idle",
    source: "none",
    generationMs: null,
    error: null,
    errorStatus: null,
    retryAfterSeconds: null,
  }));
}

function summarizeDbEntries(entries: StoredVoiceEntry[]): SavedDbClipSummary[] {
  return entries
    .map((entry) => {
      const model = entry.model || TTS_MODEL;
      const provider = entry.provider || inferProviderFromModel(model);
      return {
        cacheKey: entry.cacheKey,
        label: shortLabel(entry.text || entry.cacheKey),
        provider,
        model,
        voice: entry.voice || defaultVoiceForProvider(provider),
        pace:
          typeof entry.pace === "number"
            ? entry.pace
            : provider === "sarvam"
              ? TTS_PACE
              : 1.0,
        updatedAt: entry.updatedAt || 0,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

let preloadState: VoicePreloadState = {
  status: "idle",
  completed: 0,
  processed: 0,
  total: DEFAULT_PRELOAD_ITEMS.length,
  failedCount: 0,
  rebuilding: false,
  activeSpeaker: activeSarvamSpeaker,
  activePace: TTS_PACE,
  stoppedReason: null,
  rateLimitMessage: null,
  rateLimitWaitSeconds: null,
  items: createInitialItems(),
  savedDbClips: [],
  lastTest: null,
};
let preloadStarted = false;
let preloadRunId = 0;
const preloadListeners = new Set<(state: VoicePreloadState) => void>();

function snapshotState(): VoicePreloadState {
  return {
    ...preloadState,
    items: preloadState.items.map((item) => ({ ...item })),
    savedDbClips: preloadState.savedDbClips.map((clip) => ({ ...clip })),
    lastTest: preloadState.lastTest
      ? {
          ...preloadState.lastTest,
          skippedReasons: preloadState.lastTest.skippedReasons?.map((s) => ({
            ...s,
          })),
        }
      : null,
  };
}

function notifyPreloadListeners() {
  const snapshot = snapshotState();
  for (const listener of preloadListeners) {
    listener(snapshot);
  }
}

export async function refreshSavedDbClips(): Promise<SavedDbClipSummary[]> {
  const entries = await listVoicesInDb();
  const savedDbClips = summarizeDbEntries(entries);
  preloadState = { ...preloadState, savedDbClips };
  notifyPreloadListeners();
  return savedDbClips;
}

function patchPreloadItem(
  index: number,
  patch: Partial<VoicePreloadItemState>
) {
  const items = preloadState.items.slice();
  items[index] = { ...items[index], ...patch };
  preloadState = { ...preloadState, items };
  notifyPreloadListeners();
}

export function getVoicePreloadState(): VoicePreloadState {
  return snapshotState();
}

export function subscribeVoicePreload(
  listener: (state: VoicePreloadState) => void
): () => void {
  preloadListeners.add(listener);
  listener(snapshotState());
  return () => {
    preloadListeners.delete(listener);
  };
}

/**
 * Deletes ONLY old/mismatched Sarvam clips from IndexedDB and memory,
 * keeping all saved Gemini clips untouched.
 */
async function deleteStaleSarvamClips(
  speaker: SarvamSpeaker,
  deleteAllSarvam = false
): Promise<string[]> {
  const entries = await listVoicesInDb();
  const keysToDelete: string[] = [];
  const textsCleared = new Set<string>();

  for (const entry of entries) {
    if (!isSarvamDbEntry(entry)) continue;
    const cleanText = (entry.text || "").trim();
    const expectedKey = buildVoiceCacheKey(cleanText, {
      provider: "sarvam",
      model: TTS_MODEL,
      voice: speaker,
      pace: TTS_PACE,
    });
    if (deleteAllSarvam || entry.cacheKey !== expectedKey) {
      keysToDelete.push(entry.cacheKey);
      if (cleanText) textsCleared.add(cleanText);
    }
  }

  if (keysToDelete.length > 0) {
    await deleteVoicesFromDb(keysToDelete);
    for (const key of keysToDelete) {
      speechCache.delete(key);
      inFlightAudioRequests.delete(key);
    }
    for (const text of textsCleared) {
      const mem = speechCache.get(`text::${text}`);
      if (mem && mem.provider === "sarvam") {
        speechCache.delete(`text::${text}`);
      }
    }
  }

  // Also evict any mismatched Sarvam entries from memory cache.
  const expectedPrefix = `sarvam::${TTS_MODEL}::${speaker}::pace=${TTS_PACE.toFixed(1)}::`;
  for (const [k, clip] of speechCache.entries()) {
    if (clip.provider !== "sarvam") continue;
    if (deleteAllSarvam || !clip.cacheKey.startsWith(expectedPrefix)) {
      speechCache.delete(k);
    }
  }

  return keysToDelete;
}

async function runPreload(force: boolean): Promise<void> {
  const runId = ++preloadRunId;
  const isStale = () => runId !== preloadRunId;
  const speaker = activeSarvamSpeaker;
  const configuredMode = getApiSettings().voiceMode;

  // One-time migration for old pre-fix Sarvam clips (never touches Gemini or Groq clips).
  let needsSarvamMigration = false;
  if (typeof window !== "undefined") {
    try {
      needsSarvamMigration =
        window.localStorage.getItem(SARVAM_MIGRATION_FLAG) !== "1";
    } catch {
      needsSarvamMigration = false;
    }
  }

  if (needsSarvamMigration) {
    await deleteStaleSarvamClips(speaker, true);
    if (isStale()) return;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(SARVAM_MIGRATION_FLAG, "1");
      } catch {
        // Ignore storage errors.
      }
    }
  }

  const existingEntries = await listVoicesInDb();
  if (isStale()) return;

  // Never preload Browser voice or Sarvam.
  if (configuredMode === "browser" || configuredMode === "sarvam") {
    preloadState = {
      ...preloadState,
      status: "ready",
      completed: DEFAULT_PRELOAD_ITEMS.length,
      processed: DEFAULT_PRELOAD_ITEMS.length,
      total: DEFAULT_PRELOAD_ITEMS.length,
      failedCount: 0,
      rebuilding: false,
      activeSpeaker: speaker,
      activePace: TTS_PACE,
      stoppedReason: null,
      rateLimitMessage: null,
      rateLimitWaitSeconds: null,
      items: createInitialItems(speaker).map((item) => ({
        ...item,
        status: "saved" as const,
        source: "none" as const,
      })),
      savedDbClips: summarizeDbEntries(existingEntries),
    };
    notifyPreloadListeners();
    return;
  }

  // Auto preloads saved Gemini/Groq clips -> Gemini -> Groq (never Sarvam).
  const targetProvider: ApiProvider | null =
    configuredMode !== "auto" ? configuredMode : null;

  preloadState = {
    ...preloadState,
    status: "loading",
    completed: 0,
    processed: 0,
    total: DEFAULT_PRELOAD_ITEMS.length,
    failedCount: 0,
    rebuilding: force,
    activeSpeaker: speaker,
    activePace: TTS_PACE,
    stoppedReason: null,
    rateLimitMessage: null,
    rateLimitWaitSeconds: null,
    items: createInitialItems(speaker),
    savedDbClips: summarizeDbEntries(existingEntries),
  };
  notifyPreloadListeners();

  let completed = 0;
  let processed = 0;
  let failedCount = 0;
  let stoppedAfterFailure = false;
  let stoppedReason: string | null = null;
  let rateLimitWaitSeconds: number | null = null;
  let rateLimitMessage: string | null = null;

  for (let idx = 0; idx < DEFAULT_PRELOAD_ITEMS.length; idx++) {
    if (isStale()) return;

    const item = DEFAULT_PRELOAD_ITEMS[idx];
    const cleanText = item.text.trim();
    patchPreloadItem(idx, {
      status: "checking",
      error: null,
      errorStatus: null,
      retryAfterSeconds: null,
    });

    try {
      const dbEntry = force
        ? null
        : targetProvider
          ? await getVoiceFromDb(
              cacheKeyForProvider(cleanText, targetProvider, speaker, TTS_PACE)
            )
          : await getSavedVoiceByText(
              cleanText,
              preferredKeysForText(cleanText)
            );
      if (isStale()) return;

      if (dbEntry && (targetProvider !== null || !isSarvamDbEntry(dbEntry))) {
        const clip = hydrateClipFromDb(dbEntry);
        speechCache.set(dbEntry.cacheKey, clip);
        if (!targetProvider && clip.provider !== "sarvam") {
          speechCache.set(`text::${cleanText}`, clip);
        }
        completed++;
        logClientSpeechRequest({
          text: cleanText,
          model: `${clip.model}:${clip.voice}:pace=${clip.pace}`,
          timeMs: 0,
          status: 200,
          error: null,
          source: "preload-indexeddb",
        });
        patchPreloadItem(idx, {
          status: "saved",
          source: "indexeddb",
          generationMs: clip.generationMs,
          error: null,
          errorStatus: null,
          retryAfterSeconds: null,
        });
      } else if (stoppedAfterFailure) {
        failedCount++;
        patchPreloadItem(idx, {
          status: "stopped",
          source: "none",
          error: "Stopped after earlier failure.",
          errorStatus: null,
          retryAfterSeconds: null,
        });
      } else {
        patchPreloadItem(idx, { status: "generating", source: "none" });
        const clip = await getNaturalSpeech(cleanText, {
          force,
          persistToDb: true,
          ...(targetProvider
            ? { provider: targetProvider, speaker, pace: TTS_PACE }
            : {}),
        });
        if (isStale()) return;
        completed++;
        patchPreloadItem(idx, {
          status: "saved",
          source: clip.source === "indexeddb" ? "indexeddb" : "generated",
          generationMs: clip.generationMs,
          error: null,
          errorStatus: null,
          retryAfterSeconds: null,
        });
      }
    } catch (err) {
      if (isStale()) return;
      failedCount++;
      stoppedAfterFailure = true;
      const formatted = formatTtsError(err);
      const status = err instanceof TtsRequestError ? err.status : null;
      const waitSecs =
        err instanceof TtsRequestError ? err.retryAfterSeconds : null;
      stoppedReason = `Stopped after first failure on "${item.label}" — ${formatted}`;
      if (status === 429) {
        rateLimitWaitSeconds = waitSecs;
        rateLimitMessage = `Rate-limited (HTTP 429) — wait ${formatWaitDuration(waitSecs)} before retrying.`;
      }
      patchPreloadItem(idx, {
        status: "error",
        error: formatted,
        errorStatus: status,
        retryAfterSeconds: waitSecs,
      });
    }

    processed++;
    preloadState = {
      ...preloadState,
      status:
        processed < DEFAULT_PRELOAD_ITEMS.length
          ? "loading"
          : failedCount === 0
            ? "ready"
            : "partial",
      completed,
      processed,
      total: DEFAULT_PRELOAD_ITEMS.length,
      failedCount,
      stoppedReason,
      rateLimitMessage,
      rateLimitWaitSeconds,
      rebuilding: processed < DEFAULT_PRELOAD_ITEMS.length ? force : false,
    };
    notifyPreloadListeners();
  }

  await refreshSavedDbClips();
}

/**
 * Loads default speech audio (6 spelling words + default passage sentences),
 * respecting API Settings and caching per service and speaker.
 */
export function startDefaultVoicePreload(): void {
  if (preloadStarted) return;
  preloadStarted = true;
  void runPreload(false);
}

/**
 * Switches the active Sarvam speaker preference without preloading Sarvam.
 */
export async function selectSarvamSpeaker(speaker: SarvamSpeaker): Promise<void> {
  activeSarvamSpeaker = speaker;
  try {
    window.localStorage.setItem(SPEAKER_PREF_KEY, speaker);
  } catch {
    // Ignore storage errors.
  }
  preloadState = { ...preloadState, activeSpeaker: speaker };
  notifyPreloadListeners();
  await refreshSavedDbClips();
}

/**
 * Rebuilds default voices following the current API Settings (never preloading Sarvam).
 */
export async function rebuildDefaultVoices(): Promise<void> {
  preloadStarted = true;
  await runPreload(false);
}
