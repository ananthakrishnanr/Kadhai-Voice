export const PASSAGE_TEXT =
  "Meera walked to the small mango grove behind her school. She carried a blue basket to collect fallen leaves for her science chart. A tiny green parrot sat on a low branch and watched her quietly. Meera smiled at the bird and picked up three dry leaves before the bell rang.";

export const SPELLING_WORDS: readonly string[] = [
  "friend",
  "school",
  "water",
  "bright",
  "basket",
  "quiet",
];

export type RanColour = "red" | "blue" | "black" | "white";

// 4 rows x 5 columns = 20 plain colour squares (5 of each, no identical neighbours side by side).
export const RAN_GRID: readonly RanColour[] = [
  "red",
  "blue",
  "white",
  "black",
  "red",
  "black",
  "white",
  "red",
  "blue",
  "white",
  "blue",
  "red",
  "black",
  "white",
  "black",
  "white",
  "black",
  "blue",
  "red",
  "blue",
];

// Clear high-contrast colours for the 4x5 rapid naming grid.
export const RAN_COLOUR_HEX: Record<RanColour, string> = {
  red: "#C9433B",
  blue: "#2E69A3",
  black: "#1C1C1C",
  white: "#FFFFFF",
};

// Exact phoneme vocabulary verified from robg/speako-phoneme-recognizer/vocab.json (38 symbols).
export const SPEAKO_PHONEME_SYMBOLS: readonly string[] = [
  // Diphthongs (2-char symbols — match first in greedy longest-match tokenizer)
  "aɪ",
  "aʊ",
  "eɪ",
  "oʊ",
  "ɔɪ",
  // Single-character symbols
  "b",
  "d",
  "f",
  "g",
  "h",
  "i",
  "j",
  "k",
  "l",
  "m",
  "n",
  "p",
  "s",
  "t",
  "u",
  "v",
  "w",
  "z",
  "æ",
  "ð",
  "ŋ",
  "ɑ",
  "ə",
  "ɛ",
  "ɝ",
  "ɪ",
  "ɹ",
  "ɾ",
  "ʃ",
  "ʊ",
  "ʤ",
  "ʧ",
  "θ",
];

export const MODEL_ID = "robg/speako-phoneme-recognizer";

export const THRESHOLDS = {
  passage: { pass: 0.85, borderline: 0.7 },
  spelling: { pass: 0.75, borderline: 0.55 },
  ranSeconds: { pass: 35, borderline: 50 },
  ranMinMatchedColours: 16, // placeholder: at least 16 of 20 colours matched to the grid
  ranMinSeconds: 5, // placeholder: minimum duration for a valid Rapid Naming attempt
  passageMinTranscriptCoverage: 0.25, // placeholder: at least 25% of passage words in transcript
  maxNotSureRatio: 0.2,
} as const;

export const BASE_PLAYBACK_RATE_MULTIPLIER = 1.1;

export function formatDateDDMMYYYY(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

export function cleanWord(token: string): string {
  return token
    .toLowerCase()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "")
    .trim();
}

export function getPassageTokens(): Array<{ displayWord: string; target: string }> {
  return PASSAGE_TEXT.split(/\s+/)
    .filter(Boolean)
    .map((displayWord) => ({
      displayWord,
      target: cleanWord(displayWord),
    }));
}
