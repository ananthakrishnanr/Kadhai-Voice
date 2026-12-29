import type { AudioQualityIssue } from "../types";

export const TARGET_SAMPLE_RATE = 16000;
const TARGET_PEAK = Math.pow(10, -3 / 20); // ≈ -3 dBFS (0.7079)
const MAX_GAIN = 4;
const SILENT_PEAK_THRESHOLD = 0.03; // ≈ -30.5 dBFS
const CLIP_SAMPLE_THRESHOLD = 0.99;
const CLIP_RATIO_THRESHOLD = 0.01; // > 1% of samples >= 0.99
const PAD_SECONDS = 0.5;
const SPEECH_FRAME_SECONDS = 0.02;

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export interface ProcessedAudioResult {
  samples: Float32Array;
  rawPeak: number;
  clippedRatio: number;
  appliedGain: number;
  padded: boolean;
  qualityIssue: AudioQualityIssue;
  qualityMessage: string | null;
}

export interface RawLevelStats {
  rawPeak: number;
  clippedRatio: number;
}

export function measureRawLevelStats(samples: Float32Array): RawLevelStats {
  const len = samples.length;
  let rawPeak = 0;
  let clippedSamples = 0;
  for (let i = 0; i < len; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > rawPeak) rawPeak = abs;
    if (abs >= CLIP_SAMPLE_THRESHOLD) clippedSamples++;
  }
  return {
    rawPeak,
    clippedRatio: len > 0 ? clippedSamples / len : 0,
  };
}

/**
 * Ensures ~0.5 s of audio before and after detected speech (zero-padding if needed),
 * checks for near-silent or clipped recordings on the raw signal, and optionally
 * peak-normalizes to about -3 dBFS with gain capped at 4x (never boosting near-silent audio).
 */
export function processAudioSamples(
  input: Float32Array,
  sampleRate = TARGET_SAMPLE_RATE,
  options?: { applyGain?: boolean; rawStats?: RawLevelStats }
): ProcessedAudioResult {
  const applyGain = options?.applyGain ?? true;
  const len = input.length;

  const { rawPeak, clippedRatio } = options?.rawStats ?? measureRawLevelStats(input);

  let qualityIssue: AudioQualityIssue = null;
  let qualityMessage: string | null = null;

  if (len === 0 || rawPeak < SILENT_PEAK_THRESHOLD) {
    qualityIssue = "too_quiet";
    qualityMessage = "Too quiet — please move closer to the mic and record again.";
  } else if (clippedRatio > CLIP_RATIO_THRESHOLD) {
    qualityIssue = "clipping";
    qualityMessage = `Clipping, move back from the mic and record again (${(clippedRatio * 100).toFixed(2)}% of samples ≥ 0.99, peak ${rawPeak.toFixed(3)}).`;
  }

  // Find speech bounds and keep ~0.5 s before and after so edge sounds are preserved.
  const padSamples = Math.round(PAD_SECONDS * sampleRate);
  let startIndex = 0;
  let endIndex = len;
  let padLeading = 0;
  let padTrailing = 0;
  let padded = false;

  if (len > 0 && qualityIssue !== "too_quiet") {
    const frameSize = Math.max(1, Math.round(SPEECH_FRAME_SECONDS * sampleRate));
    const gate = Math.max(0.015, rawPeak * 0.08);
    let firstSpeechSample = -1;
    let lastSpeechSample = -1;

    for (let offset = 0; offset < len; offset += frameSize) {
      const frameEnd = Math.min(len, offset + frameSize);
      let frameSumSq = 0;
      for (let i = offset; i < frameEnd; i++) {
        frameSumSq += input[i] * input[i];
      }
      const rms = Math.sqrt(frameSumSq / (frameEnd - offset));
      if (rms >= gate) {
        if (firstSpeechSample === -1) firstSpeechSample = offset;
        lastSpeechSample = frameEnd;
      }
    }

    if (firstSpeechSample !== -1 && lastSpeechSample !== -1) {
      const desiredStart = firstSpeechSample - padSamples;
      const desiredEnd = lastSpeechSample + padSamples;
      if (desiredStart < 0) {
        padLeading = -desiredStart;
        startIndex = 0;
      } else {
        startIndex = desiredStart;
      }
      if (desiredEnd > len) {
        padTrailing = desiredEnd - len;
        endIndex = len;
      } else {
        endIndex = desiredEnd;
      }
      padded = padLeading > 0 || padTrailing > 0;
    } else {
      padLeading = padSamples;
      padTrailing = padSamples;
      padded = true;
    }
  }

  // Peak-normalize to -3 dBFS with gain capped at 4x; never boost near-silent or clipped audio.
  let appliedGain = 1;
  if (applyGain && qualityIssue === null && rawPeak > 0) {
    appliedGain = Math.min(MAX_GAIN, TARGET_PEAK / rawPeak);
  }

  const keptLength = Math.max(0, endIndex - startIndex);
  const out = new Float32Array(padLeading + keptLength + padTrailing);
  for (let i = 0; i < keptLength; i++) {
    const scaled = input[startIndex + i] * appliedGain;
    out[padLeading + i] = Math.max(-1, Math.min(1, scaled));
  }

  return {
    samples: out,
    rawPeak,
    clippedRatio,
    appliedGain,
    padded,
    qualityIssue,
    qualityMessage,
  };
}

/**
 * Encodes 16 kHz mono Float32 PCM samples into a standard 44-byte RIFF 16-bit PCM WAV Blob.
 */
export function encodeMonoWav(samples: Float32Array, sampleRate = TARGET_SAMPLE_RATE): Blob {
  const numSamples = samples.length;
  const dataByteLength = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate = sampleRate * channels * bytesPerSample
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // 16-bit
  writeString(view, 36, "data");
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}
