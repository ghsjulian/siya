// Ek line theke ek ba onek command. "file manager kholo tarpor scroll down" -> 2 ta dhap
import type { AutomationAction, DesktopCommand } from "../types/desktop";
import { parseAutomationCommand } from "./automation-parser";
import { parseDesktopCommand } from "./command-parser";
import { normalizeCommand } from "./normalize";

export type Step =
  | { kind: "task"; command: DesktopCommand }
  | { kind: "action"; action: AutomationAction };

const parseOne = (text: string): Step | null => {
  const clean = normalizeCommand(text);
  const command = parseDesktopCommand(clean); // folder/file agey
  if (command) return { kind: "task", command };
  const action = parseAutomationCommand(clean);
  return action ? { kind: "action", action } : null;
};

const SPLIT = /\s*(?:,?\s*\b(?:and then|then|after that|tarpor)\b|,?\s*(?:তারপর|फिर)|,)\s*/i;

const isVisual = (step: Step) => step.kind === "action" && step.action.type === "visual_task";

export const parseCommands = (input: string): Step[] => {
  const single = () => {
    const step = parseOne(input);
    return step ? [step] : [];
  };
  const parts = input.replace(/[.!?।]+$/, "").split(SPLIT).filter(Boolean);
  if (parts.length < 2) return single();

  const steps = parts.map(parseOne);
  const first = steps[0];
  if (!first) return single(); // sadharon kotha
  if (first.kind === "action" && first.action.type === "type_text") return single(); // lekhar vitorer comma

  // sohoj dhap gulo shoja cholbe; baki ongsho screen dekhe kora hobe
  const cut = steps.findIndex((step) => !step || isVisual(step));
  if (cut < 0) return steps as Step[];
  const rest: Step = { kind: "action", action: { type: "visual_task", task: parts.slice(cut).join(", then ") } };
  return [...(steps.slice(0, cut) as Step[]), rest];
};
