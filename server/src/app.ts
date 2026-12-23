// Express এবং request/response type import করি।
import express, { type Request, type Response } from "express";
// CORS browser এবং Electron request allow করে।
import cors from "cors";
// Environment settings import করি।
import env from "./configs/config.js";
// Gemini দিয়ে voice text এবং AI answer তৈরি করি।
import { generateAIResponse, transcribeAudio } from "./services/gemini.service.js";
// Cartesia দিয়ে AI answer-এর voice তৈরি করি।
import { generateSpeech } from "./services/cartesia.service.js";

// Express application তৈরি করি।
const app = express();
// Server information header বন্ধ করি।
app.disable("x-powered-by");
// Browser এবং Electron app থেকে request allow করি।
app.use(cors({ origin: true }));
// Voice audio Base64 বড় হতে পারে, তাই JSON limit বাড়াই।
app.use(express.json({ limit: "20mb" }));
// Generated MP3 file frontend-এ পাঠানোর জন্য static folder চালু করি।
app.use("/audio", express.static("public/audio"));

// Server health check route।
app.get("/health", (_request, response) => {
  response.json({ ok: true });
});

// Text অথবা voice conversation-এর একমাত্র API।
app.post("/api/chat", async (request: Request, response: Response) => {
  try {
    // API token মিলিয়ে request authorize করি।
    if (request.headers.authorization !== `Bearer ${env.ASSISTANT_TOKEN}`) {
      response.status(401).json({ error: "Unauthorized request." });
      return;
    }

    // Request body থেকে input নিই।
    const { text, audio, language } = request.body as {
      text?: string;
      audio?: string;
      language?: "en" | "bn" | "hi";
      history?: { role: "user" | "model"; text: string }[];
    };

    // Voice থাকলে আগে speech-to-text করি, নাহলে text ব্যবহার করি।
    let transcript = typeof text === "string" ? text.trim() : "";
    if (typeof audio === "string" && audio.length > 0) {
      if (audio.length > 18_000_000) {
        response.status(413).json({ error: "Voice recording is too large." });
        return;
      }
      transcript = await transcribeAudio(audio);
    }

    // Empty message হলে request reject করি।
    if (!transcript || transcript.length > 5000) {
      response.status(400).json({ error: "Please send a voice recording or text message." });
      return;
    }

    // Recognized speech/text server terminal-এ log করি।
    console.log("[User said]", transcript);

    // User-এর message Gemini-তে পাঠিয়ে answer তৈরি করি।
    // আগের কথাগুলো থেকে শুধু শেষ ২০টি message conversation context হিসেবে নিই।
    const history = Array.isArray(request.body.history)
      ? request.body.history.filter((item) => (item.role === "user" || item.role === "model") && typeof item.text === "string").slice(-20)
      : [];
    // আগের conversation সহ নতুন message Gemini-তে পাঠাই।
    const answer = await generateAIResponse(transcript, language || "en", history);

    // Assistant-এর answer server terminal-এ log করি।
    console.log("[Siya replied]", answer);

    // Answer-এর জন্য voice file তৈরি করি।
    const audioUrl = await generateSpeech(answer);

    // Transcript, answer এবং audio URL frontend-এ পাঠাই।
    response.json({ transcript, answer, audioUrl });
  } catch (error) {
    // আসল error server terminal-এ দেখাই।
    console.error("[Conversation error]", error);
    // Frontend-এ সহজ error পাঠাই।
    response.status(500).json({ error: "Could not create a response. Check the server terminal." });
  }
});

// অন্য সব URL-এর জন্য 404 পাঠাই।
app.use((_request, response) => {
  response.status(404).json({ error: "Not found." });
});

// Express application export করি।
export default app;
