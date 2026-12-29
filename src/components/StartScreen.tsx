import { useState } from "react";
import { ArrowRight, BookOpen } from "lucide-react";

interface StartScreenProps {
  initialNickname: string;
  initialConsent: boolean;
  initialComicView: boolean;
  onBeginScreening: (
    nickname: string,
    consent: boolean,
    comicView: boolean
  ) => void;
  onOpenReader: () => void;
  onOpenTestPage: () => void;
}

const TASKS_PREVIEW = [
  { num: "01.", title: "Reading passage", detail: "4 short sentences about Meera and the mango grove." },
  { num: "02.", title: "Rapid naming", detail: "4×5 grid of plain colour squares, timed by a grown-up." },
  { num: "03.", title: "Spelling", detail: "6 spoken words typed by the child." },
];

export function StartScreen({
  initialNickname,
  initialConsent,
  initialComicView,
  onBeginScreening,
  onOpenReader,
  onOpenTestPage,
}: StartScreenProps) {
  const [nickname, setNickname] = useState(initialNickname);
  const [consent, setConsent] = useState(initialConsent);
  const [comicView, setComicView] = useState(initialComicView);
  const [imgFailed, setImgFailed] = useState(false);

  const canStart = nickname.trim().length > 0 && consent;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canStart) return;
    onBeginScreening(nickname.trim(), consent, comicView);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 py-10 sm:px-6 sm:py-12">
      {/* 2-Column Hero Split */}
      <div className="grid items-stretch gap-8 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-2xl border border-border-warm bg-ivory p-6 sm:p-9 lg:col-span-6">
          <div>
            <p className="text-xs font-medium text-ink-muted">
              English Early Reading Check · Ages 8–10 · India
            </p>
            <h1 className="mt-3 text-4xl font-semibold leading-tight tracking-tight text-ink sm:text-[2.65rem]">
              A calm, short check to support young readers
            </h1>
            <p className="mt-4 max-w-prose text-base leading-relaxed text-ink-muted">
              Reading Check is an early reading screening and learning aid for
              children aged 8–10. It is{" "}
              <strong className="font-semibold text-ink">not a diagnosis</strong>{" "}
              and cannot tell whether a child has or does not have any reading
              condition. Everything stays in this browser session only, and
              recorded audio is never saved.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div>
              <label
                htmlFor="child-nickname"
                className="block text-sm font-semibold text-ink"
              >
                Child nickname
              </label>
              <input
                id="child-nickname"
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="e.g. Aarav or Diya"
                maxLength={40}
                autoComplete="off"
                className="mt-1.5 w-full rounded-lg border border-border-warm bg-paper px-3.5 py-2.5 text-base text-ink placeholder:text-ink-muted/60"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border-warm bg-paper p-3.5 text-sm leading-relaxed text-ink">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 rounded accent-sage"
              />
              <span>
                I am a parent, teacher, or grown-up. I understand that during
                this check, recorded audio and text may be sent to Google, Groq
                or Sarvam for transcription or voice playback, and recorded
                audio is not saved.
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border-warm bg-paper p-3.5 text-sm leading-relaxed text-ink">
              <input
                type="checkbox"
                checked={comicView}
                onChange={(e) => setComicView(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 rounded accent-sage"
              />
              <span>
                <span className="font-semibold text-ink">Comic view</span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  Adds a quiet story theme with comic panels before and after
                  each task and effort-only encouragement. Same words, passage,
                  grid, recording, and scoring.
                </span>
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="submit"
                disabled={!canStart}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-lg bg-sage px-6 py-2.5 text-sm font-semibold text-ivory transition-colors hover:bg-sage-hover disabled:cursor-not-allowed disabled:opacity-45"
              >
                Start Reading Check
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onOpenReader}
                className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-ink-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                Open Adaptive Reader
              </button>
            </div>
          </form>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-border-warm bg-oat lg:col-span-6">
          {!imgFailed ? (
            <img
              src="/src/assets/images/hero_mango_grove_1798290697114.jpg"
              alt="Watercolour storybook illustration of a sunlit Indian mango grove with a blue woven basket holding three dry leaves and a small green parrot on a branch"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full min-h-[280px] w-full object-cover"
            />
          ) : (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center bg-sage-soft p-8 text-center">
              <BookOpen className="h-12 w-12 text-sage" aria-hidden="true" />
              <p className="mt-3 font-display text-xl text-ink">
                Meera and the Mango Grove
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                English early reading screening for ages 8–10
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 3-Column Task Overview Strip */}
      <section aria-labelledby="tasks-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="tasks-heading" className="text-xl font-semibold text-ink">
            Three short tasks
          </h2>
          <button
            type="button"
            onClick={onOpenTestPage}
            className="text-sm font-medium text-sage underline-offset-4 hover:underline"
          >
            Inspect speech scoring on Test Page
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          {TASKS_PREVIEW.map((task) => (
            <div
              key={task.num}
              className="rounded-xl border border-border-warm bg-ivory p-5"
            >
              <div className="font-mono text-xs font-medium text-ink-muted tabular-nums">
                {task.num}
              </div>
              <h3 className="mt-1.5 font-sans text-base font-semibold text-ink">
                {task.title}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                {task.detail}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
