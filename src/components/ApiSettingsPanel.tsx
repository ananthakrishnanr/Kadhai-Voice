import { useEffect, useState } from "react";
import { ExternalLink, RotateCcw, X } from "lucide-react";
import {
  API_PROVIDERS,
  PROVIDER_META,
  TRANSCRIBE_SERVICE_OPTIONS,
  VOICE_SERVICE_OPTIONS,
  getApiSettings,
  getApiUsage,
  resetApiUsage,
  setTranscribeServiceChoice,
  setVoiceServiceChoice,
  subscribeApiSettings,
  subscribeApiUsage,
  type ApiProvider,
  type ApiSettingsState,
  type ApiUsageState,
  type ServiceUsageStats,
  type UsageFeature,
} from "../lib/apiSettings";
import { formatWaitDuration } from "../lib/tts";

interface ApiSettingsPanelProps {
  onClose: () => void;
}

function formatRetryText(stats: ServiceUsageStats, nowMs: number): string | null {
  if (stats.lastRetryAfterSeconds === null && stats.lastRetryAtMs === null) {
    return null;
  }
  if (stats.lastRetryAtMs !== null) {
    const remaining = Math.ceil((stats.lastRetryAtMs - nowMs) / 1000);
    if (remaining > 0) {
      return `Retry in ${formatWaitDuration(remaining)}`;
    }
    return `Last retry hint: ${formatWaitDuration(stats.lastRetryAfterSeconds)}`;
  }
  return formatWaitDuration(stats.lastRetryAfterSeconds);
}

function formatUnits(feature: UsageFeature, value: number): string {
  if (feature === "voice") {
    return `${Math.round(value).toLocaleString()} chars`;
  }
  return `${value.toFixed(1)} s audio`;
}

