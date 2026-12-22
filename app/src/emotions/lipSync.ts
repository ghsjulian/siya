import type { MouthShape } from "./types";

export interface LipStep {
  shape: MouthShape | null; // null = mouth closed
  ms: number;
}

const LETTERS: Record<string, MouthShape> = {
  a: "aa", e: "ee", i: "ih", o: "oh", u: "ou", y: "ih", w: "ou",
  // Bangla vowels and vowel signs
  "অ": "oh", "আ": "aa", "া": "aa", "ই": "ih", "ি": "ih", "ঈ": "ih", "ী": "ih",
  "উ": "ou", "ু": "ou", "ঊ": "ou", "ূ": "ou", "এ": "ee", "ে": "ee", "ঐ": "oh",
  "ৈ": "oh", "ও": "oh", "ো": "oh", "ঔ": "oh", "ৌ": "oh",
};

/** Turns a sentence into mouth shapes with timing. */
export const toLipSteps = (text: string): LipStep[] => {
  const chars = Array.from(text.toLowerCase().normalize("NFC"));
  const steps: LipStep[] = [];

  chars.forEach((c, i) => {
    const shape = LETTERS[c];
    const next = chars[i + 1] ?? "";
    if (shape) steps.push({ shape, ms: 115 });
    else if (/[.!?।]/.test(c)) steps.push({ shape: null, ms: 320 });
    else if (/[\s,;:]/.test(c)) steps.push({ shape: null, ms: 90 });
    else if (/[mbpমবপফ]/.test(c)) steps.push({ shape: null, ms: 70 });
    else if (/[\u0995-\u09B9\u09DC-\u09DF]/.test(c)) {
      // Bangla consonant: add the built-in "o" sound when no vowel sign follows
      const silent = /[\u09BE-\u09CD]/.test(next);
      steps.push({ shape: silent ? "ee" : "oh", ms: silent ? 40 : 110 });
    } else if (/\p{L}/u.test(c)) steps.push({ shape: "ee", ms: 50 });
  });

  return steps;
};

export const totalMs = (steps: LipStep[]) => steps.reduce((sum, s) => sum + s.ms, 0);

/** Mouth shape at `ms` after the sentence started. */
export const shapeAt = (steps: LipStep[], ms: number): MouthShape | null => {
  let t = 0;
  for (const step of steps) {
    t += step.ms;
    if (ms < t) return step.shape;
  }
  return null;
};
