import {
  BookOpen,
  Check,
  CornerUpLeft,
  HelpCircle,
  Minus,
  RotateCcw,
  X,
} from "lucide-react";
import type { SessionResults } from "../types";
import {
  cleanWord,
  RAN_COLOUR_HEX,
  RAN_GRID,
  type RanColour,
} from "../lib/constants";
import { computeOverallSummary } from "../lib/phonemeScoring";
import { BandStatusLabel } from "./StatusBadge";

interface ResultReportProps {
  results: SessionResults;
  onOpenReader: () => void;
  onNewCheck: () => void;
}

type RanDisplayStatus = "correct" | "error" | "skipped" | "self_corrected";

interface RanChipItem {
  index: number;
  expected: RanColour;
  heard: string | null;
  status: RanDisplayStatus;
}

const RAN_FILLER_WORDS = new Set([
  "uh",
  "um",
  "er",
  "ah",
  "hmm",
  "and",
  "then",
  "the",
  "a",
]);

/**
 * Display-only alignment of a Rapid Naming verbatim transcript onto the 4x5 grid
 * in grid order. Does not alter task scoring or reliability checks.
 */
function buildRanBreakdown(
  rawTranscript: string,
  grid: readonly RanColour[] = RAN_GRID
): RanChipItem[] {
  const heardTokens = rawTranscript
    .split(/\s+/)
    .map(cleanWord)
    .filter((tok) => tok.length > 0 && !RAN_FILLER_WORDS.has(tok));

  const m = grid.length;
  const n = heardTokens.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );
  const bt: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );
  // 0 = diag (match/sub), 1 = up (skip target), 2 = left (extra heard token)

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
      const subCost = grid[i - 1] === heardTokens[j - 1] ? 0 : 1;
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

  const ops: Array<
    | { kind: "match" | "sub"; targetIdx: number; heard: string }
    | { kind: "del"; targetIdx: number }
    | { kind: "ins"; heard: string }
  > = [];

  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && bt[i][j] === 0) {
      const isMatch = grid[i - 1] === heardTokens[j - 1];
      ops.push({
        kind: isMatch ? "match" : "sub",
        targetIdx: i - 1,
        heard: heardTokens[j - 1],
      });
      i--;
      j--;
    } else if (i > 0 && (j === 0 || bt[i][j] === 1)) {
      ops.push({ kind: "del", targetIdx: i - 1 });
      i--;
    } else {
      ops.push({ kind: "ins", heard: heardTokens[j - 1] });
      j--;
    }
  }
  ops.reverse();

  const items: RanChipItem[] = new Array(m);
  let pendingInsertions: string[] = [];

  for (const op of ops) {
    if (op.kind === "ins") {
      pendingInsertions.push(op.heard);
    } else if (op.kind === "match") {
      const expected = grid[op.targetIdx];
      if (pendingInsertions.length > 0) {
        items[op.targetIdx] = {
          index: op.targetIdx,
          expected,
          heard: `${pendingInsertions.join(", ")} → ${op.heard}`,
          status: "self_corrected",
        };
        pendingInsertions = [];
      } else {
        items[op.targetIdx] = {
          index: op.targetIdx,
          expected,
          heard: op.heard,
          status: "correct",
        };
      }
    } else if (op.kind === "sub") {
      const expected = grid[op.targetIdx];
      const heardText =
        pendingInsertions.length > 0
          ? `${pendingInsertions.join(", ")}, ${op.heard}`
          : op.heard;
      pendingInsertions = [];
      items[op.targetIdx] = {
        index: op.targetIdx,
        expected,
        heard: heardText,
        status: "error",
      };
    } else {
      const expected = grid[op.targetIdx];
      items[op.targetIdx] = {
        index: op.targetIdx,
        expected,
        heard: null,
        status: "skipped",
      };
    }
  }

  return items;
}

function formatPct(score: number | null): string {
  if (score === null) return "—";
  return `${Math.round(score * 100)}%`;
}

