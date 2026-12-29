import type { PronunciationDict } from "../types";
import { SPEAKO_PHONEME_SYMBOLS } from "./constants";

/**
 * Default editable JSON pronunciation list using ONLY the exact 38 IPA symbols
 * emitted by robg/speako-phoneme-recognizer (verified from vocab.json):
 *   aɪ aʊ eɪ oʊ ɔɪ b d f g h i j k l m n p s t u v w z
 *   æ ð ŋ ɑ ə ɛ ɝ ɪ ɹ ɾ ʃ ʊ ʤ ʧ θ
 *
 * Includes multiple accepted variants per word covering General English and
 * common Indian English realizations (e.g. dentalized /θ,ð/→/t,d/, monophthongized
 * /eɪ/→/ɛ/ and /oʊ/→/ɑ/, /v/↔/w/, vowel shifts, optional final-stop devoicing).
 */
export const DEFAULT_PRONUNCIATION_DICT: PronunciationDict = {
  // ---- Passage words (all 41 unique words) ----
  meera: [
    ["m", "i", "ɹ", "ə"],
    ["m", "i", "ɹ", "ɑ"],
    ["m", "ɪ", "ɹ", "ə"],
    ["m", "ɪ", "ɹ", "ɑ"],
    ["m", "i", "ɾ", "ɑ"],
    ["m", "i", "ɾ", "ə"],
  ],
  walked: [
    ["w", "ɑ", "k", "t"],
    ["w", "ɑ", "k", "d"],
    ["v", "ɑ", "k", "t"],
    ["v", "ɑ", "k", "d"],
    ["w", "ɑ", "k", "ɪ", "d"],
  ],
  to: [
    ["t", "u"],
    ["t", "ə"],
    ["t", "ʊ"],
  ],
  the: [
    ["ð", "ə"],
    ["ð", "i"],
    ["d", "ə"],
    ["d", "i"],
    ["ð", "ɪ"],
  ],
  small: [
    ["s", "m", "ɑ", "l"],
    ["s", "m", "oʊ", "l"],
  ],
  mango: [
    ["m", "æ", "ŋ", "g", "oʊ"],
    ["m", "æ", "n", "g", "oʊ"],
    ["m", "ɑ", "ŋ", "g", "oʊ"],
    ["m", "ɛ", "ŋ", "g", "oʊ"],
  ],
  grove: [
    ["g", "ɹ", "oʊ", "v"],
    ["g", "ɹ", "oʊ", "w"],
    ["g", "ɹ", "ɑ", "v"],
  ],
  behind: [
    ["b", "ɪ", "h", "aɪ", "n", "d"],
    ["b", "ə", "h", "aɪ", "n", "d"],
    ["b", "i", "h", "aɪ", "n", "d"],
  ],
  her: [
    ["h", "ɝ"],
    ["h", "ə", "ɹ"],
    ["h", "ə"],
    ["h", "ɛ", "ɹ"],
  ],
  school: [
    ["s", "k", "u", "l"],
    ["ɪ", "s", "k", "u", "l"],
    ["s", "k", "ʊ", "l"],
  ],
  she: [
    ["ʃ", "i"],
    ["ʃ", "ɪ"],
  ],
  carried: [
    ["k", "æ", "ɹ", "i", "d"],
    ["k", "ɛ", "ɹ", "i", "d"],
    ["k", "æ", "ɹ", "ɪ", "d"],
    ["k", "ɛ", "ɹ", "ɪ", "d"],
    ["k", "æ", "ɾ", "i", "d"],
  ],
  a: [
    ["ə"],
    ["eɪ"],
    ["æ"],
    ["ɑ"],
  ],
  blue: [
    ["b", "l", "u"],
    ["b", "l", "ʊ"],
  ],
  basket: [
    ["b", "æ", "s", "k", "ə", "t"],
    ["b", "æ", "s", "k", "ɪ", "t"],
    ["b", "ɑ", "s", "k", "ɛ", "t"],
    ["b", "ɑ", "s", "k", "ɪ", "t"],
    ["b", "ɑ", "s", "k", "ə", "t"],
  ],
  collect: [
    ["k", "ə", "l", "ɛ", "k", "t"],
    ["k", "ɑ", "l", "ɛ", "k", "t"],
    ["k", "ə", "l", "eɪ", "k", "t"],
  ],
  fallen: [
    ["f", "ɑ", "l", "ə", "n"],
    ["f", "ɑ", "l", "ɪ", "n"],
    ["f", "ɑ", "l", "ɛ", "n"],
  ],
  leaves: [
    ["l", "i", "v", "z"],
    ["l", "i", "v", "s"],
    ["l", "i", "w", "z"],
    ["l", "ɪ", "v", "z"],
  ],
  for: [
    ["f", "ɑ", "ɹ"],
    ["f", "ɝ"],
    ["f", "ə", "ɹ"],
    ["f", "ɑ"],
  ],
  science: [
    ["s", "aɪ", "ə", "n", "s"],
    ["s", "aɪ", "n", "s"],
    ["s", "aɪ", "ɛ", "n", "s"],
    ["s", "aɪ", "ɪ", "n", "s"],
  ],
  chart: [
    ["ʧ", "ɑ", "ɹ", "t"],
    ["ʧ", "ɑ", "t"],
  ],
  tiny: [
    ["t", "aɪ", "n", "i"],
    ["t", "aɪ", "n", "ɪ"],
  ],
  green: [
    ["g", "ɹ", "i", "n"],
    ["g", "ɹ", "ɪ", "n"],
  ],
  parrot: [
    ["p", "æ", "ɹ", "ə", "t"],
    ["p", "ɛ", "ɹ", "ə", "t"],
    ["p", "æ", "ɹ", "ɑ", "t"],
    ["p", "æ", "ɾ", "ə", "t"],
    ["p", "æ", "ɹ", "ɪ", "t"],
  ],
  sat: [
    ["s", "æ", "t"],
    ["s", "ɛ", "t"],
    ["s", "ɑ", "t"],
  ],
  on: [
    ["ɑ", "n"],
    ["oʊ", "n"],
    ["ə", "n"],
  ],
  low: [
    ["l", "oʊ"],
    ["l", "ɑ"],
  ],
  branch: [
    ["b", "ɹ", "æ", "n", "ʧ"],
    ["b", "ɹ", "ɑ", "n", "ʧ"],
  ],
  and: [
    ["æ", "n", "d"],
    ["ə", "n", "d"],
    ["ɛ", "n", "d"],
    ["ɑ", "n", "d"],
    ["æ", "n"],
    ["ə", "n"],
  ],
  watched: [
    ["w", "ɑ", "ʧ", "t"],
    ["w", "ɑ", "ʧ", "d"],
    ["v", "ɑ", "ʧ", "t"],
    ["v", "ɑ", "ʧ", "d"],
  ],
  quietly: [
    ["k", "w", "aɪ", "ə", "t", "l", "i"],
    ["k", "w", "aɪ", "ɪ", "t", "l", "i"],
    ["k", "w", "aɪ", "t", "l", "i"],
    ["k", "v", "aɪ", "ə", "t", "l", "i"],
    ["k", "w", "aɪ", "ɛ", "t", "l", "i"],
  ],
  smiled: [
    ["s", "m", "aɪ", "l", "d"],
    ["s", "m", "aɪ", "ə", "l", "d"],
    ["s", "m", "aɪ", "l", "t"],
  ],
  at: [
    ["æ", "t"],
    ["ə", "t"],
    ["ɛ", "t"],
    ["ɑ", "t"],
  ],
  bird: [
    ["b", "ɝ", "d"],
    ["b", "ə", "ɹ", "d"],
    ["b", "ɑ", "ɹ", "d"],
    ["b", "ə", "d"],
  ],
  picked: [
    ["p", "ɪ", "k", "t"],
    ["p", "ɪ", "k", "d"],
    ["p", "i", "k", "t"],
    ["p", "ɪ", "k", "ɪ", "d"],
  ],
  up: [
    ["ə", "p"],
    ["ɑ", "p"],
    ["ʊ", "p"],
  ],
  three: [
    ["θ", "ɹ", "i"],
    ["t", "ɹ", "i"],
    ["t", "h", "ɹ", "i"],
    ["θ", "ɾ", "i"],
  ],
  dry: [
    ["d", "ɹ", "aɪ"],
    ["d", "ɾ", "aɪ"],
  ],
  before: [
    ["b", "ɪ", "f", "ɑ", "ɹ"],
    ["b", "i", "f", "ɑ", "ɹ"],
    ["b", "ɪ", "f", "oʊ", "ɹ"],
    ["b", "ə", "f", "ɑ", "ɹ"],
    ["b", "ɪ", "f", "ɑ"],
  ],
  bell: [
    ["b", "ɛ", "l"],
    ["b", "eɪ", "l"],
  ],
  rang: [
    ["ɹ", "æ", "ŋ"],
    ["ɹ", "æ", "n", "g"],
    ["ɹ", "ɑ", "ŋ"],
    ["ɹ", "ɛ", "ŋ"],
  ],
};

