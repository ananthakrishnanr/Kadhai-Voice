export type ApiProvider = "gemini" | "groq" | "sarvam";
export type VoiceServiceChoice = "auto" | ApiProvider | "browser";
export type TranscribeServiceChoice = "auto" | ApiProvider;
export type UsageFeature = "voice" | "transcription";

export const VOICE_SERVICE_OPTIONS: ReadonlyArray<{
  value: VoiceServiceChoice;
  label: string;
}> = [
  { value: "auto", label: "Auto" },
  { value: "gemini", label: "Gemini" },
  { value: "groq", label: "Groq" },
  { value: "sarvam", label: "Sarvam" },
  { value: "browser", label: "Browser" },
];

export const TRANSCRIBE_SERVICE_OPTIONS: ReadonlyArray<{
  value: TranscribeServiceChoice;
  label: string;
}> = [
  { value: "auto", label: "Auto" },
  { value: "gemini", label: "Gemini" },
  { value: "groq", label: "Groq" },
  { value: "sarvam", label: "Sarvam" },
];

export const API_PROVIDERS: readonly ApiProvider[] = [
  "gemini",
  "groq",
  "sarvam",
];

export const PROVIDER_META: Record<
  ApiProvider,
  { name: string; usageUrl: string; usageLabel: string }
> = {
  gemini: {
    name: "Gemini",
    usageUrl: "https://aistudio.google.com/rate-limit",
    usageLabel: "Google AI Studio rate limits",
  },
  groq: {
    name: "Groq",
    usageUrl: "https://console.groq.com/settings/usage",
    usageLabel: "Groq usage dashboard",
  },
  sarvam: {
    name: "Sarvam",
    usageUrl: "https://dashboard.sarvam.ai/",
    usageLabel: "Sarvam dashboard",
  },
};

export interface ApiSettingsState {
  voiceMode: VoiceServiceChoice;
  transcribeMode: TranscribeServiceChoice;
}

export interface RateLimitHeaders {
  [headerName: string]: string;
}

/**
 * Counts persisted in localStorage.
 * Strictly numeric counts + local date string — never audio, text, or keys.
 */
interface PersistedServiceCounts {
  todayDate: string;
  todayRequests: number;
  totalRequests: number;
  todaySuccesses: number;
  totalSuccesses: number;
  todayFailures: number;
  totalFailures: number;
  todayUnits: number;
  totalUnits: number;
}

export interface ServiceUsageStats extends PersistedServiceCounts {
  // Runtime-only diagnostics (never persisted to localStorage).
  lastError: string | null;
  lastRetryAfterSeconds: number | null;
  lastRetryAtMs: number | null;
  lastRateLimitHeaders: RateLimitHeaders | null;
}

export interface ApiUsageState {
  voice: Record<ApiProvider, ServiceUsageStats>;
  transcription: Record<ApiProvider, ServiceUsageStats>;
}

export interface ServerAttemptReport {
  provider: ApiProvider;
  ok: boolean;
  called?: boolean;
  error?: string | null;
  retryAfterSeconds?: number | null;
  rateLimitHeaders?: RateLimitHeaders | null;
}

const SETTINGS_STORAGE_KEY = "reading-check-api-settings-v1";
const USAGE_STORAGE_KEY = "reading-check-api-usage-v1";

function getLocalDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function createEmptyCounts(today = getLocalDateKey()): PersistedServiceCounts {
  return {
    todayDate: today,
    todayRequests: 0,
    totalRequests: 0,
    todaySuccesses: 0,
    totalSuccesses: 0,
    todayFailures: 0,
    totalFailures: 0,
    todayUnits: 0,
    totalUnits: 0,
  };
}

function createEmptyStats(today = getLocalDateKey()): ServiceUsageStats {
  return {
    ...createEmptyCounts(today),
    lastError: null,
    lastRetryAfterSeconds: null,
    lastRetryAtMs: null,
    lastRateLimitHeaders: null,
  };
}

function nonNegativeNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : 0;
}

function loadSettings(): ApiSettingsState {
  const defaults: ApiSettingsState = {
    voiceMode: "auto",
    transcribeMode: "auto",
  };
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ApiSettingsState>;
    const validVoice = VOICE_SERVICE_OPTIONS.some(
      (o) => o.value === parsed.voiceMode
    );
    const validTranscribe = TRANSCRIBE_SERVICE_OPTIONS.some(
      (o) => o.value === parsed.transcribeMode
    );
    return {
      voiceMode: validVoice ? parsed.voiceMode! : "auto",
      transcribeMode: validTranscribe ? parsed.transcribeMode! : "auto",
    };
  } catch {
    return defaults;
  }
}

