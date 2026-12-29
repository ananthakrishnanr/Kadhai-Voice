import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Pause, Play, RotateCcw, Square } from "lucide-react";
import { PASSAGE_TEXT } from "../lib/constants";
import { splitWordIntoSyllables } from "../lib/syllables";
import {
  applyAudioPlaybackRate,
  BROWSER_VOICE_START_TIMEOUT_MS,
  BrowserVoiceSelectedError,
  formatTtsError,
  formatTtsProviderLabel,
  getNaturalSpeech,
  getPlaybackRateForProvider,
  LEAD_SILENCE_SECONDS,
  MAX_TTS_CHUNK_CHARS,
  splitTextUnderLimit,
  TTS_MODEL,
  TtsRequestError,
  waitForAudioFullyLoaded,
  type GeneratedSpeechClip,
  type TtsProvider,
} from "../lib/tts";
import {
  formatProviderName,
  getApiSettings,
  setVoiceServiceChoice,
  type ApiProvider,
} from "../lib/apiSettings";
import { ComicPanels, type ComicPanelItem } from "./ComicPanels";

interface WordSpan {
  index: number;
  text: string;
  start: number;
  end: number;
}

interface ParagraphData {
  index: number;
  text: string;
  words: WordSpan[];
}

interface PlaybackChunk {
  index: number;
  paraIndex: number;
  startWord: number;
  endWord: number; // inclusive
  text: string;
  words: string[];
}

function parseParagraphs(fullText: string): ParagraphData[] {
  const rawParagraphs = fullText
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  return rawParagraphs.map((paraText, pIdx) => {
    const words: WordSpan[] = [];
    const regex = /\S+/g;
    let match: RegExpExecArray | null;
    let wIdx = 0;
    while ((match = regex.exec(paraText)) !== null) {
      words.push({
        index: wIdx++,
        text: match[0],
        start: match.index,
        end: match.index + match[0].length,
      });
    }
    return { index: pIdx, text: paraText, words };
  });
}

