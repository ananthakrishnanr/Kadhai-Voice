import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import type {
  AppView,
  ModelLoadState,
  PronunciationDict,
  SessionResults,
} from "./types";
import { formatDateDDMMYYYY } from "./lib/constants";
import { DEFAULT_PRONUNCIATION_DICT } from "./lib/pronunciationDict";
import {
  ensureListener2Loaded,
  getListener2State,
  retryListener2Worker,
  subscribeListener2,
} from "./lib/listener2";
import {
  COMPARISON_SAMPLES,
  GEMINI_TTS_MODEL,
  GEMINI_TTS_SPEAKERS,
  GROQ_TTS_MODEL,
  GROQ_TTS_SPEAKERS,
  LEAD_SILENCE_MS,
  SARVAM_SPEAKERS,
  TTS_MODEL,
  downloadLastTestClip,
  downloadSavedVoiceClip,
  formatTtsProviderLabel,
  formatWaitDuration,
  getVoicePreloadState,
  rebuildDefaultVoices,
  runTestVoiceSample,
  selectSarvamSpeaker,
  startDefaultVoicePreload,
  subscribeVoicePreload,
  type SarvamSpeaker,
  type VoicePreloadItemState,
  type VoicePreloadState,
} from "./lib/tts";
import {
  formatProviderName,
  getApiSettings,
  subscribeApiSettings,
  type ApiSettingsState,
} from "./lib/apiSettings";
import { Header } from "./components/Header";
import { ApiSettingsPanel } from "./components/ApiSettingsPanel";
import { ModelProgressBar } from "./components/ModelProgressBar";
import { StartScreen } from "./components/StartScreen";
import { ScreeningFlow } from "./components/ScreeningFlow";
import { ResultReport } from "./components/ResultReport";
import { AdaptiveReader } from "./components/AdaptiveReader";
import { TestPage } from "./components/TestPage";