export function ApiSettingsPanel({ onClose }: ApiSettingsPanelProps) {
  const [settings, setSettings] = useState<ApiSettingsState>(() =>
    getApiSettings()
  );
  const [usage, setUsage] = useState<ApiUsageState>(() => getApiUsage());
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const unsubSettings = subscribeApiSettings(setSettings);
    const unsubUsage = subscribeApiUsage(setUsage);
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      unsubSettings();
      unsubUsage();
      window.clearInterval(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const renderUsageRow = (feature: UsageFeature, provider: ApiProvider) => {
    const stats = usage[feature][provider];
    const meta = PROVIDER_META[provider];
    const retryText = formatRetryText(stats, nowMs);
    const limitEntries = stats.lastRateLimitHeaders
      ? Object.entries(stats.lastRateLimitHeaders)
      : [];

    return (
      <div
        key={`${feature}-${provider}`}
        className="rounded-xl border border-border-warm bg-paper p-3.5 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-ink">{meta.name}</span>
            <span className="text-[11px] text-ink-muted">
              {feature === "voice" ? "Voice" : "Transcription"}
            </span>
          </div>
          <a
            href={meta.usageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-sage underline-offset-2 hover:underline"
          >
            {meta.usageLabel}
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>

        <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
          <div>
            <dt className="text-[10px] text-ink-muted">Requests (today / total)</dt>
            <dd className="font-mono font-medium text-ink tabular-nums">
              {stats.todayRequests} / {stats.totalRequests}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-ink-muted">Succeeded (today / total)</dt>
            <dd className="font-mono font-medium text-pass-ink tabular-nums">
              {stats.todaySuccesses} / {stats.totalSuccesses}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-ink-muted">Failed (today / total)</dt>
            <dd className="font-mono font-medium text-err-ink tabular-nums">
              {stats.todayFailures} / {stats.totalFailures}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-ink-muted">
              {feature === "voice" ? "Chars sent (today / total)" : "Audio sent (today / total)"}
            </dt>
            <dd className="font-mono font-medium text-ink tabular-nums">
              {formatUnits(feature, stats.todayUnits)} /{" "}
              {formatUnits(feature, stats.totalUnits)}
            </dd>
          </div>
        </dl>

        {retryText && (
          <p className="mt-2 text-[11px] font-medium text-warn-ink">
            {retryText}
          </p>
        )}

        {limitEntries.length > 0 && (
          <div className="mt-2 rounded border border-border-warm/80 bg-ivory px-2.5 py-1.5">
            <p className="text-[10px] font-medium text-ink-muted">
              Limit headers returned by API:
            </p>
            <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10px] text-ink">
              {limitEntries.map(([name, val]) => (
                <span key={name}>
                  {name}: {val}
                </span>
              ))}
            </div>
          </div>
        )}

        {stats.lastError && (
          <p className="mt-2 break-words rounded border border-err-border bg-err-bg px-2.5 py-1 text-[11px] text-err-ink">
            Last error: {stats.lastError}
          </p>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="my-auto w-full max-w-4xl rounded-2xl border border-border-warm bg-ivory p-5 shadow-lg sm:p-7">
        <div className="flex items-start justify-between gap-4 border-b border-border-warm pb-4">
          <div>
            <h2
              id="api-settings-title"
              className="text-xl font-semibold text-ink"
            >
              API Settings
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              For a grown-up. Choose which speech service to use and view
              app-tracked usage counts.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close API Settings"
            className="rounded-lg border border-border-warm bg-paper p-1.5 text-ink-muted transition-colors hover:bg-oat hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Service Switching */}
        <section className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-border-warm bg-paper p-4">
              <label
                htmlFor="api-voice-mode"
                className="block text-sm font-semibold text-ink"
              >
                Voice service
              </label>
              <select
                id="api-voice-mode"
                value={settings.voiceMode}
                onChange={(e) =>
                  setVoiceServiceChoice(
                    e.target.value as ApiSettingsState["voiceMode"]
                  )
                }
                className="mt-2 w-full rounded-lg border border-border-warm bg-ivory px-3 py-2 text-sm text-ink"
              >
                {VOICE_SERVICE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">
                Auto tries saved Gemini or Groq clips, Gemini, Groq, Browser
                (3s start timeout), then Sarvam. A manual choice uses only that
                service and shows any error. Speed ×1.1 applies only to Gemini;
                Groq, Sarvam, and Browser play at 1.0× (slow spelling stays
                0.8×).
              </p>
            </div>

            <div className="rounded-xl border border-border-warm bg-paper p-4">
              <label
                htmlFor="api-transcribe-mode"
                className="block text-sm font-semibold text-ink"
              >
                Transcription service
              </label>
              <select
                id="api-transcribe-mode"
                value={settings.transcribeMode}
                onChange={(e) =>
                  setTranscribeServiceChoice(
                    e.target.value as ApiSettingsState["transcribeMode"]
                  )
                }
                className="mt-2 w-full rounded-lg border border-border-warm bg-ivory px-3 py-2 text-sm text-ink"
              >
                {TRANSCRIBE_SERVICE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">
                Auto tries Gemini, Groq, then Sarvam. A manual choice uses only
                that service and shows any error without switching. Changes
                apply to the next request.
              </p>
            </div>
          </div>

          <p className="text-[11px] text-ink-muted">
            Choices are remembered in this browser. Saved voice clips are cached
            by service and speaker, so switching back never regenerates a clip
            that is already saved.
          </p>
        </section>

        {/* Usage Section */}
        <section className="mt-6 space-y-4 border-t border-border-warm pt-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-ink">
                Usage (tracked by this app)
              </h3>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Counts below are tracked by this app on this device only.
                Remaining balance is never estimated here — open each
                provider&apos;s usage page for account limits. Only counts are
                stored in localStorage; audio, text, and API keys are never
                stored. Last errors and rate-limit headers stay in session
                memory only.
              </p>
            </div>
            <button
              type="button"
              onClick={resetApiUsage}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border-warm bg-paper px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-oat"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset counts
            </button>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Voice (tracked by this app)
              </h4>
              <div className="grid gap-2.5">
                {API_PROVIDERS.map((provider) =>
                  renderUsageRow("voice", provider)
                )}
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Transcription (tracked by this app)
              </h4>
              <div className="grid gap-2.5">
                {API_PROVIDERS.map((provider) =>
                  renderUsageRow("transcription", provider)
                )}
              </div>
            </div>
          </div>
        </section>

        <div className="mt-6 flex justify-end border-t border-border-warm pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-sage px-4 py-2 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
