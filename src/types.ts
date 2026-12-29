export type AppView = "start" | "tasks" | "report" | "reader" | "test";

export type ScreeningTaskId = "passage" | "ran" | "spelling";

export type ItemStatus = "correct" | "error" | "not_sure";

export type BandLevel = "pass" | "borderline" | "below" | "unreliable";

export type OverallOutcome =
  | "no concern observed"
  | "monitor"
  | "consider a specialist assessment"
  | "no overall result";

export type PronunciationDict = Record<string, string[][]>;

export interface ModelLoadState {
  status: "idle" | "loading" | "ready" | "error";
  progress: number; // 0..100
  stageLabel: string;
  error: string | null;
  vocabSymbols: string[];
}

export interface PassageWordAlignment {
  index: number;
  target: string; // clean lowercase word
  displayWord: string; // original token with punctuation preserved for reading view
  listener1Match: boolean;
  listener1HeardWord: string | null;
  listener2Tokens: string[];
  listener2ClosestVariant: string[] | null;
  listener2VariantLength: number | null;
  listener2EditDistance: number | null;
  listener2Ratio: number | null;
  listener2Status: ItemStatus;
  status: ItemStatus;
}

export interface PassageTaskResult {
  elapsedSeconds: number;
  listener1Raw: string;
  listener1LanguageUsed: string;
  listener1FallbackUsed: boolean;
  listener1Provider?: "gemini" | "groq" | "sarvam";
  listener1Model?: string;
  listener1FallbackReason?: string | null;
  listener1ChunksUsed?: number;
  listener2Raw: string;
  words: PassageWordAlignment[];
  correctCount: number;
  errorCount: number;
  notSureCount: number;
  totalCount: number;
  notSureRatio: number;
  score: number | null;
  cwpm: number | null; // correct words per minute (for info only)
  reliable: boolean;
  unreliableReason?: string | null;
  transcriptMatchedCount?: number;
  transcriptCoverage?: number;
  retriesUsed: number;
  band: BandLevel;
}

export interface RapidNamingTaskResult {
  elapsedSeconds: number;
  errorsCount: number; // for info only
  reliable: boolean;
  unreliableReason?: string | null;
  matchedColoursCount?: number | null;
  totalColours?: number;
  manualConfirmed?: boolean;
  transcriptRaw?: string;
  listener1Provider?: "gemini" | "groq" | "sarvam";
  listener1Model?: string;
  listener1FallbackReason?: string | null;
  listener1ChunksUsed?: number;
  band: BandLevel;
}

export interface SpellingItemResult {
  target: string;
  typed: string;
  isCorrect: boolean;
}

export interface SpellingTaskResult {
  items: SpellingItemResult[];
  correctCount: number;
  totalCount: number;
  score: number; // 0..1
  band: BandLevel;
}

export interface SessionResults {
  childNickname: string;
  dateFormatted: string; // DD/MM/YYYY
  passage: PassageTaskResult | null;
  ran: RapidNamingTaskResult | null;
  spelling: SpellingTaskResult | null;
}

export interface OverallSummary {
  outcome: OverallOutcome;
  reason: string;
  belowTasks: string[];
  borderlineTasks: string[];
  unreliableTasks: string[];
}

export interface AppliedAudioSettings {
  noiseSuppression: boolean | null;
  echoCancellation: boolean | null;
  autoGainControl: boolean | null;
}

export type AudioQualityIssue = "too_quiet" | "clipping" | null;

export interface RecordedAudioClip {
  wavBlob: Blob;
  float32: Float32Array;
  sampleRate: number;
  durationSeconds: number;
  sourceName: string;
  appliedSettings?: AppliedAudioSettings;
  rawPeak?: number;
  clippedRatio?: number;
  appliedGain?: number;
  padded?: boolean;
  qualityIssue?: AudioQualityIssue;
  qualityMessage?: string | null;
}
