import { useState } from "react";
import type {
  ModelLoadState,
  PassageTaskResult,
  PronunciationDict,
  RapidNamingTaskResult,
  ScreeningTaskId,
  SessionResults,
  SpellingTaskResult,
} from "../types";
import { PassageTask } from "./tasks/PassageTask";
import { RapidNamingTask } from "./tasks/RapidNamingTask";
import { SpellingTask } from "./tasks/SpellingTask";

interface ScreeningFlowProps {
  childNickname: string;
  dateFormatted: string;
  modelState: ModelLoadState;
  pronDict: PronunciationDict;
  onFinish: (results: SessionResults) => void;
}

const STEP_ORDER: Array<{ id: ScreeningTaskId; label: string }> = [
  { id: "passage", label: "1. Passage" },
  { id: "ran", label: "2. Rapid naming" },
  { id: "spelling", label: "3. Spelling" },
];

export function ScreeningFlow({
  childNickname,
  dateFormatted,
  modelState,
  pronDict,
  onFinish,
}: ScreeningFlowProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [results, setResults] = useState<SessionResults>({
    childNickname,
    dateFormatted,
    passage: null,
    ran: null,
    spelling: null,
  });

  const currentStep = STEP_ORDER[stepIndex];

  const handlePassageDone = (res: PassageTaskResult) => {
    setResults((prev) => ({ ...prev, passage: res }));
    setStepIndex(1);
  };

  const handleRanDone = (res: RapidNamingTaskResult) => {
    setResults((prev) => ({ ...prev, ran: res }));
    setStepIndex(2);
  };

  const handleSpellingDone = (res: SpellingTaskResult) => {
    const finalResults: SessionResults = { ...results, spelling: res };
    setResults(finalResults);
    onFinish(finalResults);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      {/* Stepped progress bar */}
      <div className="mx-auto flex max-w-3xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-ink-muted">
          Reader:{" "}
          <span className="font-semibold text-ink">{childNickname}</span>
          <span className="mx-2" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-xs tabular-nums">{dateFormatted}</span>
        </div>

        <ol className="flex flex-wrap items-center gap-3 text-xs font-medium">
          {STEP_ORDER.map((step, idx) => {
            const isCurrent = idx === stepIndex;
            const isDone = idx < stepIndex;
            return (
              <li
                key={step.id}
                className={
                  isCurrent
                    ? "border-b-2 border-sage pb-0.5 font-semibold text-ink"
                    : isDone
                      ? "text-pass-ink"
                      : "text-ink-muted"
                }
              >
                {step.label}
              </li>
            );
          })}
        </ol>
      </div>

      {currentStep.id === "passage" && (
        <PassageTask
          modelState={modelState}
          pronDict={pronDict}
          onComplete={handlePassageDone}
        />
      )}
      {currentStep.id === "ran" && (
        <RapidNamingTask onComplete={handleRanDone} />
      )}
      {currentStep.id === "spelling" && (
        <SpellingTask onComplete={handleSpellingDone} />
      )}
    </div>
  );
}
