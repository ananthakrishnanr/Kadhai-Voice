import type {
  BandLevel,
  ItemStatus,
  OverallSummary,
  PassageTaskResult,
  PassageWordAlignment,
  PronunciationDict,
  RapidNamingTaskResult,
  SessionResults,
  SpellingItemResult,
  SpellingTaskResult,
} from "../types";
import {
  cleanWord,
  getPassageTokens,
  RAN_GRID,
  SPEAKO_PHONEME_SYMBOLS,
  THRESHOLDS,
  type RanColour,
} from "./constants";

/**
 * Greedy longest-match tokenizer using the exact phoneme inventory of
 * robg/speako-phoneme-recognizer (e.g. matches "aɪ", "aʊ", "eɪ", "oʊ", "ɔɪ"
 * before single-char symbols). Strips CTC special tokens and whitespace.
 */
export function tokenizePhonemes(
  rawText: string,
  vocabSymbols?: string[]
): string[] {
  if (!rawText || typeof rawText !== "string") return [];

  const symbolSet = new Set<string>(SPEAKO_PHONEME_SYMBOLS);
  if (Array.isArray(vocabSymbols)) {
    for (const s of vocabSymbols) {
      if (s && s !== " " && s !== "|" && !s.startsWith("[")) {
        symbolSet.add(s);
      }
    }
  }
  const sortedSymbols = Array.from(symbolSet).sort((a, b) => b.length - a.length);

  // Remove CTC special tokens and delimiters.
  const cleaned = rawText
    .replace(/\[PAD\]|\[UNK\]/g, " ")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return [];

  const tokens: string[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (ch === " " || ch === "\t" || ch === "\n") {
      i++;
      continue;
    }

    let matched = "";
    for (const sym of sortedSymbols) {
      if (cleaned.startsWith(sym, i)) {
        matched = sym;
        break;
      }
    }

    if (matched) {
      tokens.push(matched);
      i += matched.length;
    } else {
      // Preserve unrecognized non-space char rather than silently dropping evidence.
      tokens.push(ch);
      i += 1;
    }
  }

  return tokens;
}

/**
 * Exact integer Levenshtein edit distance (substitution = 1, insertion = 1, deletion = 1).
 */
export function levenshteinDistance(a: readonly string[], b: readonly string[]): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);

  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ai = a[i - 1];
    for (let j = 1; j <= n; j++) {
      const cost = ai === b[j - 1] ? 0 : 1;
      const del = prev[j] + 1;
      const ins = curr[j - 1] + 1;
      const sub = prev[j - 1] + cost;
      curr[j] = Math.min(del, ins, sub);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[n];
}

/**
 * Align Listener 1's verbatim word transcript to target passage words
 * via Needleman-Wunsch edit-distance sequence alignment.
 */
export function alignListener1Words(
  targetWords: string[],
  rawTranscript: string
): Array<{ matched: boolean; heardWord: string | null }> {
  const heardTokens = rawTranscript
    .split(/\s+/)
    .map(cleanWord)
    .filter(Boolean);

  const m = targetWords.length;
  const n = heardTokens.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  const bt: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  // 0 = diag, 1 = up (skip target / deletion), 2 = left (extra heard / insertion)

  for (let i = 1; i <= m; i++) {
    dp[i][0] = i;
    bt[i][0] = 1;
  }
  for (let j = 1; j <= n; j++) {
    dp[0][j] = j;
    bt[0][j] = 2;
  }

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const subCost = targetWords[i - 1] === heardTokens[j - 1] ? 0 : 1;
      const diag = dp[i - 1][j - 1] + subCost;
      const up = dp[i - 1][j] + 1;
      const left = dp[i][j - 1] + 1;

      if (diag <= up && diag <= left) {
        dp[i][j] = diag;
        bt[i][j] = 0;
      } else if (up <= left) {
        dp[i][j] = up;
        bt[i][j] = 1;
      } else {
        dp[i][j] = left;
        bt[i][j] = 2;
      }
    }
  }

  const aligned: Array<{ matched: boolean; heardWord: string | null }> = new Array(m);
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && bt[i][j] === 0) {
      const heard = heardTokens[j - 1];
      aligned[i - 1] = {
        matched: targetWords[i - 1] === heard,
        heardWord: heard,
      };
      i--;
      j--;
    } else if (i > 0 && (j === 0 || bt[i][j] === 1)) {
      aligned[i - 1] = { matched: false, heardWord: null };
      i--;
    } else {
      j--;
    }
  }

  return aligned;
}

