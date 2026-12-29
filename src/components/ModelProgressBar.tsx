import { AlertCircle, CheckCircle2, RotateCw } from "lucide-react";
import type { ModelLoadState } from "../types";

interface ModelProgressBarProps {
  state: ModelLoadState;
  onRetry: () => void;
}

export function ModelProgressBar({ state, onRetry }: ModelProgressBarProps) {
  if (state.status === "idle") return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-border-warm bg-ivory"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5 text-sm">
          {state.status === "ready" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-pass-ink" aria-hidden="true" />
          ) : state.status === "error" ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-err-ink" aria-hidden="true" />
          ) : null}

          <span className="truncate text-ink">
            {state.status === "ready"
              ? "Phoneme model ready (robg/speako-phoneme-recognizer, q8, wasm)"
              : state.status === "error"
                ? `Phoneme model error: ${state.error || "Could not load model."}`
                : state.stageLabel}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {state.status === "loading" && (
            <>
              <div
                aria-label="Phoneme model download progress"
                aria-valuenow={state.progress}
                aria-valuemin={0}
                aria-valuemax={100}
                role="progressbar"
                className="h-2 w-40 overflow-hidden rounded-full bg-oat sm:w-52"
              >
                <div
                  className="h-full bg-sage transition-all duration-150"
                  style={{ width: `${Math.max(2, state.progress)}%` }}
                />
              </div>
              <span className="w-10 text-right font-mono text-xs font-medium text-ink-muted tabular-nums">
                {state.progress}%
              </span>
            </>
          )}

          {state.status === "error" && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-err-border bg-err-bg px-3 py-1 text-xs font-semibold text-err-ink transition-colors hover:bg-err-bg/70"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry Load
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
