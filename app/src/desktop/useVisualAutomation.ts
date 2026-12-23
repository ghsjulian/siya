import { useCallback, useRef, useState } from "react";
import { askSiyaForVisualAction } from "./visual-task";

// Desktop task-এর progress UI-তে দেখানোর জন্য hook।
export default function useVisualAutomation() {
  const [isRunning, setIsRunning] = useState(false);
  const [status, setStatus] = useState("");
  const stoppedRef = useRef(false);

  // Screenshot -> Gemini -> action -> screenshot এই loop চালাই।
  const runTask = useCallback(async (task: string) => {
    if (!window.siyaDesktop) {
      setStatus("Computer automation only works in the Siya Electron app.");
      return;
    }
    if (isRunning) return;

    stoppedRef.current = false;
    setIsRunning(true);
    const history: string[] = [];

    try {
      setStatus("Looking at your screen...");
      for (let step = 0; step < 12; step++) {
        if (stoppedRef.current) break;

        // বর্তমান desktop-এর screenshot নিই।
        const capture = await window.siyaDesktop.captureScreen();
        if (!capture.ok || !capture.image) throw new Error(capture.error || "Could not capture the screen.");

        // Gemini-কে task এবং screenshot দিয়ে পরবর্তী action জিজ্ঞেস করি।
        const plan = await askSiyaForVisualAction(task, capture.image, history);
        setStatus(plan.reply || "Planning the next action...");

        if (plan.done) {
          setStatus(plan.reply || "Task completed.");
          return;
        }
        if (!plan.action) {
          setStatus(plan.needsConfirmation
            ? "This step needs your manual confirmation. Siya has not performed it."
            : plan.reply || "I need more information before continuing.");
          return;
        }

        // Risky কাজ হলে user-এর অনুমতি ছাড়া চালাই না।
        if (plan.needsConfirmation) {
          const approved = window.confirm(plan.reply + "\n\nDo you want Siya to continue?");
          if (!approved) {
            setStatus("Task paused. You did not approve this action.");
            return;
          }
        }

        if (stoppedRef.current) break;

        // Validated action Electron main process-এ পাঠাই।
        const action = { ...plan.action } as Record<string, unknown>;
        // Screenshot scaled থাকলে Gemini-এর coordinate আসল screen size-এ রূপান্তর করি।
        if (typeof action.x === "number" && typeof action.y === "number" && capture.width && capture.height && capture.actualWidth && capture.actualHeight) {
          action.x = Math.round(action.x * capture.actualWidth / capture.width);
          action.y = Math.round(action.y * capture.actualHeight / capture.height);
        }
        const result = await window.siyaDesktop.runAction(action);
        if (!result.ok) throw new Error(result.error || "Desktop action failed.");

        history.push(JSON.stringify(plan.action));
        setStatus("Action " + (step + 1) + " completed. Checking the screen...");
        await new Promise((resolve) => setTimeout(resolve, 450));
      }

      if (!stoppedRef.current) setStatus("Stopped after 12 actions to keep the task safe. You can give Siya the next instruction.");
      else setStatus("Task stopped.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Desktop task failed.");
    } finally {
      setIsRunning(false);
    }
  }, [isRunning]);

  // Current automation loop থামাই।
  const stopTask = useCallback(() => {
    stoppedRef.current = true;
    void window.siyaDesktop?.stop();
    setStatus("Stopping...");
  }, []);

  return { runTask, stopTask, isRunning, status };
}