/**
 * Align Listener 2's flat recognized phoneme sequence across the passage word
 * sequence via exact integer edit-distance DP over word boundaries, picking
 * each word's closest accepted pronunciation variant.
 */
export function alignListener2Passage(
  targetWords: string[],
  rawPhonemes: string,
  dict: PronunciationDict,
  vocabSymbols?: string[]
): Array<{
  tokens: string[];
  closestVariant: string[] | null;
  variantLength: number | null;
  editDistance: number | null;
  ratio: number | null;
  status: ItemStatus;
}> {
  const phones = tokenizePhonemes(rawPhonemes, vocabSymbols);
  const wordCount = targetWords.length;
  const phoneCount = phones.length;

  // If no phonemes at all were recognised, every word fails the sound check.
  if (phoneCount === 0) {
    return targetWords.map((w) => {
      const variants = dict[w];
      const v0 = variants && variants[0] ? variants[0] : null;
      return {
        tokens: [],
        closestVariant: v0,
        variantLength: v0 ? v0.length : null,
        editDistance: null,
        ratio: null,
        status: "error",
      };
    });
  }

  const INF = 1e9;
  const dp: number[][] = Array.from({ length: wordCount + 1 }, () =>
    new Array<number>(phoneCount + 1).fill(INF)
  );
  const prevJ: number[][] = Array.from({ length: wordCount + 1 }, () =>
    new Array<number>(phoneCount + 1).fill(0)
  );
  const chosenDist: number[][] = Array.from({ length: wordCount + 1 }, () =>
    new Array<number>(phoneCount + 1).fill(INF)
  );
  const chosenVarIdx: number[][] = Array.from({ length: wordCount + 1 }, () =>
    new Array<number>(phoneCount + 1).fill(0)
  );

  dp[0][0] = 0;

  for (let i = 1; i <= wordCount; i++) {
    const word = targetWords[i - 1];
    const variants = dict[word] && dict[word].length > 0 ? dict[word] : [[word]];
    const maxVarLen = variants.reduce((acc, v) => Math.max(acc, v.length), 1);
    const maxSliceLen = Math.min(phoneCount, maxVarLen + 4);

    for (let k = 0; k <= phoneCount; k++) {
      const jMin = Math.max(0, k - maxSliceLen);
      let bestTotal = INF;
      let bestPrev = k;
      let bestWordDist = INF;
      let bestVar = 0;

      for (let j = jMin; j <= k; j++) {
        if (dp[i - 1][j] >= INF) continue;
        const slice = phones.slice(j, k);

        let localDist = INF;
        let localVar = 0;
        for (let vIdx = 0; vIdx < variants.length; vIdx++) {
          const d = levenshteinDistance(variants[vIdx], slice);
          if (d < localDist) {
            localDist = d;
            localVar = vIdx;
          }
        }

        const total = dp[i - 1][j] + localDist;
        // Tie-break preferring lower distance for this word.
        if (
          total < bestTotal ||
          (total === bestTotal && localDist < bestWordDist)
        ) {
          bestTotal = total;
          bestPrev = j;
          bestWordDist = localDist;
          bestVar = localVar;
        }
      }

      dp[i][k] = bestTotal;
      prevJ[i][k] = bestPrev;
      chosenDist[i][k] = bestWordDist;
      chosenVarIdx[i][k] = bestVar;
    }
  }

  // Fallback if phoneCount exceeded sum(maxSliceLen): allow absorbing trailing excess into last word.
  let endK = phoneCount;
  if (dp[wordCount][phoneCount] >= INF) {
    let bestPartialK = phoneCount;
    let bestPartial = INF;
    for (let k = phoneCount; k >= 0; k--) {
      if (dp[wordCount][k] < bestPartial) {
        bestPartial = dp[wordCount][k];
        bestPartialK = k;
      }
    }
    endK = bestPartialK;
  }

  const results: Array<{
    tokens: string[];
    closestVariant: string[] | null;
    variantLength: number | null;
    editDistance: number | null;
    ratio: number | null;
    status: ItemStatus;
  }> = new Array(wordCount);

  let k = endK;
  for (let i = wordCount; i >= 1; i--) {
    const j = prevJ[i][k];
    const slice =
      i === wordCount && endK < phoneCount
        ? phones.slice(j, phoneCount)
        : phones.slice(j, k);
    const word = targetWords[i - 1];
    const variants = dict[word];
    const hasDict = Boolean(variants && variants.length > 0);
    const varIdx = chosenVarIdx[i][k];
    const closestVariant = hasDict ? variants[varIdx] ?? variants[0] : null;

    let editDist: number | null = null;
    let variantLength: number | null = closestVariant ? closestVariant.length : null;
    let ratio: number | null = null;
    let status: ItemStatus = "error";

    if (hasDict && closestVariant) {
      if (slice.length === 0) {
        editDist = null;
        ratio = null;
        status = "error";
      } else {
        // Compute exact best distance across all variants for this slice.
        // On distance ties, prefer the longer variant so n reflects the most forgiving accepted length.
        let minD = Infinity;
        let bestV = closestVariant;
        for (const v of variants) {
          const d = levenshteinDistance(v, slice);
          if (d < minD || (d === minD && v.length > bestV.length)) {
            minD = d;
            bestV = v;
          }
        }
        editDist = minD;
        variantLength = bestV.length;
        ratio = variantLength > 0 ? minD / variantLength : null;
        // Timed passage sound check: passes if d / n <= 0.5, fails otherwise.
        status = ratio !== null && ratio <= 0.5 ? "correct" : "error";
        results[i - 1] = {
          tokens: slice,
          closestVariant: bestV,
          variantLength,
          editDistance: editDist,
          ratio,
          status,
        };
        k = j;
        continue;
      }
    }

    results[i - 1] = {
      tokens: slice,
      closestVariant,
      variantLength,
      editDistance: editDist,
      ratio,
      status,
    };
    k = j;
  }

  return results;
}