export default function App() {
  const [view, setView] = useState<AppView>("start");
  const [apiSettingsOpen, setApiSettingsOpen] = useState(false);
  const [modelState, setModelState] = useState<ModelLoadState>(() =>
    getListener2State()
  );
  const [voicePreload, setVoicePreload] = useState<VoicePreloadState>(() =>
    getVoicePreloadState()
  );
  const [apiSettings, setApiSettings] = useState<ApiSettingsState>(() =>
    getApiSettings()
  );
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>(
    []
  );
  const [selectedBrowserVoice, setSelectedBrowserVoice] = useState<string>("");
  const [showVoiceDetails, setShowVoiceDetails] = useState(false);
  const [showVoiceCompare, setShowVoiceCompare] = useState(false);
  const [playingSampleKey, setPlayingSampleKey] = useState<string | null>(null);
  const [switchingSpeaker, setSwitchingSpeaker] = useState<SarvamSpeaker | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  // Strictly in-session only (no localStorage, no saved audio).
  const [childNickname, setChildNickname] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [screeningComicView, setScreeningComicView] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);
  const [sessionResults, setSessionResults] = useState<SessionResults | null>(
    null
  );
  const [pronDict, setPronDict] = useState<PronunciationDict>(
    DEFAULT_PRONUNCIATION_DICT
  );

  useEffect(() => {
    const unsubscribe = subscribeListener2(setModelState);
    const unsubscribeVoices = subscribeVoicePreload(setVoicePreload);
    const unsubscribeSettings = subscribeApiSettings(setApiSettings);
    // Load robg/speako-phoneme-recognizer (dtype q8, device wasm) at startup.
    ensureListener2Loaded().catch(() => {
      // Error state is already surfaced cleanly via ModelProgressBar.
    });
    // Preload default spelling words and Adaptive Reader passage audio in the background.
    startDefaultVoicePreload();
    return () => {
      unsubscribe();
      unsubscribeVoices();
      unsubscribeSettings();
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    const synth = window.speechSynthesis;
    const refreshVoices = () => {
      const all = synth.getVoices();
      const english = all.filter((v) =>
        v.lang.toLowerCase().startsWith("en")
      );
      const list = (english.length > 0 ? english : all).slice().sort((a, b) => {
        const score = (v: SpeechSynthesisVoice) => {
          const lang = v.lang.toLowerCase();
          if (lang.startsWith("en-in")) return 0;
          if (lang.startsWith("en-gb")) return 1;
          if (lang.startsWith("en-")) return 2;
          return 3;
        };
        return score(a) - score(b) || a.name.localeCompare(b.name);
      });
      setBrowserVoices(list);
      setSelectedBrowserVoice((curr) =>
        curr && list.some((v) => v.name === curr)
          ? curr
          : list[0]?.name || ""
      );
    };
    refreshVoices();
    synth.addEventListener("voiceschanged", refreshVoices);
    return () => {
      synth.removeEventListener("voiceschanged", refreshVoices);
    };
  }, []);

  const voiceMode = apiSettings.voiceMode;
  const voiceModeLabel =
    voiceMode === "auto" ? "Auto" : formatProviderName(voiceMode);

  const handleRetryModel = () => {
    retryListener2Worker().catch(() => {
      // Handled via modelState subscription.
    });
  };

  const handleRebuildVoices = () => {
    setShowVoiceDetails(true);
    void rebuildDefaultVoices();
  };

  const handleToggleTestVoice = () => {
    setShowVoiceCompare((v) => !v);
  };

  const handlePlaySample = async (
    text: string,
    label: string,
    sampleOptions: {
      sarvamSpeaker?: SarvamSpeaker;
      browserVoiceName?: string;
    } = {}
  ) => {
    const scope =
      sampleOptions.sarvamSpeaker ||
      sampleOptions.browserVoiceName ||
      voiceMode;
    const key = `${voiceMode}::${scope}::${label}`;
    if (playingSampleKey === key) return;
    setPlayingSampleKey(key);
    try {
      await runTestVoiceSample(text, label, {
        mode: voiceMode,
        sarvamSpeaker: sampleOptions.sarvamSpeaker ?? voicePreload.activeSpeaker,
        browserVoiceName:
          sampleOptions.browserVoiceName ??
          (selectedBrowserVoice || undefined),
      });
    } finally {
      setPlayingSampleKey((curr) => (curr === key ? null : curr));
    }
  };

  const handleChooseSpeaker = async (speaker: SarvamSpeaker) => {
    if (switchingSpeaker || voicePreload.status === "loading") return;
    setSwitchingSpeaker(speaker);
    setShowVoiceDetails(true);
    try {
      await selectSarvamSpeaker(speaker);
    } finally {
      setSwitchingSpeaker(null);
    }
  };

  const handleDownloadClip = async (cacheKey: string, label: string) => {
    if (downloadingKey === cacheKey) return;
    setDownloadingKey(cacheKey);
    try {
      await downloadSavedVoiceClip(cacheKey, label);
    } finally {
      setDownloadingKey((curr) => (curr === cacheKey ? null : curr));
    }
  };

  const handleDownloadTestClip = () => {
    downloadLastTestClip();
  };

  const formatItemStatus = (item: VoicePreloadItemState) => {
    switch (item.status) {
      case "checking":
        return "Checking";
      case "generating":
        return "Generating";
      case "saved":
        return item.source === "indexeddb" ? "Saved (device)" : "Saved";
      case "stopped":
        return "Stopped";
      case "error":
        if (item.errorStatus === 429) {
          return item.retryAfterSeconds
            ? `Wait ${formatWaitDuration(item.retryAfterSeconds)} (429)`
            : "Wait (429)";
        }
        return item.errorStatus ? `Error ${item.errorStatus}` : "Error";
      default:
        return "Waiting";
    }
  };

  const handleBeginScreening = (
    nickname: string,
    consent: boolean,
    comicView: boolean
  ) => {
    setChildNickname(nickname);
    setConsentAccepted(consent);
    setScreeningComicView(comicView);
    setSessionResults(null);
    setSessionKey((k) => k + 1);
    setView("tasks");
  };

  const handleScreeningComplete = (results: SessionResults) => {
    setSessionResults(results);
    setView("report");
  };

  const handleNewCheck = () => {
    setSessionResults(null);
    setView("start");
  };

  return (
    <div className="flex min-h-screen flex-col bg-paper text-ink">
      <Header
        currentView={view}
        hasReport={sessionResults !== null}
        onNavigate={(next) => {
          if (next === "report" && !sessionResults) return;
          setView(next);
        }}
        onPrimaryAction={() => {
          if (view === "start" && childNickname.trim() && consentAccepted) {
            handleBeginScreening(
              childNickname.trim(),
              consentAccepted,
              screeningComicView
            );
          } else {
            handleNewCheck();
          }
        }}
        primaryActionLabel={sessionResults ? "New Check" : "Start Check"}
        onOpenApiSettings={() => setApiSettingsOpen(true)}
      />

      <ModelProgressBar state={modelState} onRetry={handleRetryModel} />

      {voicePreload.status !== "idle" && (
        <div
          role="status"
          aria-live="polite"
          className="border-b border-border-warm/70 bg-paper"
        >
          <div className="mx-auto max-w-6xl px-4 py-1.5 text-xs text-ink-muted sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3">
                {voicePreload.status === "loading" ? (
                  <span className="font-mono tabular-nums">
                    {voicePreload.rebuilding
                      ? "Rebuilding voices"
                      : "Preparing voices"}{" "}
                    {voicePreload.completed}/{voicePreload.total}
                  </span>
                ) : voicePreload.status === "ready" ? (
                  <span className="text-pass-ink">
                    Voices saved ({voicePreload.completed}/{voicePreload.total})
                  </span>
                ) : voicePreload.rateLimitMessage ? (
                  <span className="text-warn-ink">
                    Voices saved {voicePreload.completed}/{voicePreload.total} ·{" "}
                    {voicePreload.rateLimitMessage}
                  </span>
                ) : voicePreload.stoppedReason ? (
                  <span className="text-err-ink">
                    Voices saved {voicePreload.completed}/{voicePreload.total} ·
                    Stopped after first failure
                  </span>
                ) : (
                  <span>
                    Voices saved {voicePreload.completed}/{voicePreload.total} (
                    {voicePreload.failedCount} failed)
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowVoiceDetails((v) => !v)}
                  className="underline underline-offset-2 transition-colors hover:text-ink"
                >
                  {showVoiceDetails ? "Hide details" : "Show details"}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleTestVoice}
                  className="rounded border border-border-warm bg-ivory px-2.5 py-0.5 font-medium text-ink transition-colors hover:bg-oat"
                >
                  {showVoiceCompare
                    ? `Hide Test voice (${voiceModeLabel})`
                    : `Test voice (${voiceModeLabel})`}
                </button>
                <button
                  type="button"
                  onClick={handleRebuildVoices}
                  disabled={voicePreload.status === "loading"}
                  className="rounded border border-border-warm bg-ivory px-2.5 py-0.5 font-medium text-ink transition-colors hover:bg-oat disabled:opacity-50"
                >
                  Rebuild voices
                </button>
              </div>
            </div>

            {voicePreload.lastTest && (
              <div
                className={`mt-1.5 flex flex-wrap items-start justify-between gap-2 rounded border px-2.5 py-1.5 text-[11px] break-words ${
                  voicePreload.lastTest.ok
                    ? "border-pass-border bg-pass-bg text-pass-ink"
                    : "border-err-border bg-err-bg text-err-ink"
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p>
                    Test &ldquo;{voicePreload.lastTest.sampleLabel || "friend"}&rdquo; (
                    {voicePreload.lastTest.provider
                      ? `${formatTtsProviderLabel(voicePreload.lastTest.provider)} · `
                      : ""}
                    {voicePreload.lastTest.voice}
                    {voicePreload.lastTest.provider !== "browser" &&
                    voicePreload.lastTest.model
                      ? ` · ${voicePreload.lastTest.model}`
                      : ""}
                    {typeof voicePreload.lastTest.pace === "number"
                      ? ` · pace ${voicePreload.lastTest.pace}`
                      : ""}
                    {typeof voicePreload.lastTest.actualRate === "number"
                      ? ` · ${voicePreload.lastTest.actualRate.toFixed(1)}×`
                      : ""}
                    {voicePreload.lastTest.fallbackUsed ? " · fallback" : ""}):{" "}
                    {voicePreload.lastTest.provider === "browser"
                      ? `${voicePreload.lastTest.timeMs}ms`
                      : `HTTP ${voicePreload.lastTest.status} (${voicePreload.lastTest.timeMs}ms)`}{" "}
                    — {voicePreload.lastTest.message}
                  </p>
                  {voicePreload.lastTest.skippedReasons &&
                    voicePreload.lastTest.skippedReasons.length > 0 && (
                      <p className="text-[10px] leading-snug opacity-90">
                        Skipped:{" "}
                        {voicePreload.lastTest.skippedReasons
                          .map(
                            (s) =>
                              `${formatTtsProviderLabel(s.provider)} — ${s.reason}`
                          )
                          .join(" · ")}
                      </p>
                    )}
                </div>
                {voicePreload.lastTest.ok &&
                  voicePreload.lastTest.provider !== "browser" && (
                    <button
                      type="button"
                      onClick={handleDownloadTestClip}
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-pass-border bg-ivory px-2 py-0.5 text-[11px] font-medium text-ink transition-colors hover:bg-oat"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      Download clip
                    </button>
                  )}
              </div>
            )}

            {showVoiceCompare && (
              <div className="mt-2 space-y-2 border-t border-border-warm/60 pt-2">
                {voiceMode === "sarvam" && (
                  <>
                    <p className="text-[11px] text-ink-muted">
                      Test Sarvam <span className="font-mono">{TTS_MODEL}</span>{" "}
                      speakers (en-IN, pace {voicePreload.activePace}, played at
                      1.0× with {LEAD_SILENCE_MS}ms lead-in). Reuses a clip only
                      when service, speaker, and text match.
                    </p>
                    <div className="grid gap-2 md:grid-cols-3">
                      {SARVAM_SPEAKERS.map((speaker) => {
                        const isSelected = voicePreload.activeSpeaker === speaker;
                        const displayName =
                          speaker.charAt(0).toUpperCase() + speaker.slice(1);
                        return (
                          <div
                            key={speaker}
                            className={`rounded-lg border p-2.5 ${
                              isSelected
                                ? "border-sage bg-sage-soft/60"
                                : "border-border-warm/80 bg-ivory"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-ink">
                                {displayName}
                                {isSelected ? " (selected)" : ""}
                              </span>
                              <button
                                type="button"
                                disabled={
                                  isSelected ||
                                  switchingSpeaker !== null ||
                                  voicePreload.status === "loading"
                                }
                                onClick={() => handleChooseSpeaker(speaker)}
                                className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                                  isSelected
                                    ? "border-sage bg-sage text-ivory"
                                    : "border-border-warm bg-paper text-ink hover:bg-oat"
                                }`}
                              >
                                {switchingSpeaker === speaker
                                  ? "Switching…"
                                  : isSelected
                                    ? "In use"
                                    : `Use ${displayName}`}
                              </button>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1">
                              {COMPARISON_SAMPLES.map((sample) => {
                                const sampleKey = `${voiceMode}::${speaker}::${sample.label}`;
                                const isPlayingThis =
                                  playingSampleKey === sampleKey;
                                return (
                                  <button
                                    key={sample.id}
                                    type="button"
                                    disabled={isPlayingThis}
                                    onClick={() =>
                                      handlePlaySample(
                                        sample.text,
                                        sample.label,
                                        { sarvamSpeaker: speaker }
                                      )
                                    }
                                    className="rounded border border-border-warm/80 bg-paper px-2 py-0.5 text-[11px] text-ink transition-colors hover:bg-oat disabled:opacity-50"
                                  >
                                    {isPlayingThis ? "Playing…" : sample.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}

                {voiceMode === "gemini" && (
                  <>
                    <p className="text-[11px] text-ink-muted">
                      Test Gemini{" "}
                      <span className="font-mono">{GEMINI_TTS_MODEL}</span>{" "}
                      (played at 1.1× with {LEAD_SILENCE_MS}ms lead-in). Reuses
                      a clip only when service, speaker, and text match.
                    </p>
                    <div className="grid gap-2 md:grid-cols-2">
                      {GEMINI_TTS_SPEAKERS.map((speaker) => (
                        <div
                          key={speaker}
                          className="rounded-lg border border-sage bg-sage-soft/60 p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ink">
                              {speaker} (selected)
                            </span>
                            <span className="font-mono text-[10px] text-ink-muted">
                              1.1× playback
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1">
                            {COMPARISON_SAMPLES.map((sample) => {
                              const sampleKey = `${voiceMode}::${voiceMode}::${sample.label}`;
                              const isPlayingThis =
                                playingSampleKey === sampleKey;
                              return (
                                <button
                                  key={sample.id}
                                  type="button"
                                  disabled={isPlayingThis}
                                  onClick={() =>
                                    handlePlaySample(sample.text, sample.label)
                                  }
                                  className="rounded border border-border-warm/80 bg-paper px-2 py-0.5 text-[11px] text-ink transition-colors hover:bg-oat disabled:opacity-50"
                                >
                                  {isPlayingThis ? "Playing…" : sample.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {voiceMode === "groq" && (
                  <>
                    <p className="text-[11px] text-ink-muted">
                      Test Groq{" "}
                      <span className="font-mono">{GROQ_TTS_MODEL}</span>{" "}
                      (played at 1.0× with {LEAD_SILENCE_MS}ms lead-in). Reuses
                      a clip only when service, speaker, and text match.
                    </p>
                    <div className="grid gap-2 md:grid-cols-2">
                      {GROQ_TTS_SPEAKERS.map((speaker) => (
                        <div
                          key={speaker}
                          className="rounded-lg border border-sage bg-sage-soft/60 p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ink">
                              {speaker} (selected)
                            </span>
                            <span className="font-mono text-[10px] text-ink-muted">
                              1.0× playback
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1">
                            {COMPARISON_SAMPLES.map((sample) => {
                              const sampleKey = `${voiceMode}::${voiceMode}::${sample.label}`;
                              const isPlayingThis =
                                playingSampleKey === sampleKey;
                              return (
                                <button
                                  key={sample.id}
                                  type="button"
                                  disabled={isPlayingThis}
                                  onClick={() =>
                                    handlePlaySample(sample.text, sample.label)
                                  }
                                  className="rounded border border-border-warm/80 bg-paper px-2 py-0.5 text-[11px] text-ink transition-colors hover:bg-oat disabled:opacity-50"
                                >
                                  {isPlayingThis ? "Playing…" : sample.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {voiceMode === "browser" && (
                  <>
                    <p className="text-[11px] text-ink-muted">
                      Test your browser voice (played at 1.0× with{" "}
                      {LEAD_SILENCE_MS}ms lead-in). No API requests are sent.
                    </p>
                    <div className="rounded-lg border border-border-warm/80 bg-ivory p-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor="test-browser-voice"
                          className="text-xs font-semibold text-ink"
                        >
                          Browser voice
                        </label>
                        {browserVoices.length > 0 ? (
                          <select
                            id="test-browser-voice"
                            value={selectedBrowserVoice}
                            onChange={(e) =>
                              setSelectedBrowserVoice(e.target.value)
                            }
                            className="max-w-full rounded border border-border-warm bg-paper px-2 py-1 text-xs text-ink focus:border-sage focus:outline-none"
                          >
                            {browserVoices.map((voice) => (
                              <option key={`${voice.name}-${voice.lang}`} value={voice.name}>
                                {voice.name} ({voice.lang})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs text-ink-muted">
                            Default browser voice
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {COMPARISON_SAMPLES.map((sample) => {
                          const scope = selectedBrowserVoice || "browser";
                          const sampleKey = `${voiceMode}::${scope}::${sample.label}`;
                          const isPlayingThis = playingSampleKey === sampleKey;
                          return (
                            <button
                              key={sample.id}
                              type="button"
                              disabled={isPlayingThis}
                              onClick={() =>
                                handlePlaySample(sample.text, sample.label, {
                                  browserVoiceName:
                                    selectedBrowserVoice || undefined,
                                })
                              }
                              className="rounded border border-border-warm/80 bg-paper px-2 py-0.5 text-[11px] text-ink transition-colors hover:bg-oat disabled:opacity-50"
                            >
                              {isPlayingThis ? "Playing…" : sample.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

                {voiceMode === "auto" && (
                  <>
                    <p className="text-[11px] text-ink-muted">
                      Auto tests in order: saved Gemini or Groq clips → Gemini (
                      {GEMINI_TTS_SPEAKERS[0]}, 1.1×) → Groq (
                      {GROQ_TTS_SPEAKERS[0]}, 1.0×) → Browser (1.0×, 3s start
                      timeout) → Sarvam ({voicePreload.activeSpeaker}, pace{" "}
                      {voicePreload.activePace}, 1.0×), with {LEAD_SILENCE_MS}ms
                      lead-in.
                    </p>
                    <div className="rounded-lg border border-border-warm/80 bg-ivory p-2.5">
                      <div className="flex flex-wrap gap-1">
                        {COMPARISON_SAMPLES.map((sample) => {
                          const sampleKey = `${voiceMode}::${voicePreload.activeSpeaker}::${sample.label}`;
                          const isPlayingThis = playingSampleKey === sampleKey;
                          return (
                            <button
                              key={sample.id}
                              type="button"
                              disabled={isPlayingThis}
                              onClick={() =>
                                handlePlaySample(sample.text, sample.label, {
                                  sarvamSpeaker: voicePreload.activeSpeaker,
                                  browserVoiceName:
                                    selectedBrowserVoice || undefined,
                                })
                              }
                              className="rounded border border-border-warm/80 bg-paper px-2 py-0.5 text-[11px] text-ink transition-colors hover:bg-oat disabled:opacity-50"
                            >
                              {isPlayingThis ? "Playing…" : sample.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {showVoiceDetails && (
              <div className="mt-2 space-y-2.5 border-t border-border-warm/60 pt-2">
                {voicePreload.stoppedReason && (
                  <p className="rounded border border-err-border bg-err-bg px-2.5 py-1.5 text-[11px] text-err-ink break-words">
                    {voicePreload.stoppedReason}
                  </p>
                )}

                {voicePreload.rateLimitMessage && (
                  <p className="rounded border border-warn-border bg-warn-bg px-2.5 py-1.5 text-[11px] text-warn-ink">
                    {voicePreload.rateLimitMessage} Preloading paused without
                    immediate retries.
                    {voicePreload.rateLimitWaitSeconds !== null
                      ? ` Suggested wait: ${formatWaitDuration(voicePreload.rateLimitWaitSeconds)}.`
                      : ""}
                  </p>
                )}

                <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-5">
                  {voicePreload.items.map((item) => (
                    <li
                      key={item.id}
                      className="rounded border border-border-warm/70 bg-ivory px-2.5 py-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-ink">
                          {item.label}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums">
                          <span
                            className={
                              item.status === "saved"
                                ? "text-pass-ink"
                                : item.status === "error"
                                  ? "text-err-ink"
                                  : item.status === "generating"
                                    ? "text-warn-ink"
                                    : "text-ink-muted"
                            }
                          >
                            {formatItemStatus(item)}
                          </span>
                          {item.generationMs !== null && (
                            <span className="ml-1.5 text-ink-muted">
                              {item.generationMs}ms
                            </span>
                          )}
                        </span>
                      </div>
                      {item.error && (
                        <p className="mt-1 break-words text-[10px] leading-snug text-err-ink">
                          {item.error}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>

                <div className="border-t border-border-warm/60 pt-2">
                  <p className="font-medium text-ink">
                    Saved in IndexedDB ({voicePreload.savedDbClips.length})
                  </p>
                  {voicePreload.savedDbClips.length === 0 ? (
                    <p className="mt-1 text-[11px] text-ink-muted">
                      No voice clips saved in IndexedDB yet.
                    </p>
                  ) : (
                    <ul className="mt-1.5 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                      {voicePreload.savedDbClips.map((clip) => (
                        <li
                          key={clip.cacheKey}
                          className="flex items-center justify-between gap-2 rounded border border-border-warm/60 bg-ivory px-2.5 py-1 text-[11px]"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-ink">{clip.label}</p>
                            <p className="truncate font-mono text-[10px] text-ink-muted">
                              {clip.provider} · {clip.voice} · pace {clip.pace}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={downloadingKey === clip.cacheKey}
                            onClick={() =>
                              handleDownloadClip(clip.cacheKey, clip.label)
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded border border-border-warm bg-paper px-2 py-0.5 text-[10px] font-medium text-ink transition-colors hover:bg-oat disabled:opacity-50"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            Download clip
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <main className="flex-1">
        {view === "start" && (
          <StartScreen
            initialNickname={childNickname}
            initialConsent={consentAccepted}
            initialComicView={screeningComicView}
            onBeginScreening={handleBeginScreening}
            onOpenReader={() => setView("reader")}
            onOpenTestPage={() => setView("test")}
          />
        )}

        {view === "tasks" && (
          <ScreeningFlow
            key={sessionKey}
            childNickname={childNickname}
            dateFormatted={formatDateDDMMYYYY()}
            modelState={modelState}
            pronDict={pronDict}
            comicView={screeningComicView}
            onFinish={handleScreeningComplete}
          />
        )}

        {view === "report" && sessionResults && (
          <ResultReport
            results={sessionResults}
            onOpenReader={() => setView("reader")}
            onNewCheck={handleNewCheck}
          />
        )}

        {view === "reader" && <AdaptiveReader />}

        {view === "test" && (
          <TestPage
            modelState={modelState}
            pronDict={pronDict}
            onUpdatePronDict={setPronDict}
          />
        )}
      </main>

      <footer className="border-t border-border-warm bg-paper py-5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 text-xs text-ink-muted sm:px-6">
          <span>
            Reading Check · English early reading screening and learning aid
            (not a diagnosis)
          </span>
          <span>
            In-session only · Audio is never saved · Rules are placeholder, not
            clinically validated
          </span>
        </div>
      </footer>

      {apiSettingsOpen && (
        <ApiSettingsPanel onClose={() => setApiSettingsOpen(false)} />
      )}
    </div>
  );
}
