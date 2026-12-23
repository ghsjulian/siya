// Gemini-এর visual automation action-এর type।
export type VisualAction =
  | { type: "click" | "double_click" | "move"; x: number; y: number }
  | { type: "type"; text: string }
  | { type: "key"; key: string }
  | { type: "scroll"; direction: "up" | "down" }
  | { type: "open_app"; app: string }
  | { type: "open_url"; url: string }
  | { type: "wait"; ms: number };

// Gemini screenshot দেখে পরবর্তী ধাপে কী করবে তা জানায়।
export interface VisualPlan {
  done: boolean;
  reply: string;
  action: VisualAction | null;
  needsConfirmation: boolean;
}
