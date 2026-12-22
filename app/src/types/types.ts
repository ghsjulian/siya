export type Status = "idle" | "listening" | "processing" | "error";

export type Emotion =
  | "neutral"
  | "happy"
  | "smiling"
  | "thinking"
  | "surprised"
  | "sad"
  | "angry";

export const EMOTIONS: Emotion[] = [
  "neutral",
  "happy",
  "smiling",
  "thinking",
  "surprised",
  "sad",
  "angry",
];