export function ResultReport({
  results,
  onOpenReader,
  onNewCheck,
}: ResultReportProps) {
  const summary = computeOverallSummary(results);

  const ranReliable = Boolean(
    results.ran && results.ran.reliable && results.ran.band !== "unreliable"
  );
  const ranItems =
    results.ran && ranReliable && !results.ran.manualConfirmed
      ? buildRanBreakdown(results.ran.transcriptRaw || "", RAN_GRID)
      : [];

  const outcomeStyles =
    summary.outcome === "no concern observed"
      ? "border-pass-border bg-pass-bg text-pass-ink"
      : summary.outcome === "consider a specialist assessment"
        ? "border-err-border bg-err-bg text-err-ink"
        : "border-warn-border bg-warn-bg text-warn-ink";

  const outcomeHeading =
    summary.outcome === "no overall result"
      ? "No overall result"
      : summary.outcome.charAt(0).toUpperCase() + summary.outcome.slice(1);

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
      {/* Header & Outcome */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-ink-muted">
            Reading Check Report · {results.childNickname} ·{" "}
            <span className="font-mono tabular-nums">{results.dateFormatted}</span>
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-ink">
            Session Summary
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Not a diagnosis. Screening rules below are{" "}
            <strong className="font-semibold text-ink">
              placeholder, not clinically validated
            </strong>
            . Results stay in this session only and are not saved. This check
            does not test sounding out unfamiliar words.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onOpenReader}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-sage px-4 py-2 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover"
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            Adaptive Reader
          </button>
          <button
            type="button"
            onClick={onNewCheck}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border-warm bg-ivory px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-oat"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            New Check
          </button>
        </div>
      </div>

      {/* Overall Result Banner */}
      <section className={`rounded-2xl border p-6 ${outcomeStyles}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-2xl font-semibold">{outcomeHeading}</h2>
          <span className="text-xs font-medium">
            Placeholder, not clinically validated
          </span>
        </div>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink">
          {summary.reason}
        </p>
      </section>

      {/* Task Scores Table */}
      <section className="rounded-2xl border border-border-warm bg-ivory p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-ink">Task scores</h2>
          <span className="text-xs text-ink-muted">
            Cut-offs: placeholder, not clinically validated
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border-warm text-xs font-medium text-ink-muted">
                <th className="py-2.5 pr-4">Task</th>
                <th className="py-2.5 pr-4">Score / Time</th>
                <th className="py-2.5 pr-4">Result band</th>
                <th className="py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-warm/60">
              {/* Passage */}
              <tr>
                <td className="py-3 pr-4 font-semibold text-ink">
                  Timed passage
                </td>
                <td className="py-3 pr-4 font-mono font-medium tabular-nums text-ink">
                  {results.passage
                    ? results.passage.reliable
                      ? formatPct(results.passage.score)
                      : "Not enough reliable data"
                    : "—"}
                </td>
                <td className="py-3 pr-4">
                  {results.passage ? (
                    <BandStatusLabel band={results.passage.band} />
                  ) : (
                    "—"
                  )}
                </td>
                <td className="py-3 text-xs text-ink-muted tabular-nums">
                  {results.passage
                    ? results.passage.reliable
                      ? `${results.passage.correctCount} correct · ${results.passage.errorCount} error · ${results.passage.notSureCount} not sure`
                      : results.passage.unreliableReason ||
                        "Not enough reliable data"
                    : "—"}
                  <span className="ml-2">
                    (Pass ≥85% · Borderline 70–&lt;85% · Below &lt;70%)
                  </span>
                </td>
              </tr>

              {/* Rapid naming */}
              <tr>
                <td className="py-3 pr-4 font-semibold text-ink">
                  Rapid naming
                </td>
                <td className="py-3 pr-4 font-mono font-medium tabular-nums text-ink">
                  {results.ran
                    ? results.ran.reliable && results.ran.band !== "unreliable"
                      ? `${results.ran.elapsedSeconds.toFixed(1)} s`
                      : "Not enough reliable data"
                    : "—"}
                </td>
                <td className="py-3 pr-4">
                  {results.ran ? (
                    <BandStatusLabel band={results.ran.band} />
                  ) : (
                    "—"
                  )}
                </td>
                <td className="py-3 text-xs text-ink-muted tabular-nums">
                  {results.ran
                    ? !results.ran.reliable || results.ran.band === "unreliable"
                      ? results.ran.unreliableReason ||
                        "Not enough reliable data"
                      : results.ran.manualConfirmed
                        ? "Manual confirmation (all 20 colours named)"
                        : `${results.ran.matchedColoursCount ?? 0}/${results.ran.totalColours ?? 20} colours matched`
                    : "—"}
                  <span className="ml-2">
                    (Pass ≤35 s · Borderline &gt;35–50 s · Below &gt;50 s)
                  </span>
                </td>
              </tr>

              {/* Spelling */}
              <tr>
                <td className="py-3 pr-4 font-semibold text-ink">Spelling</td>
                <td className="py-3 pr-4 font-mono font-medium tabular-nums text-ink">
                  {results.spelling ? formatPct(results.spelling.score) : "—"}
                </td>
                <td className="py-3 pr-4">
                  {results.spelling ? (
                    <BandStatusLabel band={results.spelling.band} />
                  ) : (
                    "—"
                  )}
                </td>
                <td className="py-3 text-xs text-ink-muted tabular-nums">
                  {results.spelling
                    ? `${results.spelling.correctCount} of ${results.spelling.totalCount} exact matches`
                    : "—"}
                  <span className="ml-2">
                    (Pass ≥75% · Borderline 55–&lt;75% · Below &lt;55%)
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* For information only row */}
        <div className="mt-5 flex flex-wrap gap-8 border-t border-border-warm pt-4">
          <div>
            <div className="text-xs text-ink-muted">
              Correct words per minute (for information only)
            </div>
            <div className="mt-0.5 font-mono text-2xl font-semibold text-ink tabular-nums">
              {results.passage?.cwpm !== null && results.passage?.cwpm !== undefined
                ? `${results.passage.cwpm} CWPM`
                : "—"}
            </div>
          </div>
          <div>
            <div className="text-xs text-ink-muted">
              Rapid naming errors (for information only)
            </div>
            <div className="mt-0.5 font-mono text-2xl font-semibold text-ink tabular-nums">
              {results.ran ? results.ran.errorsCount : "—"}
            </div>
          </div>
        </div>
      </section>

      {/* Passage word-by-word colour-coded & labelled view */}
      {results.passage && (
        <section className="rounded-2xl border border-border-warm bg-ivory p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-ink">
                Passage word breakdown
              </h2>
              {results.passage.listener1Provider && results.passage.listener1Model && (
                <p className="mt-0.5 text-xs text-ink-muted">
                  Transcribed with:{" "}
                  {results.passage.listener1Provider === "gemini"
                    ? "Gemini"
                    : results.passage.listener1Provider === "groq"
                      ? "Groq"
                      : "Sarvam"}{" "}
                  (
                  {results.passage.listener1Model}
                  {results.passage.listener1FallbackReason ? ", fallback" : ""}
                  {results.passage.listener1ChunksUsed &&
                  results.passage.listener1ChunksUsed > 1
                    ? `, ${results.passage.listener1ChunksUsed} chunks`
                    : ""}
                  )
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1 text-pass-ink">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Correct
              </span>
              <span className="inline-flex items-center gap-1 text-err-ink">
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Error
              </span>
              <span className="inline-flex items-center gap-1 text-warn-ink">
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Not sure
              </span>
            </div>
          </div>

          {results.passage.reliable ? (
            <div className="mt-5 flex flex-wrap gap-2.5">
              {results.passage.words.map((word) => {
                const cls =
                  word.status === "correct"
                    ? "border-pass-border bg-pass-bg text-pass-ink"
                    : word.status === "error"
                      ? "border-err-border bg-err-bg text-err-ink"
                      : "border-warn-border bg-warn-bg text-warn-ink";
                const label =
                  word.status === "correct"
                    ? "correct"
                    : word.status === "error"
                      ? "error"
                      : "not sure";
                return (
                  <div
                    key={word.index}
                    className={`rounded-lg border px-2.5 py-1.5 text-center ${cls}`}
                  >
                    <div className="text-base font-medium leading-snug text-ink">
                      {word.displayWord}
                    </div>
                    <div className="mt-0.5 text-[11px] font-semibold leading-none">
                      {label}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-warn-border bg-warn-bg p-4 text-sm text-ink">
              Not enough reliable data —{" "}
              {results.passage.unreliableReason ||
                "word-by-word scoring is hidden for empty or incomplete recordings."}
            </p>
          )}
        </section>
      )}

      {/* Rapid naming item breakdown */}
      {results.ran && (
        <section className="rounded-2xl border border-border-warm bg-ivory p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-ink">
                Rapid naming breakdown
              </h2>
              {results.ran.listener1Provider && results.ran.listener1Model && (
                <p className="mt-0.5 text-xs text-ink-muted">
                  Transcribed with:{" "}
                  {results.ran.listener1Provider === "gemini"
                    ? "Gemini"
                    : results.ran.listener1Provider === "groq"
                      ? "Groq"
                      : "Sarvam"}{" "}
                  (
                  {results.ran.listener1Model}
                  {results.ran.listener1FallbackReason ? ", fallback" : ""}
                  {results.ran.listener1ChunksUsed &&
                  results.ran.listener1ChunksUsed > 1
                    ? `, ${results.ran.listener1ChunksUsed} chunks`
                    : ""}
                  )
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1 text-pass-ink">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Correct
              </span>
              <span className="inline-flex items-center gap-1 text-err-ink">
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Error
              </span>
              <span className="inline-flex items-center gap-1 text-ink-muted">
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                Skipped
              </span>
              <span className="inline-flex items-center gap-1 text-warn-ink">
                <CornerUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Self-corrected
              </span>
            </div>
          </div>

          {!ranReliable ? (
            <p className="mt-4 rounded-xl border border-warn-border bg-warn-bg p-4 text-sm text-ink">
              Not enough reliable data —{" "}
              {results.ran.unreliableReason ||
                "item-by-item breakdown is hidden for empty or incomplete recordings."}
            </p>
          ) : results.ran.manualConfirmed ? (
            <p className="mt-4 rounded-xl border border-border-warm bg-paper p-4 text-sm text-ink-muted">
              No item breakdown is available because the count was marked
              manually.
            </p>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-5">
              {ranItems.map((item) => {
                const cls =
                  item.status === "correct"
                    ? "border-pass-border bg-pass-bg text-pass-ink"
                    : item.status === "error"
                      ? "border-err-border bg-err-bg text-err-ink"
                      : item.status === "self_corrected"
                        ? "border-warn-border bg-warn-bg text-warn-ink"
                        : "border-border-warm bg-paper text-ink-muted";

                const label =
                  item.status === "correct"
                    ? "correct"
                    : item.status === "error"
                      ? "error"
                      : item.status === "self_corrected"
                        ? "self-corrected"
                        : "skipped";

                const StatusIcon =
                  item.status === "correct"
                    ? Check
                    : item.status === "error"
                      ? X
                      : item.status === "self_corrected"
                        ? CornerUpLeft
                        : Minus;

                return (
                  <div
                    key={item.index}
                    className={`rounded-lg border px-2.5 py-2 text-center ${cls}`}
                  >
                    <div className="flex items-center justify-center gap-1.5">
                      <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                        {item.index + 1}.
                      </span>
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-sm border border-gray-400"
                        style={{
                          backgroundColor: RAN_COLOUR_HEX[item.expected],
                        }}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-medium leading-snug text-ink">
                        {item.expected}
                      </span>
                    </div>
                    <div className="mt-1 break-words text-[11px] leading-tight text-ink-muted">
                      heard: {item.heard ? item.heard : "—"}
                    </div>
                    <div className="mt-1 inline-flex items-center justify-center gap-1 text-[11px] font-semibold leading-none">
                      <StatusIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {label}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Spelling item breakdown */}
      {results.spelling && (
        <section className="rounded-2xl border border-border-warm bg-ivory p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-ink">
              Spelling breakdown
            </h2>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1 text-pass-ink">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Correct
              </span>
              <span className="inline-flex items-center gap-1 text-err-ink">
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Error
              </span>
            </div>
          </div>

          {results.spelling.band === "unreliable" ? (
            <p className="mt-4 rounded-xl border border-warn-border bg-warn-bg p-4 text-sm text-ink">
              Not enough reliable data — item-by-item breakdown is hidden.
            </p>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-6">
              {results.spelling.items.map((item) => {
                const cls = item.isCorrect
                  ? "border-pass-border bg-pass-bg text-pass-ink"
                  : "border-err-border bg-err-bg text-err-ink";
                const StatusIcon = item.isCorrect ? Check : X;
                return (
                  <div
                    key={item.target}
                    className={`rounded-lg border px-2.5 py-2 text-center ${cls}`}
                  >
                    <div className="text-base font-medium leading-snug text-ink">
                      {item.target}
                    </div>
                    <div className="mt-1 break-words text-[11px] leading-tight text-ink-muted">
                      typed: {item.typed.trim() ? `“${item.typed}”` : "—"}
                    </div>
                    <div className="mt-1 inline-flex items-center justify-center gap-1 text-[11px] font-semibold leading-none">
                      <StatusIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {item.isCorrect ? "correct" : "error"}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