function buildPlaybackChunks(paragraphs: ParagraphData[]): PlaybackChunk[] {
  const chunks: PlaybackChunk[] = [];
  for (const para of paragraphs) {
    let startWord = 0;
    for (let i = 0; i < para.words.length; i++) {
      const token = para.words[i].text;
      const endsSentence = /[.!?]["'”’)]*$/.test(token);
      if (endsSentence || i === para.words.length - 1) {
        const slice = para.words.slice(startWord, i + 1);
        const words = slice.map((w) => w.text);
        const sentenceText = words.join(" ");
        if (sentenceText.length <= MAX_TTS_CHUNK_CHARS) {
          chunks.push({
            index: chunks.length,
            paraIndex: para.index,
            startWord,
            endWord: i,
            text: sentenceText,
            words,
          });
        } else {
          // Split long custom sentences into chunks strictly under 2500 characters.
          const subChunks = splitTextUnderLimit(sentenceText, MAX_TTS_CHUNK_CHARS);
          let cursor = startWord;
          for (const sub of subChunks) {
            const subWords = sub.split(/\s+/).filter(Boolean);
            const endIdx = Math.min(i, cursor + subWords.length - 1);
            chunks.push({
              index: chunks.length,
              paraIndex: para.index,
              startWord: cursor,
              endWord: endIdx,
              text: sub,
              words: subWords,
            });
            cursor = endIdx + 1;
          }
        }
        startWord = i + 1;
      }
    }
  }
  return chunks;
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

export function AdaptiveReader() {
  const [text, setText] = useState(PASSAGE_TEXT);
  const [showEditor, setShowEditor] = useState(false);
  const [comicView, setComicView] = useState(false);

  const [speed, setSpeed] = useState(1.0);
  const [fontSize, setFontSize] = useState(26);
  const [letterSpacing, setLetterSpacing] = useState(0.03);
  const [lineHeight, setLineHeight] = useState(1.9);
  const [splitSyllables, setSplitSyllables] = useState(false);

  const [playbackState, setPlaybackState] = useState<
    "idle" | "loading" | "playing" | "paused"
  >("idle");
  const [usingBasicVoice, setUsingBasicVoice] = useState(false);
  const [browserSelectedManually, setBrowserSelectedManually] = useState(false);
  const [failedManualProvider, setFailedManualProvider] =
    useState<ApiProvider | null>(null);
  const [basicVoiceReason, setBasicVoiceReason] = useState<string | null>(null);
  const [voiceSourceLabel, setVoiceSourceLabel] = useState<string | null>(null);
  const [activeClipProvider, setActiveClipProvider] = useState<
    TtsProvider | "browser" | null
  >(null);
  const [highlightMode, setHighlightMode] = useState<
    "word" | "sentence" | "none"
  >("none");
  const [activeParaIndex, setActiveParaIndex] = useState<number | null>(null);
  const [activeWordIndex, setActiveWordIndex] = useState<number | null>(null);
  const [activeSentenceRange, setActiveSentenceRange] = useState<{
    start: number;
    end: number;
  } | null>(null);
  const [sentenceHighlightVisible, setSentenceHighlightVisible] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cancelledRef = useRef(false);
  const playbackTokenRef = useRef(0);
  const highlightRafRef = useRef<number | null>(null);
  const browserStartTimerRef = useRef<number | null>(null);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const activeProviderRef = useRef<TtsProvider | "browser">("gemini");

  const paragraphs = useMemo(() => parseParagraphs(text), [text]);
  const isDefaultPassage = useMemo(
    () => text.trim() === PASSAGE_TEXT.trim(),
    [text]
  );
  const playbackChunks = useMemo(
    () => buildPlaybackChunks(paragraphs),
    [paragraphs]
  );

  const clearHighlightWatcher = () => {
    if (highlightRafRef.current !== null) {
      cancelAnimationFrame(highlightRafRef.current);
      highlightRafRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.ontimeupdate = null;
    }
  };

  const watchLeadSilenceForHighlight = (
    audio: HTMLAudioElement,
    token: number
  ) => {
    clearHighlightWatcher();
    if (audio.currentTime >= LEAD_SILENCE_SECONDS) {
      setSentenceHighlightVisible(true);
      return;
    }
    setSentenceHighlightVisible(false);

    const checkTime = () => {
      if (cancelledRef.current || playbackTokenRef.current !== token) {
        clearHighlightWatcher();
        return;
      }
      if (audio.currentTime >= LEAD_SILENCE_SECONDS) {
        setSentenceHighlightVisible(true);
        clearHighlightWatcher();
        return;
      }
      if (!audio.paused && !audio.ended) {
        highlightRafRef.current = requestAnimationFrame(checkTime);
      }
    };

    audio.ontimeupdate = () => {
      if (audio.currentTime >= LEAD_SILENCE_SECONDS) {
        setSentenceHighlightVisible(true);
        clearHighlightWatcher();
      }
    };
    highlightRafRef.current = requestAnimationFrame(checkTime);
  };

  const applySpeedToAudio = (
    audio: HTMLAudioElement,
    sliderValue: number,
    provider: TtsProvider | "browser" = activeProviderRef.current
  ) => {
    const actualRate = getPlaybackRateForProvider(sliderValue, provider);
    applyAudioPlaybackRate(audio, actualRate);
  };

  useEffect(() => {
    if (audioRef.current) {
      applySpeedToAudio(audioRef.current, speed, activeProviderRef.current);
    }
  }, [speed]);

  const clearBrowserStartTimer = () => {
    if (browserStartTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(browserStartTimerRef.current);
      browserStartTimerRef.current = null;
    }
  };

  const stopSpeech = () => {
    cancelledRef.current = true;
    playbackTokenRef.current++;
    clearHighlightWatcher();
    clearBrowserStartTimer();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setPlaybackState("idle");
    setActiveParaIndex(null);
    setActiveWordIndex(null);
    setActiveSentenceRange(null);
    setSentenceHighlightVisible(false);
    setVoiceSourceLabel(null);
    setActiveClipProvider(null);
    setBrowserSelectedManually(false);
    setFailedManualProvider(null);
  };

  useEffect(() => {
    return () => {
      stopSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const playParagraphWithBasicVoice = (paraIdx: number) => {
    if (cancelledRef.current || paraIdx >= paragraphs.length) {
      setPlaybackState("idle");
      setActiveParaIndex(null);
      setActiveWordIndex(null);
      setActiveSentenceRange(null);
      return;
    }
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSpeechError("No voice synthesis is available on this device.");
      setPlaybackState("idle");
      return;
    }

    const para = paragraphs[paraIdx];
    activeProviderRef.current = "browser";
    setActiveClipProvider("browser");
    setUsingBasicVoice(true);
    setActiveParaIndex(paraIdx);
    setActiveWordIndex(0);
    setActiveSentenceRange(null);
    setHighlightMode("word");

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(para.text);
    const voice = pickBasicVoice();
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || "en-IN";
    // Browser voice plays at the slider value (1.0 = 1.0).
    utterance.rate = speedRef.current;

    let sawBoundary = false;
    utterance.onboundary = (event: SpeechSynthesisEvent) => {
      if (event.name && event.name !== "word") return;
      sawBoundary = true;
      const charIdx = event.charIndex;
      const found = para.words.find(
        (w) => charIdx >= w.start && charIdx < w.end
      );
      if (found) setActiveWordIndex(found.index);
    };

    utterance.onend = () => {
      if (cancelledRef.current) return;
      if (!sawBoundary) setHighlightMode("none");
      if (paraIdx + 1 < paragraphs.length) {
        playParagraphWithBasicVoice(paraIdx + 1);
      } else {
        setPlaybackState("idle");
        setActiveParaIndex(null);
        setActiveWordIndex(null);
      }
    };

    utterance.onerror = () => {
      if (cancelledRef.current) return;
      setPlaybackState("idle");
      setActiveParaIndex(null);
      setActiveWordIndex(null);
      setSpeechError("Could not play basic browser voice.");
    };

    setPlaybackState("playing");
    window.speechSynthesis.speak(utterance);
  };

  const playClipForChunk = async (
    clip: GeneratedSpeechClip,
    chunkIdx: number,
    token: number,
    persistToDb: boolean,
    isAutoSarvamFallback: boolean
  ) => {
    activeProviderRef.current = clip.provider;
    setActiveClipProvider(clip.provider);
    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    applySpeedToAudio(audio, speedRef.current, clip.provider);
    audio.src = clip.audioUrl;
    applySpeedToAudio(audio, speedRef.current, clip.provider);

    // Wait until the clip is fully loaded before starting from time 0.
    await waitForAudioFullyLoaded(audio);

    if (cancelledRef.current || playbackTokenRef.current !== token) return;

    audio.onended = () => {
      clearHighlightWatcher();
      if (cancelledRef.current || playbackTokenRef.current !== token) return;
      if (chunkIdx + 1 < playbackChunks.length) {
        void playChunkNatural(chunkIdx + 1, token);
      } else {
        setPlaybackState("idle");
        setActiveParaIndex(null);
        setActiveWordIndex(null);
        setActiveSentenceRange(null);
        setSentenceHighlightVisible(false);
      }
    };

    audio.onerror = () => {
      clearHighlightWatcher();
      if (cancelledRef.current || playbackTokenRef.current !== token) return;
      if (isAutoSarvamFallback) {
        setPlaybackState("idle");
        setActiveParaIndex(null);
        setActiveWordIndex(null);
        setActiveSentenceRange(null);
        setSentenceHighlightVisible(false);
        setSpeechError("Could not play the fallback Sarvam audio clip.");
        return;
      }
      playChunkWithBasicVoice(
        chunkIdx,
        token,
        "Could not play the generated audio clip.",
        true
      );
    };

    setUsingBasicVoice(false);
    setBrowserSelectedManually(false);
    setFailedManualProvider(null);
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
    audio.currentTime = 0;
    applySpeedToAudio(audio, speedRef.current, clip.provider);
    setPlaybackState("playing");
    await audio.play();
    watchLeadSilenceForHighlight(audio, token);

    // Prepare the next sentence in the background while the current one plays (never preload Sarvam).
    const currentVoiceMode = getApiSettings().voiceMode;
    if (
      chunkIdx + 1 < playbackChunks.length &&
      currentVoiceMode !== "sarvam" &&
      currentVoiceMode !== "browser" &&
      !isAutoSarvamFallback
    ) {
      const nextChunk = playbackChunks[chunkIdx + 1];
      void getNaturalSpeech(nextChunk.text, {
        persistToDb,
      }).catch(() => {
        // Next sentence will retry cleanly when its turn arrives.
      });
    }
  };

  const playChunkWithSarvamFallback = async (
    chunkIdx: number,
    token: number,
    reason: string
  ) => {
    if (
      cancelledRef.current ||
      playbackTokenRef.current !== token ||
      chunkIdx >= playbackChunks.length
    ) {
      return;
    }
    const chunk = playbackChunks[chunkIdx];
    clearHighlightWatcher();
    setUsingBasicVoice(false);
    setBasicVoiceReason(null);
    setPlaybackState("loading");
    setActiveParaIndex(chunk.paraIndex);
    setActiveWordIndex(null);
    setActiveSentenceRange({ start: chunk.startWord, end: chunk.endWord });
    setSentenceHighlightVisible(false);
    setHighlightMode("sentence");
    try {
      const clip = await getNaturalSpeech(chunk.text, {
        provider: "sarvam",
        persistToDb: false,
      });
      if (cancelledRef.current || playbackTokenRef.current !== token) return;
      await playClipForChunk(clip, chunkIdx, token, false, true);
    } catch (sarvamErr) {
      if (cancelledRef.current || playbackTokenRef.current !== token) return;
      setPlaybackState("idle");
      setActiveParaIndex(null);
      setActiveWordIndex(null);
      setActiveSentenceRange(null);
      setSentenceHighlightVisible(false);
      setSpeechError(
        `${reason} | Sarvam fallback failed: ${formatTtsError(sarvamErr)}`
      );
    }
  };

  const playChunkWithBasicVoice = (
    chunkIdx: number,
    token: number,
    reason?: string,
    allowSarvamFallback = false
  ) => {
    clearBrowserStartTimer();
    if (
      cancelledRef.current ||
      playbackTokenRef.current !== token ||
      chunkIdx >= playbackChunks.length
    ) {
      setPlaybackState("idle");
      setActiveParaIndex(null);
      setActiveWordIndex(null);
      setActiveSentenceRange(null);
      return;
    }
    activeProviderRef.current = "browser";
    setActiveClipProvider("browser");
    setUsingBasicVoice(true);
    setVoiceSourceLabel(null);
    if (reason) setBasicVoiceReason(reason);

    const handleBrowserFailure = (browserErr: string) => {
      clearBrowserStartTimer();
      if (cancelledRef.current || playbackTokenRef.current !== token) return;
      if (allowSarvamFallback) {
        try {
          window.speechSynthesis?.cancel();
        } catch {
          // Ignore cancel error.
        }
        const detail = reason ? `${reason} | ${browserErr}` : browserErr;
        void playChunkWithSarvamFallback(chunkIdx, token, detail);
      } else {
        setPlaybackState("idle");
        setActiveParaIndex(null);
        setActiveWordIndex(null);
        setSpeechError(browserErr);
      }
    };

    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      handleBrowserFailure("No browser voice synthesis is available on this device.");
      return;
    }

    const chunk = playbackChunks[chunkIdx];
    const para = paragraphs[chunk.paraIndex];
    setActiveParaIndex(chunk.paraIndex);
    setActiveWordIndex(chunk.startWord);
    setActiveSentenceRange(null);
    setHighlightMode("word");

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(chunk.text);
    const voice = pickBasicVoice();
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || "en-IN";
    // Browser voice plays at the slider value (1.0 = 1.0).
    utterance.rate = speedRef.current;

    let sawBoundary = false;
    let started = false;
    const markStarted = () => {
      if (started) return;
      started = true;
      clearBrowserStartTimer();
      if (cancelledRef.current || playbackTokenRef.current !== token) return;
      setPlaybackState("playing");
    };

    if (allowSarvamFallback) {
      browserStartTimerRef.current = window.setTimeout(() => {
        if (started || cancelledRef.current || playbackTokenRef.current !== token) {
          return;
        }
        started = true;
        handleBrowserFailure(
          `Browser voice did not start within ${BROWSER_VOICE_START_TIMEOUT_MS / 1000} seconds.`
        );
      }, BROWSER_VOICE_START_TIMEOUT_MS);
    }

    utterance.onstart = () => {
      markStarted();
    };

    utterance.onboundary = (event: SpeechSynthesisEvent) => {
      if (event.name && event.name !== "word") return;
      markStarted();
      sawBoundary = true;
      const charIdx = event.charIndex;
      const chunkStartChar = para.words[chunk.startWord]?.start ?? 0;
      const absChar = chunkStartChar + charIdx;
      const found = para.words.find(
        (w) =>
          w.index >= chunk.startWord &&
          w.index <= chunk.endWord &&
          absChar >= w.start &&
          absChar < w.end
      );
      if (found) setActiveWordIndex(found.index);
    };

    utterance.onend = () => {
      markStarted();
      clearBrowserStartTimer();
      if (cancelledRef.current || playbackTokenRef.current !== token) return;
      if (!sawBoundary) setHighlightMode("none");
      if (chunkIdx + 1 < playbackChunks.length) {
        playChunkWithBasicVoice(chunkIdx + 1, token, undefined, allowSarvamFallback);
      } else {
        setPlaybackState("idle");
        setActiveParaIndex(null);
        setActiveWordIndex(null);
      }
    };

    utterance.onerror = (ev) => {
      if (cancelledRef.current || playbackTokenRef.current !== token) return;
      if (ev.error === "canceled" || ev.error === "interrupted") return;
      if (started) {
        clearBrowserStartTimer();
        setPlaybackState("idle");
        setActiveParaIndex(null);
        setActiveWordIndex(null);
        setSpeechError("Could not play basic browser voice.");
        return;
      }
      started = true;
      handleBrowserFailure(`Browser voice error: ${ev.error || "failed"}.`);
    };

    setPlaybackState(allowSarvamFallback ? "loading" : "playing");
    try {
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      started = true;
      handleBrowserFailure(
        err instanceof Error ? err.message : "Could not play basic browser voice."
      );
    }
  };

  const playChunkNatural = async (chunkIdx: number, token: number) => {
    if (
      cancelledRef.current ||
      playbackTokenRef.current !== token ||
      chunkIdx >= playbackChunks.length
    ) {
      setPlaybackState("idle");
      setActiveParaIndex(null);
      setActiveWordIndex(null);
      setActiveSentenceRange(null);
      return;
    }

    const chunk = playbackChunks[chunkIdx];
    const persistToDb = isDefaultPassage;
    clearHighlightWatcher();
    clearBrowserStartTimer();
    setSpeechError(null);
    setPlaybackState("loading");
    setActiveParaIndex(chunk.paraIndex);
    setActiveWordIndex(null);
    setActiveSentenceRange({ start: chunk.startWord, end: chunk.endWord });
    setSentenceHighlightVisible(false);
    setHighlightMode("sentence");

    try {
      // Auto order: saved Gemini/Groq clips -> Gemini -> Groq (then Browser -> Sarvam below).
      const clip = await getNaturalSpeech(chunk.text, {
        persistToDb,
      });

      if (cancelledRef.current || playbackTokenRef.current !== token) return;
      await playClipForChunk(clip, chunkIdx, token, persistToDb, false);
    } catch (err) {
      if (cancelledRef.current || playbackTokenRef.current !== token) return;
      if (err instanceof BrowserVoiceSelectedError) {
        setBrowserSelectedManually(true);
        setFailedManualProvider(null);
        setBasicVoiceReason("Selected in API Settings");
        playChunkWithBasicVoice(chunkIdx, token, undefined, false);
        return;
      }
      setBrowserSelectedManually(false);
      if (err instanceof TtsRequestError && err.manualProvider) {
        setFailedManualProvider(err.manualProvider);
        setSpeechError(
          `${formatProviderName(err.manualProvider)} voice failed: ${formatTtsError(err)}`
        );
        setPlaybackState("idle");
        setActiveParaIndex(null);
        setActiveWordIndex(null);
        setActiveSentenceRange(null);
        setSentenceHighlightVisible(false);
        return;
      }
      setFailedManualProvider(null);
      playChunkWithBasicVoice(chunkIdx, token, formatTtsError(err), true);
    }
  };

  const handlePlay = () => {
    if (playbackChunks.length === 0) return;

    if (playbackState === "paused") {
      if (usingBasicVoice) {
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.resume();
          setPlaybackState("playing");
        }
      } else if (audioRef.current) {
        const audio = audioRef.current;
        const token = playbackTokenRef.current;
        applySpeedToAudio(audio, speedRef.current, activeProviderRef.current);
        audio.play().then(() => {
          setPlaybackState("playing");
          watchLeadSilenceForHighlight(audio, token);
        });
      }
      return;
    }

    cancelledRef.current = false;
    const token = ++playbackTokenRef.current;
    setUsingBasicVoice(false);
    setBasicVoiceReason(null);
    void playChunkNatural(0, token);
  };

  const handlePause = () => {
    clearHighlightWatcher();
    if (usingBasicVoice) {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.pause();
      }
    } else if (audioRef.current) {
      audioRef.current.pause();
    }
    setPlaybackState("paused");
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-ink-muted">
            Reading Aid · Natural Voice (Gemini, Groq, Browser, {TTS_MODEL} fallback)
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-ink">
            Adaptive Reader
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-muted">
            Read along with highlighted sentences, optional syllable breaks, and
            calm typography controls. Text may be sent to Google, Groq or Sarvam
            to create speech; saved default clips are kept in this browser for
            faster replay and custom text stays in session memory only.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            aria-pressed={comicView}
            onClick={() => setComicView((v) => !v)}
            className={`rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
              comicView
                ? "border-sage bg-sage text-ivory hover:bg-sage-hover"
                : "border-border-warm bg-ivory text-ink hover:bg-oat"
            }`}
          >
            {comicView ? "Comic view: On" : "Comic view"}
          </button>
          <button
            type="button"
            onClick={() => setShowEditor((v) => !v)}
            className="rounded-lg border border-border-warm bg-ivory px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-oat"
          >
            {showEditor ? "Hide Custom Text Editor" : "Edit / Paste Custom Text"}
          </button>
        </div>
      </div>

      {/* Custom text editor */}
      {showEditor && (
        <section className="space-y-3 rounded-2xl border border-border-warm bg-ivory p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="adaptive-reader-text"
              className="text-sm font-semibold text-ink"
            >
              Practice text (separate paragraphs with a blank line)
            </label>
            <button
              type="button"
              onClick={() => {
                stopSpeech();
                setText(PASSAGE_TEXT);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-sage underline-offset-4 hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset to Screening Passage
            </button>
          </div>
          <textarea
            id="adaptive-reader-text"
            value={text}
            onChange={(e) => {
              stopSpeech();
              setText(e.target.value);
            }}
            rows={5}
            className="w-full rounded-xl border border-border-warm bg-paper p-3.5 text-sm leading-relaxed text-ink"
            placeholder="Paste or type English text here..."
          />
        </section>
      )}

      {/* Two-zone layout: Reading stage (left) + Control deck (right) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="flex flex-col justify-between rounded-2xl border border-border-warm bg-ivory p-6 sm:p-9 lg:col-span-8">
          <div
            style={{
              fontSize: `${fontSize}px`,
              letterSpacing: `${letterSpacing}em`,
              lineHeight,
            }}
            className="min-h-[240px] select-text space-y-5 text-ink transition-all duration-150"
          >
            {paragraphs.length === 0 ? (
              <p className="text-base text-ink-muted">
                Open the custom text editor to add English sentences to read
                aloud.
              </p>
            ) : comicView ? (
              <ComicPanels
                isDefaultPassage={isDefaultPassage}
                panels={(() => {
                  const items: ComicPanelItem[] = [];
                  for (const para of paragraphs) {
                    const paraChunks = playbackChunks.filter(
                      (c) => c.paraIndex === para.index
                    );
                    const step = isDefaultPassage ? 1 : 2;
                    for (let i = 0; i < paraChunks.length; i += step) {
                      const group = paraChunks.slice(i, i + step);
                      const startWord = group[0].startWord;
                      const endWord = group[group.length - 1].endWord;
                      const panelWords = para.words.filter(
                        (w) => w.index >= startWord && w.index <= endWord
                      );
                      const isActivePara = activeParaIndex === para.index;
                      const isActive =
                        isActivePara &&
                        ((highlightMode === "sentence" &&
                          activeSentenceRange !== null &&
                          activeSentenceRange.end >= startWord &&
                          activeSentenceRange.start <= endWord) ||
                          (highlightMode === "word" &&
                            activeWordIndex !== null &&
                            activeWordIndex >= startWord &&
                            activeWordIndex <= endWord));
                      const panelIdx = items.length;
                      items.push({
                        key: `${para.index}-${startWord}-${endWord}`,
                        panelNumber: panelIdx + 1,
                        sceneIndex:
                          isDefaultPassage && panelIdx < 4 ? panelIdx : null,
                        isActive,
                        caption: panelWords.map((w) => {
                          const isWordHighlighted =
                            isActivePara &&
                            highlightMode === "word" &&
                            activeWordIndex === w.index;
                          const isSentenceHighlighted =
                            isActivePara &&
                            highlightMode === "sentence" &&
                            sentenceHighlightVisible &&
                            activeSentenceRange !== null &&
                            w.index >= activeSentenceRange.start &&
                            w.index <= activeSentenceRange.end;
                          const display = splitSyllables
                            ? splitWordIntoSyllables(w.text)
                            : w.text;

                          return (
                            <span
                              key={w.index}
                              className={`mr-[0.28em] inline-block rounded px-1 transition-colors duration-100 ${
                                isWordHighlighted
                                  ? "bg-warn-bg text-ink ring-1 ring-warn-border"
                                  : isSentenceHighlighted
                                    ? "bg-sage-soft text-ink"
                                    : ""
                              }`}
                            >
                              {display}
                            </span>
                          );
                        }),
                      });
                    }
                  }
                  return items;
                })()}
              />
            ) : (
              paragraphs.map((para) => {
                const isActivePara = activeParaIndex === para.index;
                return (
                  <p key={para.index}>
                    {para.words.map((w) => {
                      const isWordHighlighted =
                        isActivePara &&
                        highlightMode === "word" &&
                        activeWordIndex === w.index;
                      const isSentenceHighlighted =
                        isActivePara &&
                        highlightMode === "sentence" &&
                        sentenceHighlightVisible &&
                        activeSentenceRange !== null &&
                        w.index >= activeSentenceRange.start &&
                        w.index <= activeSentenceRange.end;
                      const display = splitSyllables
                        ? splitWordIntoSyllables(w.text)
                        : w.text;

                      return (
                        <span
                          key={w.index}
                          className={`mr-[0.28em] inline-block rounded px-1 transition-colors duration-100 ${
                            isWordHighlighted
                              ? "bg-warn-bg text-ink ring-1 ring-warn-border"
                              : isSentenceHighlighted
                                ? "bg-sage-soft text-ink"
                                : ""
                          }`}
                        >
                          {display}
                        </span>
                      );
                    })}
                  </p>
                );
              })
            )}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-border-warm pt-5">
            {playbackState === "loading" ? (
              <button
                type="button"
                disabled
                className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-sage px-5 py-2.5 text-sm font-semibold text-ivory opacity-85"
              >
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Generating voice...
              </button>
            ) : playbackState !== "playing" ? (
              <button
                type="button"
                onClick={handlePlay}
                disabled={paragraphs.length === 0}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-sage px-5 py-2.5 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover disabled:opacity-50"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                {playbackState === "paused" ? "Resume" : "Read Aloud"}
              </button>
            ) : (
              <button
                type="button"
                onClick={handlePause}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-sage px-5 py-2.5 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover"
              >
                <Pause className="h-4 w-4" aria-hidden="true" />
                Pause
              </button>
            )}

            <button
              type="button"
              onClick={stopSpeech}
              disabled={playbackState === "idle"}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-lg border border-border-warm bg-paper px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-oat disabled:opacity-40"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Stop
            </button>

            {usingBasicVoice && (
              <span
                className={`text-xs ${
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
              </span>
            )}
            {!usingBasicVoice &&
              playbackState === "playing" &&
              highlightMode === "sentence" && (
                <span className="text-xs text-ink-muted">
                  Highlighting by sentence
                </span>
              )}
            {!usingBasicVoice && voiceSourceLabel && (
              <span className="text-xs text-ink-muted">{voiceSourceLabel}</span>
            )}
            {speechError && (
              <span className="inline-flex flex-wrap items-center gap-2 text-xs text-err-ink">
                <span>{speechError}</span>
                {failedManualProvider && (
                  <button
                    type="button"
                    onClick={() => {
                      setVoiceServiceChoice("auto");
                      setFailedManualProvider(null);
                      setSpeechError(null);
                    }}
                    className="rounded border border-err-border bg-paper px-2 py-0.5 font-medium text-ink transition-colors hover:bg-oat"
                  >
                    Switch to Auto
                  </button>
                )}
              </span>
            )}
          </div>
        </section>

        {/* Control Deck */}
        <aside className="space-y-6 rounded-2xl border border-border-warm bg-ivory p-6 lg:col-span-4">
          <h2 className="text-lg font-semibold text-ink">Reading controls</h2>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border-warm bg-paper px-4 py-3">
            <span className="text-sm font-medium text-ink">
              Syllable splitting
            </span>
            <input
              type="checkbox"
              checked={splitSyllables}
              onChange={(e) => setSplitSyllables(e.target.checked)}
              className="h-5 w-5 rounded accent-sage"
            />
          </label>

          <div className="space-y-5">
            <div>
              <div className="flex items-center justify-between gap-2 text-sm">
                <label htmlFor="slider-speed" className="font-medium text-ink">
                  Speed
                </label>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {activeClipProvider
                    ? `${speed.toFixed(1)}× (${getPlaybackRateForProvider(speed, activeClipProvider).toFixed(2)}× actual)`
                    : `${speed.toFixed(1)}× (1.0× Groq/Sarvam · ${getPlaybackRateForProvider(speed, "gemini").toFixed(2)}× Gemini)`}
                </span>
              </div>
              <input
                id="slider-speed"
                type="range"
                min={0.5}
                max={1.6}
                step={0.1}
                value={speed}
                onChange={(e) => {
                  const nextSpeed = Number(e.target.value);
                  speedRef.current = nextSpeed;
                  setSpeed(nextSpeed);
                  if (audioRef.current) {
                    applySpeedToAudio(audioRef.current, nextSpeed, activeProviderRef.current);
                  }
                }}
                className="reader-slider mt-2.5 w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-sm">
                <label htmlFor="slider-size" className="font-medium text-ink">
                  Font size
                </label>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {fontSize} px
                </span>
              </div>
              <input
                id="slider-size"
                type="range"
                min={18}
                max={40}
                step={1}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="reader-slider mt-2.5 w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-sm">
                <label htmlFor="slider-spacing" className="font-medium text-ink">
                  Letter spacing
                </label>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {letterSpacing.toFixed(2)} em
                </span>
              </div>
              <input
                id="slider-spacing"
                type="range"
                min={0}
                max={0.2}
                step={0.01}
                value={letterSpacing}
                onChange={(e) => setLetterSpacing(Number(e.target.value))}
                className="reader-slider mt-2.5 w-full"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-sm">
                <label htmlFor="slider-height" className="font-medium text-ink">
                  Line height
                </label>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {lineHeight.toFixed(1)}
                </span>
              </div>
              <input
                id="slider-height"
                type="range"
                min={1.4}
                max={2.8}
                step={0.1}
                value={lineHeight}
                onChange={(e) => setLineHeight(Number(e.target.value))}
                className="reader-slider mt-2.5 w-full"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              speedRef.current = 1.0;
              setSpeed(1.0);
              if (audioRef.current) {
                applySpeedToAudio(audioRef.current, 1.0, activeProviderRef.current);
              }
              setFontSize(26);
              setLetterSpacing(0.03);
              setLineHeight(1.9);
              setSplitSyllables(false);
            }}
            className="w-full rounded-lg border border-border-warm bg-paper py-2 text-xs font-medium text-ink transition-colors hover:bg-oat"
          >
            Reset reading controls
          </button>
        </aside>
      </div>
    </div>
  );
}
