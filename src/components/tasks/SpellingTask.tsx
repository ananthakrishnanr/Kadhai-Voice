import { useEffect, useRef, useState } from "react";
import { ArrowRight, Loader2, Volume2 } from "lucide-react";
import type { SpellingTaskResult } from "../../types";
import { SPELLING_WORDS } from "../../lib/constants";
import { scoreSpelling } from "../../lib/phonemeScoring";
import {
  applyAudioPlaybackRate,
  BROWSER_VOICE_START_TIMEOUT_MS,
  BrowserVoiceSelectedError,
  formatTtsError,
  formatTtsProviderLabel,
  getNaturalSpeech,
  getPlaybackRateForProvider,
  TtsRequestError,
  waitForAudioFullyLoaded,
  type GeneratedSpeechClip,
  type TtsProvider,
} from "../../lib/tts";
import {
  formatProviderName,
  setVoiceServiceChoice,
  type ApiProvider,
} from "../../lib/apiSettings";

interface SpellingTaskProps {
  comicView?: boolean;
  onComplete: (result: SpellingTaskResult) => void;
}

function pickBasicVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  const inVoice = voices.find((v) => v.lang.toLowerCase().startsWith("en-in"));
  if (inVoice) return inVoice;
  const gbVoice = voices.find((v) => v.lang.toLowerCase().startsWith("en-gb"));
  if (gbVoice) return gbVoice;
  return voices.find((v) => v.lang.toLowerCase().startsWith("en")) || null;
}