export function serializePronunciationDict(dict: PronunciationDict): string {
  return JSON.stringify(dict, null, 2);
}

const VALID_SYMBOL_SET = new Set<string>(SPEAKO_PHONEME_SYMBOLS);

export interface DictValidationResult {
  valid: boolean;
  dict?: PronunciationDict;
  error?: string;
  warnings: string[];
}

export function validatePronunciationDictJson(
  jsonText: string,
  extraSymbols?: string[]
): DictValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return {
      valid: false,
      error: `Invalid JSON: ${err instanceof Error ? err.message : "parse error"}`,
      warnings: [],
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      valid: false,
      error: 'Dictionary must be a JSON object mapping words to arrays of phoneme arrays (e.g. {"mango": [["m","æ","ŋ","g","oʊ"]]}).',
      warnings: [],
    };
  }

  const allowedSymbols = new Set<string>(VALID_SYMBOL_SET);
  if (Array.isArray(extraSymbols)) {
    for (const sym of extraSymbols) {
      if (sym && sym !== " " && sym !== "|" && !sym.startsWith("[")) {
        allowedSymbols.add(sym);
      }
    }
  }

  const result: PronunciationDict = {};
  const warnings: string[] = [];
  const unknownFound = new Set<string>();

  for (const [rawKey, rawValue] of Object.entries(parsed as Record<string, unknown>)) {
    const key = rawKey.trim().toLowerCase();
    if (!key) {
      return { valid: false, error: "Dictionary contains an empty word key.", warnings: [] };
    }
    if (!Array.isArray(rawValue) || rawValue.length === 0) {
      return {
        valid: false,
        error: `Entry "${key}" must be a non-empty array of pronunciation variants.`,
        warnings: [],
      };
    }

    const variants: string[][] = [];
    for (let i = 0; i < rawValue.length; i++) {
      const variant = rawValue[i];
      if (!Array.isArray(variant) || variant.length === 0) {
        return {
          valid: false,
          error: `Variant ${i + 1} for "${key}" must be a non-empty array of phoneme symbol strings.`,
          warnings: [],
        };
      }
      const tokens: string[] = [];
      for (const tok of variant) {
        if (typeof tok !== "string" || tok.trim().length === 0) {
          return {
            valid: false,
            error: `Variant ${i + 1} for "${key}" contains an invalid non-string or empty phoneme.`,
            warnings: [],
          };
        }
        const cleaned = tok.trim();
        if (!allowedSymbols.has(cleaned)) {
          unknownFound.add(cleaned);
        }
        tokens.push(cleaned);
      }
      variants.push(tokens);
    }

    result[key] = variants;
  }

  if (unknownFound.size > 0) {
    warnings.push(
      `Some symbols are not in the model vocabulary: ${Array.from(unknownFound).join(", ")}`
    );
  }

  return { valid: true, dict: result, warnings };
}
