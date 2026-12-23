import type { VisualPlan } from "./visual-types";

// Siya-এর backend-এ screenshot ও task পাঠিয়ে পরবর্তী action নিই।
export async function askSiyaForVisualAction(
  task: string,
  screenshotBase64: string,
  history: string[],
): Promise<VisualPlan> {
  const socketUrl = import.meta.env.VITE_WS_URL || "ws://localhost:3000/ws";
  const apiBase = import.meta.env.VITE_VISUAL_API_URL || socketUrl.replace(/^ws/, "http").replace(/\\/ws.*$/, "");
  const response = await fetch(apiBase + "/visual/plan", {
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