export function SpellingTask({
  comicView = false,
  onComplete,
}: SpellingTaskProps) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<string[]>(() =>
    SPELLING_WORDS.map(() => "")
  );
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [usingBasicVoice, setUsingBasicVoice] = useState(false);
  const [browserSelectedManually, setBrowserSelectedManually] = useState(false);
  const [failedManualProvider, setFailedManualProvider] =
    useState<ApiProvider | null>(null);
  const [basicVoiceReason, setBasicVoiceReason] = useState<string | null>(null);
  const [voiceSourceLabel, setVoiceSourceLabel] = useState<string | null>(null);
  const [playedOnce, setPlayedOnce] = useState<boolean[]>(() =>
    SPELLING_WORDS.map(() => false)
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioSrcRef = useRef<string | null>(null);
  const browserStartTimerRef = useRef<number | null>(null);
  const playTokenRef = useRef(0);

  const currentWord = SPELLING_WORDS[index];
  const currentAnswer = answers[index];

  const clearBrowserStartTimer = () => {
    if (browserStartTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(browserStartTimerRef.current);
      browserStartTimerRef.current = null;
    }
  };

  const stopAnyAudio = () => {
    playTokenRef.current++;
    clearBrowserStartTimer();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  };

  useEffect(() => {
    return () => {
      stopAnyAudio();
    };
  }, []);

  const applySpellingPlaybackRate = (
    audio: HTMLAudioElement,
    slow: boolean,
    provider: TtsProvider
  ) => {
    // Slow button stays at 0.8. Normal speed applies x1.1 ONLY to Gemini audio.
    const rate = slow ? 0.8 : getPlaybackRateForProvider(1.0, provider);
    applyAudioPlaybackRate(audio, rate);
  };

  const playGeneratedClip = async (
    clip: GeneratedSpeechClip,
    slow: boolean,
    token: number,
    isAutoSarvamFallback = false
  ) => {
    try {
      const audio = audioRef.current ?? new Audio();
      audioRef.current = audio;
      applySpellingPlaybackRate(audio, slow, clip.provider);

      if (audioSrcRef.current !== clip.audioUrl) {
        audioSrcRef.current = clip.audioUrl;
        audio.src = clip.audioUrl;
        applySpellingPlaybackRate(audio, slow, clip.provider);
      }

      // Always ensure the audio is fully loaded before playing from time 0.
      await waitForAudioFullyLoaded(audio);
      if (playTokenRef.current !== token) return;

      audio.currentTime = 0;
      // Set playbackRate again right before play() because loading a new source can reset it.
      applySpellingPlaybackRate(audio, slow, clip.provider);

      setUsingBasicVoice(false);
      setBasicVoiceReason(null);
      const providerLabel = formatTtsProviderLabel(clip.provider);
      setVoiceSourceLabel(
        isAutoSarvamFallback
          ? `Voice: ${providerLabel} (${clip.model}, ${clip.voice}, fallback)`
          : clip.source === "indexeddb"
            ? `Saved clip · ${providerLabel} (${clip.model}, ${clip.voice})`
            : clip.fallbackUsed
              ? `Voice: ${providerLabel} (${clip.model}, ${clip.voice}, fallback)`
              : `Voice: ${providerLabel} (${clip.model}, ${clip.voice})`
      );
      await audio.play();
    } catch (playErr) {
      if (playTokenRef.current !== token) return;
      const msg =
        playErr instanceof Error
          ? playErr.message
          : "Could not play the saved audio clip.";
      setSpeechError(msg);
    } finally {
      if (playTokenRef.current === token) {
        setIsLoadingAudio(false);
        setPlayedOnce((prev) => {
          const next = [...prev];
          next[index] = true;
          return next;
        });
      }
    }
  };

  const fallbackToSarvamAfterBrowser = async (
    slow: boolean,
    token: number,
    combinedReason: string
  ) => {
    if (playTokenRef.current !== token) return;
    setIsLoadingAudio(true);
    setUsingBasicVoice(false);
    setBasicVoiceReason(null);
    setSpeechError(null);
    try {
      const clip = await getNaturalSpeech(currentWord, {
        provider: "sarvam",
        persistToDb: false,
      });
      if (playTokenRef.current !== token) return;
      await playGeneratedClip(clip, slow, token, true);
    } catch (sarvamErr) {
      if (playTokenRef.current !== token) return;
      setSpeechError(
        `${combinedReason} | Sarvam fallback failed: ${formatTtsError(sarvamErr)}`
      );
      setIsLoadingAudio(false);
    }
  };

  const fallbackToBasicVoice = (
    slow: boolean,
    reason: string,
    token: number,
    allowSarvamFallback: boolean
  ) => {
    setUsingBasicVoice(true);
    setVoiceSourceLabel(null);
    setBasicVoiceReason(reason);

    const handleBrowserFailure = (browserErr: string) => {
      clearBrowserStartTimer();
      if (playTokenRef.current !== token) return;
      if (allowSarvamFallback) {
        try {
          window.speechSynthesis?.cancel();
        } catch {
          // Ignore cancel error.
        }
        const detail = reason
          ? `${reason} | ${browserErr}`
          : browserErr;
        void fallbackToSarvamAfterBrowser(slow, token, detail);
      } else {
        setSpeechError(browserErr);
        setIsLoadingAudio(false);
      }
    };

    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      handleBrowserFailure("No browser voice synthesis is available on this device.");
      return;
    }

    let settled = false;
    const markStarted = () => {
      if (settled) return;
      settled = true;
      clearBrowserStartTimer();
      if (playTokenRef.current !== token) return;
      setIsLoadingAudio(false);
      setPlayedOnce((prev) => {
        const next = [...prev];
        next[index] = true;
        return next;
      });
    };

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(currentWord);
    const voice = pickBasicVoice();
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || "en-IN";
    // Browser voice plays at 1.0 (or 0.8 for slow), no x1.1 multiplier.
    utterance.rate = slow ? 0.8 : 1.0;

    if (allowSarvamFallback) {
      browserStartTimerRef.current = window.setTimeout(() => {
        if (settled || playTokenRef.current !== token) return;
        settled = true;
        handleBrowserFailure(
          `Browser voice did not start within ${BROWSER_VOICE_START_TIMEOUT_MS / 1000} seconds.`
        );
      }, BROWSER_VOICE_START_TIMEOUT_MS);
    }

    utterance.onstart = () => {
      markStarted();
    };
    utterance.onend = () => {
      markStarted();
    };
    utterance.onerror = (ev) => {
      if (settled || playTokenRef.current !== token) return;
      if (ev.error === "canceled" || ev.error === "interrupted") return;
      settled = true;
      handleBrowserFailure(
        `Browser voice error: ${ev.error || "failed"}.`
      );
    };

    try {
      window.speechSynthesis.speak(utterance);
      if (!allowSarvamFallback) {
        markStarted();
      }
    } catch (err) {
      settled = true;
      handleBrowserFailure(
        err instanceof Error ? err.message : "Could not play browser voice."
      );
    }
  };

  const speakWord = async (slow: boolean) => {
    setSpeechError(null);
    setFailedManualProvider(null);
    setBrowserSelectedManually(false);
    stopAnyAudio();
    const token = playTokenRef.current;
    setIsLoadingAudio(true);

    let clip;
    try {
      // Always use the exact same saved normal clip for both Play and Play Slowly.
      clip = await getNaturalSpeech(currentWord, {
        persistToDb: true,
      });
    } catch (err) {
      if (playTokenRef.current !== token) return;
      if (err instanceof BrowserVoiceSelectedError) {
        setBrowserSelectedManually(true);
        fallbackToBasicVoice(slow, "", token, false);
        return;
      }
      if (err instanceof TtsRequestError && err.manualProvider) {
        setUsingBasicVoice(false);
        setVoiceSourceLabel(null);
        setFailedManualProvider(err.manualProvider);
        setSpeechError(
          `${formatProviderName(err.manualProvider)} voice failed: ${formatTtsError(err)}`
        );
        setIsLoadingAudio(false);
        return;
      }
      fallbackToBasicVoice(slow, formatTtsError(err), token, true);
      return;
    }

    if (playTokenRef.current !== token) return;
    await playGeneratedClip(clip, slow, token, false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    stopAnyAudio();
    if (index < SPELLING_WORDS.length - 1) {
      setUsingBasicVoice(false);
      setBasicVoiceReason(null);
      setVoiceSourceLabel(null);
      setSpeechError(null);
      setIndex(index + 1);
    } else {
      onComplete(scoreSpelling(SPELLING_WORDS, answers));
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div
        className={`rounded-2xl bg-ivory p-6 sm:p-10 ${
          comicView
            ? "border-2 border-border-warm"
            : "border border-border-warm"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-ink-muted">
          <span>
            {comicView ? "Chapter 3 of 3 · Spelling" : "Task 3 of 3 · Spelling"}
          </span>
          <span className="font-mono tabular-nums">
            Word {index + 1} of {SPELLING_WORDS.length}
          </span>
        </div>

        {comicView && (
          <div
            className="mt-4 flex items-center justify-center gap-2"
            aria-label={`Word ${index + 1} of ${SPELLING_WORDS.length}`}
          >
            {SPELLING_WORDS.map((_, idx) => {
              const attempted = idx < index;
              const current = idx === index;
              return (
                <span
                  key={idx}
                  aria-hidden="true"
                  className={`h-3 w-3 rounded-full ${
                    attempted
                      ? "border border-warn-ink/30 bg-warn-border"
                      : current
                        ? "border-2 border-sage bg-sage-soft"
                        : "border border-border-warm bg-oat"
                  }`}
                />
              );
            })}
          </div>
        )}

        <p className="mt-2 text-sm text-ink-muted">
          {comicView
            ? "Listen carefully and type your best try. You can replay any word as many times as you like."
            : "Listen to the word and ask the child to type it. Matching ignores capital letters and extra spaces before or after the word."}
        </p>

        <div className="my-8 flex flex-wrap items-center justify-center gap-3 rounded-2xl bg-paper px-6 py-8">
          <button
            type="button"
            disabled={isLoadingAudio}
            onClick={() => speakWord(false)}
            className="inline-flex min-h-[50px] items-center gap-2 rounded-lg bg-sage px-6 py-2.5 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover disabled:opacity-60"
          >
            {isLoadingAudio ? (
              <Loader2
                className={comicView ? "h-5 w-5" : "h-5 w-5 animate-spin"}
                aria-hidden="true"
              />
            ) : (
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            )}
            {isLoadingAudio
              ? "Loading..."
              : playedOnce[index]
                ? "Replay Word"
                : "Play Word"}
          </button>

          <button
            type="button"
            disabled={isLoadingAudio}
            onClick={() => speakWord(true)}
            className="inline-flex min-h-[50px] items-center gap-2 rounded-lg border border-border-warm bg-ivory px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-oat disabled:opacity-60"
          >
            <Volume2 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            Play Slowly
          </button>
        </div>

        {usingBasicVoice && (
          <p
            className={`mb-4 text-center text-xs ${
              browserSelectedManually
                ? "text-ink-muted"
                : "font-semibold text-warn-ink"
            }`}
          >
            {browserSelectedManually
              ? "Voice: Browser (selected in API Settings)"
              : "Using basic voice"}
            {!browserSelectedManually && basicVoiceReason ? (
              <span className="font-normal text-ink-muted">
                {" "}
                — {basicVoiceReason}
              </span>
            ) : null}
          </p>
        )}
        {!usingBasicVoice && voiceSourceLabel && (
          <p className="mb-4 text-center text-xs text-ink-muted">
            {voiceSourceLabel}
          </p>
        )}

        {speechError && (
          <div className="mb-4 flex flex-wrap items-center justify-center gap-2 text-center text-sm text-err-ink">
            <span>{speechError}</span>
            {failedManualProvider && (
              <button
                type="button"
                onClick={() => {
                  setVoiceServiceChoice("auto");
                  setFailedManualProvider(null);
                  setSpeechError(null);
                }}
                className="rounded border border-err-border bg-paper px-2.5 py-0.5 text-xs font-medium text-ink transition-colors hover:bg-oat"
              >
                Switch to Auto
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="spelling-input"
              className="block text-sm font-semibold text-ink"
            >
              Type the word you heard
            </label>
            <input
              id="spelling-input"
              type="text"
              value={currentAnswer}
              onChange={(e) => {
                const value = e.target.value;
                setAnswers((prev) => {
                  const next = [...prev];
                  next[index] = value;
                  return next;
                });
              }}
              placeholder="Type spelling here"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              className="mt-1.5 w-full rounded-xl border border-border-warm bg-paper px-4 py-3 text-center text-2xl font-medium tracking-wide text-ink placeholder:text-ink-muted/50"
            />
          </div>

          <div className="flex justify-center">
            <button
              type="submit"
              disabled={currentAnswer.trim().length === 0}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-sage px-6 py-2.5 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover disabled:cursor-not-allowed disabled:opacity-45"
            >
              {index < SPELLING_WORDS.length - 1
                ? "Next Word"
                : comicView
                  ? "Finish Chapter 3"
                  : "Finish & View Report"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
