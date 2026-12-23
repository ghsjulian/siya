import type { VisualPlan } from "./visual-types";

// Siya-এর backend-এ screenshot ও task পাঠিয়ে পরবর্তী action নিই।
export async function askSiyaForVisualAction(
  task: string,
  screenshotBase64: string,
  history: string[],
): Promise<VisualPlan> {
  const response = await fetch(import.meta.env.VITE_VISUAL_API_URL || "http://localhost:3000/visual/plan", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-assistant-token": import.meta.env.VITE_ASSISTANT_TOKEN || "",
    },
    body: JSON.stringify({ task, screenshot: screenshotBase64, history }),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "Siya could not understand the current screen.");
  }

  return response.json() as Promise<VisualPlan>;
}
