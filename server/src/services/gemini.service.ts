// Google Gemini SDK import করি।
import { GoogleGenAI } from "@google/genai";
// API key এবং model name নিই।
import env from "../configs/config.js";

// Gemini client একবার তৈরি করি।
const gemini = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

// Gemini audio থেকে user-এর speech text বের করে।
export const transcribeAudio = async (audio: string): Promise<string> => {
  // Audio-কে Gemini-তে পাঠিয়ে শুধু transcript চাই।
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

  // Recognized speech text return করি।
  return result.text?.trim() || "";
};

// Gemini দিয়ে normal conversation answer তৈরি করি।
export const generateAIResponse = async (
  message: string,
  language: "en" | "bn" | "hi",
  history: { role: "user" | "model"; text: string }[] = [],
): Promise<string> => {
  // Selected language-এর instruction তৈরি করি।
  const languageName = language === "bn" ? "Bengali" : language === "hi" ? "Hindi" : "English";

  // User-এর message Gemini-তে পাঠাই।
  const result = await gemini.models.generateContent({
    model: env.MODEL,
    contents: [
      // আগের user এবং assistant message Gemini-কে দিই।
      ...history.map((item) => ({ role: item.role, parts: [{ text: item.text }] })),
      // বর্তমান user message conversation-এর শেষে যোগ করি।
      { role: "user", parts: [{ text: `You are Siya, a friendly voice conversation assistant. Reply naturally and briefly in ${languageName}. Do not mention desktop automation or tools. User: ${message}` }] },
    ],
  });

  // AI answer খালি হলে error দিই।
  const answer = result.text?.trim();
  if (!answer) throw new Error("Gemini returned an empty response.");

  // তৈরি হওয়া answer return করি।
  return answer;
};