function saveSettings(state: ApiSettingsState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        voiceMode: state.voiceMode,
        transcribeMode: state.transcribeMode,
      })
    );
  } catch {
    // Ignore storage errors.
  }
}

function parsePersistedCounts(
  raw: unknown,
  today: string
): PersistedServiceCounts {
  const base = createEmptyCounts(today);
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const storedDate = typeof obj.todayDate === "string" ? obj.todayDate : today;
  const isToday = storedDate === today;
  return {
    todayDate: today,
    todayRequests: isToday ? nonNegativeNumber(obj.todayRequests) : 0,
    totalRequests: nonNegativeNumber(obj.totalRequests),
    todaySuccesses: isToday ? nonNegativeNumber(obj.todaySuccesses) : 0,
    totalSuccesses: nonNegativeNumber(obj.totalSuccesses),
    todayFailures: isToday ? nonNegativeNumber(obj.todayFailures) : 0,
    totalFailures: nonNegativeNumber(obj.totalFailures),
    todayUnits: isToday ? nonNegativeNumber(obj.todayUnits) : 0,
    totalUnits: nonNegativeNumber(obj.totalUnits),
  };
}

function loadUsage(): ApiUsageState {
  const today = getLocalDateKey();
  const empty: ApiUsageState = {
    voice: {
      gemini: createEmptyStats(today),
      groq: createEmptyStats(today),
      sarvam: createEmptyStats(today),
    },
    transcription: {
      gemini: createEmptyStats(today),
      groq: createEmptyStats(today),
      sarvam: createEmptyStats(today),
    },
  };
  if (typeof window === "undefined") return empty;
  try {
    const raw = window.localStorage.getItem(USAGE_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<
      Record<UsageFeature, Partial<Record<ApiProvider, unknown>>>
    >;
    for (const feature of ["voice", "transcription"] as const) {
      for (const provider of API_PROVIDERS) {
        const counts = parsePersistedCounts(parsed?.[feature]?.[provider], today);
        empty[feature][provider] = {
          ...counts,
          lastError: null,
          lastRetryAfterSeconds: null,
          lastRetryAtMs: null,
          lastRateLimitHeaders: null,
        };
      }
    }
  } catch {
    // Ignore malformed storage.
  }
  return empty;
}

function saveUsageCountsOnly(state: ApiUsageState): void {
  if (typeof window === "undefined") return;
  const pickCounts = (s: ServiceUsageStats): PersistedServiceCounts => ({
    todayDate: s.todayDate,
    todayRequests: s.todayRequests,
    totalRequests: s.totalRequests,
    todaySuccesses: s.todaySuccesses,
    totalSuccesses: s.totalSuccesses,
    todayFailures: s.todayFailures,
    totalFailures: s.totalFailures,
    todayUnits: s.todayUnits,
    totalUnits: s.totalUnits,
  });
  try {
    window.localStorage.setItem(
      USAGE_STORAGE_KEY,
      JSON.stringify({
        voice: {
          gemini: pickCounts(state.voice.gemini),
          groq: pickCounts(state.voice.groq),
          sarvam: pickCounts(state.voice.sarvam),
        },
        transcription: {
          gemini: pickCounts(state.transcription.gemini),
          groq: pickCounts(state.transcription.groq),
          sarvam: pickCounts(state.transcription.sarvam),
        },
      })
    );
  } catch {
    // Ignore storage errors.
  }
}

let settingsState: ApiSettingsState = loadSettings();
let usageState: ApiUsageState = loadUsage();

const settingsListeners = new Set<(state: ApiSettingsState) => void>();
const usageListeners = new Set<(state: ApiUsageState) => void>();

function cloneUsage(state: ApiUsageState): ApiUsageState {
  const cloneStats = (s: ServiceUsageStats): ServiceUsageStats => ({
    ...s,
    lastRateLimitHeaders: s.lastRateLimitHeaders
      ? { ...s.lastRateLimitHeaders }
      : null,
  });
  return {
    voice: {
      gemini: cloneStats(state.voice.gemini),
      groq: cloneStats(state.voice.groq),
      sarvam: cloneStats(state.voice.sarvam),
    },
    transcription: {
      gemini: cloneStats(state.transcription.gemini),
      groq: cloneStats(state.transcription.groq),
      sarvam: cloneStats(state.transcription.sarvam),
    },
  };
}

function rolloverToday(stats: ServiceUsageStats, today: string): ServiceUsageStats {
  if (stats.todayDate === today) return stats;
  return {
    ...stats,
    todayDate: today,
    todayRequests: 0,
    todaySuccesses: 0,
    todayFailures: 0,
    todayUnits: 0,
  };
}

function notifySettings(): void {
  const snapshot = { ...settingsState };
  for (const listener of settingsListeners) {
    listener(snapshot);
  }
}

function notifyUsage(): void {
  const snapshot = cloneUsage(usageState);
  for (const listener of usageListeners) {
    listener(snapshot);
  }
}

export function getApiSettings(): ApiSettingsState {
  return { ...settingsState };
}

export function setVoiceServiceChoice(voiceMode: VoiceServiceChoice): void {
  settingsState = { ...settingsState, voiceMode };
  saveSettings(settingsState);
  notifySettings();
}

export function setTranscribeServiceChoice(
  transcribeMode: TranscribeServiceChoice
): void {
  settingsState = { ...settingsState, transcribeMode };
  saveSettings(settingsState);
  notifySettings();
}

export function subscribeApiSettings(
  listener: (state: ApiSettingsState) => void
): () => void {
  settingsListeners.add(listener);
  listener({ ...settingsState });
  return () => {
    settingsListeners.delete(listener);
  };
}

export function getApiUsage(): ApiUsageState {
  const today = getLocalDateKey();
  let rolled = false;
  for (const feature of ["voice", "transcription"] as const) {
    for (const provider of API_PROVIDERS) {
      const current = usageState[feature][provider];
      if (current.todayDate !== today) {
        usageState[feature][provider] = rolloverToday(current, today);
        rolled = true;
      }
    }
  }
  if (rolled) saveUsageCountsOnly(usageState);
  return cloneUsage(usageState);
}

export function subscribeApiUsage(
  listener: (state: ApiUsageState) => void
): () => void {
  usageListeners.add(listener);
  listener(getApiUsage());
  return () => {
    usageListeners.delete(listener);
  };
}

export function recordApiAttempts(
  feature: UsageFeature,
  attempts: ReadonlyArray<ServerAttemptReport> | undefined,
  units: number
): void {
  if (!attempts || attempts.length === 0) return;
  const today = getLocalDateKey();
  const safeUnits = Number.isFinite(units) && units > 0 ? units : 0;
  let countsChanged = false;

  for (const attempt of attempts) {
    if (!API_PROVIDERS.includes(attempt.provider)) continue;
    const current = rolloverToday(usageState[feature][attempt.provider], today);
    const wasCalled = attempt.called !== false;

    const next: ServiceUsageStats = { ...current };
    if (wasCalled) {
      next.todayRequests += 1;
      next.totalRequests += 1;
      next.todayUnits =
        feature === "transcription"
          ? Math.round((next.todayUnits + safeUnits) * 10) / 10
          : Math.round(next.todayUnits + safeUnits);
      next.totalUnits =
        feature === "transcription"
          ? Math.round((next.totalUnits + safeUnits) * 10) / 10
          : Math.round(next.totalUnits + safeUnits);
      if (attempt.ok) {
        next.todaySuccesses += 1;
        next.totalSuccesses += 1;
      } else {
        next.todayFailures += 1;
        next.totalFailures += 1;
      }
      countsChanged = true;
    }

    if (!attempt.ok && attempt.error) {
      next.lastError = attempt.error;
    }
    if (
      typeof attempt.retryAfterSeconds === "number" &&
      Number.isFinite(attempt.retryAfterSeconds) &&
      attempt.retryAfterSeconds >= 0
    ) {
      next.lastRetryAfterSeconds = Math.ceil(attempt.retryAfterSeconds);
      next.lastRetryAtMs = Date.now() + Math.ceil(attempt.retryAfterSeconds) * 1000;
    } else if (attempt.ok) {
      next.lastRetryAfterSeconds = null;
      next.lastRetryAtMs = null;
    }
    if (
      attempt.rateLimitHeaders &&
      Object.keys(attempt.rateLimitHeaders).length > 0
    ) {
      next.lastRateLimitHeaders = { ...attempt.rateLimitHeaders };
    }

    usageState[feature][attempt.provider] = next;
  }

  if (countsChanged) {
    saveUsageCountsOnly(usageState);
  }
  notifyUsage();
}

export function resetApiUsage(): void {
  const today = getLocalDateKey();
  usageState = {
    voice: {
      gemini: createEmptyStats(today),
      groq: createEmptyStats(today),
      sarvam: createEmptyStats(today),
    },
    transcription: {
      gemini: createEmptyStats(today),
      groq: createEmptyStats(today),
      sarvam: createEmptyStats(today),
    },
  };
  saveUsageCountsOnly(usageState);
  notifyUsage();
}

export function formatProviderName(
  provider: ApiProvider | "browser"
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
