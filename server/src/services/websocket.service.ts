// HTTP server এবং WebSocket type import করি।
import type { Server } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
// Environment settings import করি।
import env from "../configs/config.js";
// Gemini speech-to-text এবং AI response function import করি।
import { generateAIResponse, transcribeAudio } from "./gemini.service.js";
// Cartesia দিয়ে AI voice তৈরি করি।
import { generateSpeech } from "./cartesia.service.js";

// Conversation message-এর type।
type HistoryItem = { role: "user" | "model"; text: string };
// Client থেকে আসা message-এর type।
type ClientMessage = {
  type: "auth" | "chat";
  token?: string;
  text?: string;
  audio?: string;
  language?: "en" | "bn" | "hi";
  history?: HistoryItem[];
};

// WebSocket server তৈরি এবং event handle করি।
export const setupWebSocket = (server: Server) => {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 20 * 1024 * 1024 });

  wss.on("connection", (socket) => {
    let authenticated = false;
    let busy = false;

    // Client-কে JSON message পাঠানোর helper।
    const send = (data: Record<string, unknown>) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data));
    };

    // নির্দিষ্ট সময়ের মধ্যে login না করলে connection বন্ধ করি।
    const authTimer = setTimeout(() => {
      if (!authenticated) socket.close(1008, "Authentication timeout");
    }, 10000);

    socket.on("message", async (raw) => {
      let ownsBusy = false;
      try {
        const data = JSON.parse(raw.toString()) as ClientMessage;

        // প্রথম message-এ token যাচাই করি।
        if (!authenticated) {
          if (data.type !== "auth" || data.token !== env.ASSISTANT_TOKEN) {
            send({ type: "error", error: "Unauthorized request." });
            socket.close(1008, "Unauthorized");
            return;
          }
          authenticated = true;
          clearTimeout(authTimer);
          send({ type: "ready" });
          console.log("[WebSocket] Client connected.");
          return;
        }

        // একই connection-এ একসঙ্গে একাধিক AI request চালাই না।
        if (data.type !== "chat" || busy) {
          if (busy) send({ type: "error", error: "Please wait for the current response." });
          return;
        }

        busy = true;
        ownsBusy = true;

        // Voice থাকলে transcript করি, নাহলে text ব্যবহার করি।
        let transcript = typeof data.text === "string" ? data.text.trim() : "";
        if (typeof data.audio === "string" && data.audio.length > 0) {
          transcript = await transcribeAudio(data.audio);
        }

        // Empty বা অতিরিক্ত বড় message reject করি।
        if (!transcript || transcript.length > 5000) {
          send({ type: "error", error: "Please send a clear voice recording or text message." });
          busy = false;
          return;
        }

        // User-এর recognized speech server terminal-এ log করি।
        console.log("[User said]", transcript);
        // Frontend-এ transcript পাঠাই।
        send({ type: "transcript", transcript });

        // Conversation history থেকে valid শেষ ২০টি message রাখি।
        const history = Array.isArray(data.history)
          ? data.history.filter((item) =>
              (item.role === "user" || item.role === "model") &&
              typeof item.text === "string"
            ).slice(-20)
          : [];

        // Gemini-কে message পাঠিয়ে answer তৈরি করি।
        const answer = await generateAIResponse(transcript, data.language || "en", history);
        // AI answer server terminal-এ log করি।
        console.log("[Siya replied]", answer);

        // AI answer-এর voice file তৈরি করি।
        const audioUrl = await generateSpeech(answer);

        // Transcript, answer এবং audio URL frontend-এ পাঠাই।
        send({ type: "response", transcript, answer, audioUrl });
      } catch (error) {
        console.error("[WebSocket conversation error]", error);
        send({ type: "error", error: "Could not create a response. Check the server terminal." });
      } finally {
        if (ownsBusy) busy = false;
      }
    });

    socket.on("close", () => {
      clearTimeout(authTimer);
      console.log("[WebSocket] Client disconnected.");
    });

    socket.on("error", (error) => {
      console.error("[WebSocket error]", error);
    });
  });

  return wss;
};
