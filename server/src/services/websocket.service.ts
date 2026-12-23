// HTTP server এবং WebSocket type import করি।
import type { Server } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
// Environment settings import করি।
import env from "../configs/config.js";
// Gemini speech-to-text এবং AI response function import করি।
import { generateAIResponse, transcribeAudio } from "./gemini.service.js";
// Cartesia দিয়ে AI voice তৈরি করি।
import { generateSpeech } from "./cartesia.service.js";

// Supported client device type।
export type DeviceType = "web" | "linux" | "electron" | "android" | "ios" | "windows";
// Server-এ connected device-এর তথ্য।
type ConnectedDevice = {
  device: DeviceType;
  connectedAt: Date;
};

// সব connected client এবং তাদের device একটি Map-এ রাখি।
export const connectedDevices = new Map<WebSocket, ConnectedDevice>();

// Conversation message-এর type।
type HistoryItem = { role: "user" | "model"; text: string };
// Client থেকে আসা message-এর type।
type ClientMessage = {
  type: "auth" | "chat";
  token?: string;
  device?: DeviceType;
  text?: string;
  audio?: string;
  language?: "en" | "bn" | "hi";
  history?: HistoryItem[];
};

// Device value valid কি না পরীক্ষা করি।
const isDevice = (value: unknown): value is DeviceType =>
  value === "web" ||
  value === "linux" ||
  value === "electron" ||
  value === "android" ||
  value === "ios" ||
  value === "windows";

// Connected device count terminal-এ দেখাই।
const logConnectedDevices = () => {
  const counts: Record<DeviceType, number> = {
    web: 0,
    linux: 0,
    electron: 0,
    android: 0,
    ios: 0,
    windows: 0,
  };
  for (const client of connectedDevices.values()) counts[client.device]++;
  console.log("[Connected devices]", counts);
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

        // প্রথম message-এ token এবং device যাচাই করি।
        if (!authenticated) {
          if (data.type !== "auth" || data.token !== env.ASSISTANT_TOKEN || !isDevice(data.device)) {
            send({ type: "error", error: "Unauthorized request or invalid device." });
            socket.close(1008, "Unauthorized");
            return;
          }

          // Authentication সফল হলে socket এবং device Map-এ রাখি।
          authenticated = true;
          clearTimeout(authTimer);
          connectedDevices.set(socket, { device: data.device, connectedAt: new Date() });

          console.log(`[WebSocket] ${data.device} connected.`);
          logConnectedDevices();
          send({ type: "ready", device: data.device });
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
        const audioUrl = await generateSpeech(answer?.reply);

        // Transcript, answer এবং audio URL frontend-এ পাঠাই।
        send({ type: "response", transcript, answer, audioUrl });
      } catch (error) {
        console.error("[WebSocket conversation error]", error);
        send({ type: "error", error: "Could not create a response. Check the server terminal." });
      } finally {
        if (ownsBusy) busy = false;
      }
    });

    // Client disconnect হলে Map থেকে device মুছে ফেলি।
    socket.on("close", () => {
      clearTimeout(authTimer);
      const client = connectedDevices.get(socket);
      if (client) {
        connectedDevices.delete(socket);
        console.log(`[WebSocket] ${client.device} disconnected.`);
        logConnectedDevices();
      }
    });

    // Socket error log করি।
    socket.on("error", (error) => {
      console.error("[WebSocket error]", error);
    });
  });

  return wss;
};
