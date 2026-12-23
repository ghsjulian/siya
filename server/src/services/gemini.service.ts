import { GoogleGenAI, Type } from "@google/genai";
import env from "../configs/config.js";

const gemini = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

// Return type define করি যাতে TypeScript-এ কাজ করা সহজ হয়
export interface AIResponse {
  intent: "chat" | "open_app" | "system_control" | "run_command" | "search_web";
  action: string | null;     // যেমন: "firefox", "volume_up", "shutdown", বা bash command
  reply: string;             // User-কে voice-এ যা বলবে
  needsConfirmation: boolean; // Dangerous কাজ (যেমন: shutdown, rm) হলে true
}

export const transcribeAudio = async (audio: string): Promise<string> => {
  const result = await gemini.models.generateContent({
    model: env.MODEL,
    contents: [{
      role: "user",
      parts: [
        { text: "Transcribe the spoken words exactly. Understand English, Bengali and Banglish. Return only the recognized words. If there is no clear speech, return an empty response." },
        { inlineData: { mimeType: "audio/wav", data: audio } },
      ],
    }],
  });

  return result.text?.trim() || "";
};

export const generateAIResponse = async (
  message: string,
  language: "en" | "bn" | "hi",
  history: { role: "user" | "model"; text: string }[] = [],
): Promise<AIResponse> => {
  const languageName = language === "bn" ? "Bengali" : language === "hi" ? "Hindi" : "English";

  const systemInstruction = `
You are Siya, a friendly Linux desktop voice assistant.
Analyze the user's message and decide whether it is a normal conversation or a Linux desktop automation request.
- Always write the "reply" field naturally and briefly in ${languageName}.
- For "intent":
  - Use "chat" for normal conversation.
  - Use "open_app" when opening applications (put the lowercase app/binary name in "action", e.g., "firefox", "code", "gnome-terminal").
  - Use "system_control" for volume, brightness, lock, mute, shutdown, reboot (put a clean keyword in "action", e.g., "volume_up", "mute", "lock_screen", "shutdown").
  - Use "run_command" for specific Linux shell/terminal tasks (put the safe Linux bash command in "action").
  - Use "search_web" if the user wants to search something in the browser (put the search query in "action").
- Set "needsConfirmation" to true for destructive or power actions (shutdown, reboot, delete files, sudo commands).
`.trim();

  const result = await gemini.models.generateContent({
    model: env.MODEL,
    contents: [
      ...history.map((item) => ({ role: item.role, parts: [{ text: item.text }] })),
      { role: "user", parts: [{ text: message }] },
    ],
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          intent: {
            type: Type.STRING,
            enum: ["chat", "open_app", "system_control", "run_command", "search_web"],
          },
          action: {
            type: Type.STRING,
            nullable: true,
          },
          reply: {
            type: Type.STRING,
          },
          needsConfirmation: {
            type: Type.BOOLEAN,
          },
        },
        required: ["intent", "action", "reply", "needsConfirmation"],
      },
    },
  });

  const text = result.text?.trim();
  if (!text) throw new Error("Gemini returned an empty response.");

  return JSON.parse(text) as AIResponse;
};