/**
 * Dual-listener passage combination rule:
 * - Transcript matches AND sound check passes (d/n <= 0.5) → correct
 * - Transcript does not match AND sound check fails (d/n > 0.5 or no phonemes) → error
 * - The two disagree → not_sure
 */
export function combinePassageListeners(
  listener1Match: boolean,
  listener2Status: ItemStatus
): ItemStatus {
  if (listener1Match && listener2Status === "correct") return "correct";
  if (!listener1Match && listener2Status === "error") return "error";
  return "not_sure";
}

export function scorePassage(
  listener1Raw: string,
  listener1LanguageUsed: string,
  listener1FallbackUsed: boolean,
  listener2Raw: string,
  elapsedSeconds: number,
  dict: PronunciationDict,
  retriesUsed: number,
  vocabSymbols?: string[],
  options?: { isSilent?: boolean }
): PassageTaskResult {
  const passageTokens = getPassageTokens();
  const targetWords = passageTokens.map((t) => t.target);

  const l1 = alignListener1Words(targetWords, listener1Raw);
  const l2 = alignListener2Passage(targetWords, listener2Raw, dict, vocabSymbols);

  let correctCount = 0;
  let errorCount = 0;
  let notSureCount = 0;
  let transcriptMatchedCount = 0;

  const words: PassageWordAlignment[] = passageTokens.map((tok, index) => {
    const l1Item = l1[index];
    const l2Item = l2[index];
    if (l1Item.matched) transcriptMatchedCount++;
    const status = combinePassageListeners(l1Item.matched, l2Item.status);

    if (status === "correct") correctCount++;
    else if (status === "error") errorCount++;
    else notSureCount++;

    return {
      index,
      target: tok.target,
      displayWord: tok.displayWord,
      listener1Match: l1Item.matched,
      listener1HeardWord: l1Item.heardWord,
      listener2Tokens: l2Item.tokens,
      listener2ClosestVariant: l2Item.closestVariant,
      listener2VariantLength: l2Item.variantLength,
      listener2EditDistance: l2Item.editDistance,
      listener2Ratio: l2Item.ratio,
      listener2Status: l2Item.status,
      status,
    };
  });

  const totalCount = words.length;
  const notSureRatio = totalCount > 0 ? notSureCount / totalCount : 1;
  const transcriptCoverage =
    totalCount > 0 ? transcriptMatchedCount / totalCount : 0;
  const isSilent = Boolean(options?.isSilent);
  const isEmptyTranscript = listener1Raw.trim().length === 0;
  const denom = correctCount + errorCount;

  let reliable = false;
  let unreliableReason: string | null = null;

  if (totalCount === 0) {
    unreliableReason = "No passage words were available to score.";
  } else if (isSilent || isEmptyTranscript) {
    unreliableReason =
      "The recording was silent or the transcript was empty.";
  } else if (transcriptCoverage < THRESHOLDS.passageMinTranscriptCoverage) {
    unreliableReason = `Only ${transcriptMatchedCount} of ${totalCount} passage words (${Math.round(transcriptCoverage * 100)}%) appeared in the transcript (at least ${Math.round(THRESHOLDS.passageMinTranscriptCoverage * 100)}% required).`;
  } else if (notSureRatio > THRESHOLDS.maxNotSureRatio || denom === 0) {
    unreliableReason = `${notSureCount} of ${totalCount} words (${Math.round(notSureRatio * 100)}%) were marked Not sure (over 20%).`;
  } else {
    reliable = true;
  }

  const score = reliable && denom > 0 ? correctCount / denom : null;
  const cwpm =
    reliable && elapsedSeconds > 0
      ? Math.round((correctCount / elapsedSeconds) * 60)
      : null;

  let band: BandLevel = "unreliable";
  if (reliable && score !== null) {
    if (score >= THRESHOLDS.passage.pass) band = "pass";
    else if (score >= THRESHOLDS.passage.borderline) band = "borderline";
    else band = "below";
  }

  return {
    elapsedSeconds,
    listener1Raw,
    listener1LanguageUsed,
    listener1FallbackUsed,
    listener2Raw,
    words,
    correctCount,
    errorCount,
    notSureCount,
    totalCount,
    notSureRatio,
    score,
    cwpm,
    reliable,
    unreliableReason,
    transcriptMatchedCount,
    transcriptCoverage,
    retriesUsed,
    band,
  };
}

