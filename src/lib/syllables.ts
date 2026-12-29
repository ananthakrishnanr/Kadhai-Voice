/**
 * Deterministic English syllable splitter tailored for young readers (ages 8–10).
 * Uses known friendly overrides for passage/screening words plus a rule-based
 * vowel-cluster fallback for custom text entered in the Adaptive Reader.
 */
const SYLLABLE_OVERRIDES: Record<string, string[]> = {
  meera: ["Mee", "ra"],
  walked: ["walked"],
  small: ["small"],
  mango: ["man", "go"],
  grove: ["grove"],
  behind: ["be", "hind"],
  school: ["school"],
  carried: ["car", "ried"],
  basket: ["bas", "ket"],
  collect: ["col", "lect"],
  fallen: ["fall", "en"],
  leaves: ["leaves"],
  science: ["sci", "ence"],
  chart: ["chart"],
  tiny: ["ti", "ny"],
  green: ["green"],
  parrot: ["par", "rot"],
  branch: ["branch"],
  watched: ["watched"],
  quietly: ["qui", "et", "ly"],
  smiled: ["smiled"],
  before: ["be", "fore"],
  three: ["three"],
  friend: ["friend"],
  water: ["wa", "ter"],
  bright: ["bright"],
  quiet: ["qui", "et"],
  reading: ["read", "ing"],
  together: ["to", "geth", "er"],
  morning: ["morn", "ing"],
  garden: ["gar", "den"],
  teacher: ["teach", "er"],
  children: ["chil", "dren"],
  picture: ["pic", "ture"],
  window: ["win", "dow"],
  yellow: ["yel", "low"],
  little: ["lit", "tle"],
  happy: ["hap", "py"],
  story: ["sto", "ry"],
};

function ruleSplitWord(word: string): string[] {
  if (word.length <= 3) return [word];

  const regex = /[^aeiouy]*[aeiouy]+(?:[^aeiouy](?![aeiouy]))*/gi;
  const raw = word.match(regex);
  if (!raw || raw.length <= 1) return [word];

  // Merge trailing consonant-only cluster or silent final single-vowel 'e' back onto previous chunk.
  const chunks: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const part = raw[i];
    if (
      chunks.length > 0 &&
      i === raw.length - 1 &&
      (part.toLowerCase() === "e" || !/[aeiouy]/i.test(part))
    ) {
      chunks[chunks.length - 1] += part;
    } else if (chunks.length > 0 && part.length === 1 && !/[aeiouy]/i.test(part)) {
      chunks[chunks.length - 1] += part;
    } else {
      chunks.push(part);
    }
  }

  return chunks.length > 0 ? chunks : [word];
}

export function splitWordIntoSyllables(word: string): string {
  const match = word.match(/^([^A-Za-z]*)([A-Za-z]+)([^A-Za-z]*)$/);
  if (!match) return word;
  const [, prefix, core, suffix] = match;
  const lower = core.toLowerCase();

  const override = SYLLABLE_OVERRIDES[lower];
  if (override) {
    // Preserve leading capitalization of original word
    const cased = override.map((seg, i) => {
      if (i === 0 && core[0] === core[0].toUpperCase()) {
        return seg[0].toUpperCase() + seg.slice(1);
      }
      return seg.toLowerCase();
    });
    return `${prefix}${cased.join("·")}${suffix}`;
  }

  return `${prefix}${ruleSplitWord(core).join("·")}${suffix}`;
}
