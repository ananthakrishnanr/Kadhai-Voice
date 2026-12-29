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
import {
  ComicQuestProgress,
  ScreeningComicBeat,
} from "./ScreeningComicArt";

interface ScreeningFlowProps {
  childNickname: string;
  dateFormatted: string;
  modelState: ModelLoadState;
  pronDict: PronunciationDict;
  comicView?: boolean;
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
  comicView = false,
  onFinish,
}: ScreeningFlowProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [stage, setStage] = useState<"intro" | "task" | "outro">(
    comicView ? "intro" : "task"
  );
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
    if (comicView) {
      setStage("outro");
    } else {
      setStepIndex(1);
    }
  };

  const handleRanDone = (res: RapidNamingTaskResult) => {
    setResults((prev) => ({ ...prev, ran: res }));
    if (comicView) {
      setStage("outro");
    } else {
      setStepIndex(2);
    }
  };

  const handleSpellingDone = (res: SpellingTaskResult) => {
    const finalResults: SessionResults = { ...results, spelling: res };
    setResults(finalResults);
    if (comicView) {
      setStage("outro");
    } else {
      onFinish(finalResults);
    }
  };

  const renderComicIntro = () => {
    if (currentStep.id === "passage") {
      return (
        <ScreeningComicBeat
          beat="passage_intro"
          chapterLabel="Chapter 1 of 3"
          title="The Courtyard Gate"
          speech={`Ready for a quiet story, ${childNickname}? Read aloud at your own pace—take your time and keep going right to the end.`}
          helperNote="A grown-up will press Start Reading & Record on the next screen."
          actionLabel="Open Reading Passage"
          onAction={() => setStage("task")}
        />
      );
    }
    if (currentStep.id === "ran") {
      return (
        <ScreeningComicBeat
          beat="ran_intro"
          chapterLabel="Chapter 2 of 3"
          title="The Stepping Stones"
          speech="Steady eyes and a steady voice. On the next screen, say each square from left to right, row by row."
          helperNote="A grown-up will start and stop the timer on the next screen."
          actionLabel="Open Colour Grid"
          onAction={() => setStage("task")}
        />
      );
    }
    return (
      <ScreeningComicBeat
        beat="spelling_intro"
        chapterLabel="Chapter 3 of 3"
        title="The Firefly Notebook"
        speech="Last chapter! Listen to each word and type your best try. You can replay any word as many times as you like."
        helperNote="Six spoken words, one at a time."
        actionLabel="Open Spelling Words"
        onAction={() => setStage("task")}
      />
    );
  };

  const renderComicOutro = () => {
    if (currentStep.id === "passage") {
      return (
        <ScreeningComicBeat
          beat="passage_done"
          chapterLabel="Chapter 1 complete"
          title="The first lantern is lit"
          speech={`Great sticking with it, ${childNickname}! You read all the way to the end.`}
          actionLabel="Next: Chapter 2"
          onAction={() => {
            setStepIndex(1);
            setStage("intro");
          }}
        />
      );
    }
    if (currentStep.id === "ran") {
      return (
        <ScreeningComicBeat
          beat="ran_done"
          chapterLabel="Chapter 2 complete"
          title="Across the stepping stones"
          speech={`Nice focus, ${childNickname}! You kept going row by row from start to finish.`}
          actionLabel="Next: Chapter 3"
          onAction={() => {
            setStepIndex(2);
            setStage("intro");
          }}
        />
      );
    }
    return (
      <ScreeningComicBeat
        beat="spelling_done"
        chapterLabel="All 3 chapters done"
        title="The Firefly Trail is complete"
        speech={`Thank you for giving every part your best try, ${childNickname}. Let's hand the screen to a grown-up to view the report.`}
        actionLabel="View Report"
        onAction={() => onFinish(results)}
      />
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      {comicView ? (
        <ComicQuestProgress
          childNickname={childNickname}
          dateFormatted={dateFormatted}
          stepIndex={stepIndex}
        />
      ) : (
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
      )}

      {comicView && stage === "intro" && renderComicIntro()}
      {comicView && stage === "outro" && renderComicOutro()}

      {(!comicView || stage === "task") && currentStep.id === "passage" && (
        <PassageTask
          modelState={modelState}
          pronDict={pronDict}
          comicView={comicView}
          onComplete={handlePassageDone}
        />
      )}
      {(!comicView || stage === "task") && currentStep.id === "ran" && (
        <RapidNamingTask comicView={comicView} onComplete={handleRanDone} />
      )}
      {(!comicView || stage === "task") && currentStep.id === "spelling" && (
        <SpellingTask comicView={comicView} onComplete={handleSpellingDone} />
      )}
    </div>
  );
}