const ALLOWED_RAN_COLOURS = new Set<string>(["red", "blue", "black", "white"]);

/**
 * Matches a verbatim transcript against the 4x5 RAN colour grid using ONLY
 * red, blue, black, and white, counting in-order grid matches (0..20).
 * Colour words or sequences are never sent to the transcription model.
 */
export function matchRanTranscriptToGrid(
  rawTranscript: string,
  grid: readonly RanColour[] = RAN_GRID
): { heardColours: RanColour[]; matchedCount: number } {
  const heardColours: RanColour[] = rawTranscript
    .split(/\s+/)
    .map(cleanWord)
    .filter((token): token is RanColour => ALLOWED_RAN_COLOURS.has(token));

  const m = grid.length;
  const n = heardColours.length;
  if (m === 0 || n === 0) {
    return { heardColours, matchedCount: 0 };
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (grid[i - 1] === heardColours[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  return { heardColours, matchedCount: dp[m][n] };
}

export interface ScoreRapidNamingOptions {
  hasSpeech?: boolean;
  transcript?: string;
  manualConfirmed?: boolean;
}

export function scoreRapidNaming(
  elapsedSeconds: number,
  errorsCount: number,
  options: ScoreRapidNamingOptions = {}
): RapidNamingTaskResult {
  const totalColours = RAN_GRID.length;
  const minSeconds = THRESHOLDS.ranMinSeconds;
  const minMatched = THRESHOLDS.ranMinMatchedColours;

  const computeTimeBand = (seconds: number): BandLevel => {
    if (seconds <= THRESHOLDS.ranSeconds.pass) return "pass";
    if (seconds <= THRESHOLDS.ranSeconds.borderline) return "borderline";
    return "below";
  };

  if (options.manualConfirmed) {
    if (elapsedSeconds < minSeconds) {
      return {
        elapsedSeconds,
        errorsCount,
        reliable: false,
        unreliableReason: `Recorded time (${elapsedSeconds.toFixed(1)} s) was under ${minSeconds} s.`,
        matchedColoursCount: null,
        totalColours,
        manualConfirmed: true,
        band: "unreliable",
      };
    }

    return {
      elapsedSeconds,
      errorsCount,
      reliable: true,
      unreliableReason: null,
      matchedColoursCount: null,
      totalColours,
      manualConfirmed: true,
      band: computeTimeBand(elapsedSeconds),
    };
  }

  const rawTranscript = options.transcript ?? "";
  const hasSpeech =
    options.hasSpeech !== undefined
      ? options.hasSpeech
      : rawTranscript.trim().length > 0;
  const { matchedCount } = matchRanTranscriptToGrid(rawTranscript, RAN_GRID);

  if (!hasSpeech || rawTranscript.trim().length === 0) {
    return {
      elapsedSeconds,
      errorsCount,
      reliable: false,
      unreliableReason: "No speech was detected in the recording.",
      matchedColoursCount: 0,
      totalColours,
      manualConfirmed: false,
      transcriptRaw: rawTranscript,
      band: "unreliable",
    };
  }

  if (elapsedSeconds < minSeconds) {
    return {
      elapsedSeconds,
      errorsCount,
      reliable: false,
      unreliableReason: `Recorded time (${elapsedSeconds.toFixed(1)} s) was under ${minSeconds} s.`,
      matchedColoursCount: matchedCount,
      totalColours,
      manualConfirmed: false,
      transcriptRaw: rawTranscript,
      band: "unreliable",
    };
  }

  if (matchedCount < minMatched) {
    return {
      elapsedSeconds,
      errorsCount,
      reliable: false,
      unreliableReason: `Only ${matchedCount} of ${totalColours} colours matched the grid (at least ${minMatched} required).`,
      matchedColoursCount: matchedCount,
      totalColours,
      manualConfirmed: false,
      transcriptRaw: rawTranscript,
      band: "unreliable",
    };
  }

  return {
    elapsedSeconds,
    errorsCount,
    reliable: true,
    unreliableReason: null,
    matchedColoursCount: matchedCount,
    totalColours,
    manualConfirmed: false,
    transcriptRaw: rawTranscript,
    band: computeTimeBand(elapsedSeconds),
  };
}

export function scoreSpelling(
  targets: readonly string[],
  answers: string[]
): SpellingTaskResult {
  const items: SpellingItemResult[] = targets.map((target, idx) => {
    const typed = answers[idx] ?? "";
    const isCorrect =
      typed.trim().toLowerCase() === target.trim().toLowerCase();
    return { target, typed, isCorrect };
  });

  const correctCount = items.filter((i) => i.isCorrect).length;
  const totalCount = items.length;
  const score = totalCount > 0 ? correctCount / totalCount : 0;

  let band: BandLevel;
  if (score >= THRESHOLDS.spelling.pass) band = "pass";
  else if (score >= THRESHOLDS.spelling.borderline) band = "borderline";
  else band = "below";

  return {
    items,
    correctCount,
    totalCount,
    score,
    band,
  };
}

export function computeOverallSummary(results: SessionResults): OverallSummary {
  const tasks: Array<{ name: string; band: BandLevel; reliable: boolean }> = [];
  if (results.passage) {
    tasks.push({
      name: "Passage",
      band: results.passage.band,
      reliable: results.passage.reliable && results.passage.band !== "unreliable",
    });
  }
  if (results.ran) {
    tasks.push({
      name: "Rapid naming",
      band: results.ran.band,
      reliable: results.ran.reliable && results.ran.band !== "unreliable",
    });
  }
  if (results.spelling) {
    tasks.push({
      name: "Spelling",
      band: results.spelling.band,
      reliable: results.spelling.band !== "unreliable",
    });
  }

  const unreliableTasks = tasks
    .filter((t) => !t.reliable || t.band === "unreliable")
    .map((t) => t.name);
  const belowTasks = tasks
    .filter((t) => t.reliable && t.band === "below")
    .map((t) => t.name);
  const borderlineTasks = tasks
    .filter((t) => t.reliable && t.band === "borderline")
    .map((t) => t.name);

  if (tasks.length < 3 || unreliableTasks.length > 0) {
    const missingLabel =
      unreliableTasks.length > 0
        ? `Not enough reliable data for: ${unreliableTasks.join(", ")}.`
        : "Not all three tasks have been completed yet.";
    return {
      outcome: "no overall result",
      reason: `No overall result is given. ${missingLabel}`,
      belowTasks,
      borderlineTasks,
      unreliableTasks,
    };
  }

  if (belowTasks.length >= 2) {
    return {
      outcome: "consider a specialist assessment",
      reason: `${belowTasks.length} tasks were in the Below range (${belowTasks.join(", ")}). Placeholder rule: two or more Below results suggest considering a specialist assessment.`,
      belowTasks,
      borderlineTasks,
      unreliableTasks,
    };
  }

  const notPassed = [...belowTasks, ...borderlineTasks];
  if (notPassed.length > 0) {
    const parts: string[] = [];
    if (belowTasks.length > 0) parts.push(`Below: ${belowTasks.join(", ")}`);
    if (borderlineTasks.length > 0) parts.push(`Borderline: ${borderlineTasks.join(", ")}`);
    return {
      outcome: "monitor",
      reason: `Not all tasks passed (${parts.join("; ")}), with fewer than two in the Below range. Placeholder rule: continue to monitor progress.`,
      belowTasks,
      borderlineTasks,
      unreliableTasks,
    };
  }

  return {
    outcome: "no concern observed",
    reason:
      "All three screening tasks met the placeholder Pass cut-offs in this session.",
    belowTasks,
    borderlineTasks,
    unreliableTasks,
  };
}
