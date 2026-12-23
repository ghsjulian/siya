// server/src/ws/chat-socket.ts
//
// server.ts e eivabe add korben (initializeWebSocket(server) er JAYGAY):
//   import createChatSocket from "./ws/chat-socket.js";
//   createChatSocket(server);
//
// Client -> Server
//   { type: "chat", text }                        text message
//   { type: "speech", mimeType } + binary audio   recorded voice
//   { type: "barge_in" }                          Siya ke thamano
//
// Server -> Client
//   { type: "ready", model }
//   { type: "chunk", text }                       reply text, streaming
//   { type: "sentence", text }                    porer binary ta ei line er voice
//   binary                                        PCM 16-bit mono 24kHz
//   { type: "done", audioFile? }
//   { type: "cancelled" }                         barge_in er uttor
//   { type: "error", message }
import type http from "node:http";
import path from "node:path";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { GoogleGenAI, type Part } from "@google/genai";
import { WebSocketServer, WebSocket } from "ws";
import env from "../configs/config.js";
import { WavFileWriter } from "../utils/wav.js";

const WS_PATH = "/ws/assistant";
const MAX_PAYLOAD = 15 * 1024 * 1024; // voice recording er jonno
const SAMPLE_RATE = 24000;
const ALLOWED_ORIGINS = new Set([
    "http://localhost:5000",
    "http://127.0.0.1:5000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]);

// Siya'r personality ekhane likhun (gemini.service.ts er SYSTEM_PROMPT ta paste korte paren)
const SYSTEM_PROMPT = `You are Siya, a warm voice assistant.
Replies are spoken aloud: keep them short, no emojis, lists or markdown.
Answer in the user's language (English, Bangla or Banglish).`;

const gemini = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

const send = (ws: WebSocket, msg: object): void => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
};

const validToken = (given: string | null): boolean => {
    if (!given) return false;
    const a = Buffer.from(given);
    const b = Buffer.from(env.ASSISTANT_TOKEN);
    return a.length === b.length && timingSafeEqual(a, b);
};

// Cartesia: ekta sentence -> raw PCM
const textToSpeech = async (text: string, signal: AbortSignal): Promise<Buffer> => {
    const response = await fetch("https://api.cartesia.ai/tts/bytes", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${env.CARTESIA_API}`,
            "Cartesia-Version": "2026-08-14",
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            model_id: "sonic-3.6",
            transcript: text,
            voice: { id: env.CARTESIA_VOICE_ID },
            output_format: { container: "raw", encoding: "pcm_s16le", sample_rate: SAMPLE_RATE },
        }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
    });
    if (!response.ok) throw new Error(`Cartesia error ${response.status}: ${await response.text()}`);
    return Buffer.from(await response.arrayBuffer());
};

const createChatSocket = (server: http.Server) => {
    const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });

    server.on("upgrade", (req, socket, head) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        const origin = req.headers.origin; // Bruno te origin thake na

        if (url.pathname !== WS_PATH) return socket.destroy();
        if ((origin && !ALLOWED_ORIGINS.has(origin)) || !validToken(url.searchParams.get("token"))) {
            socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
            return socket.destroy();
        }
        wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
    });

    wss.on("connection", (ws) => {
        const chat = gemini.chats.create({
            model: env.MODEL,
            config: { systemInstruction: SYSTEM_PROMPT },
        });
        let active: AbortController | null = null; // cholti reply
        let speechType: string | null = null; // porer binary er mimeType

        const cancel = () => {
            active?.abort();
            active = null;
        };

        const reply = async (message: string | Part[]) => {
            if (active) return send(ws, { type: "error", message: "Previous response is still pending" });

            const job = new AbortController();
            active = job;
            const audio: Buffer[] = [];
            let buffer = "";
            let queue = Promise.resolve();

            const speak = (sentence: string) => {
                const text = sentence.trim();
                if (!text) return;
                const voice = textToSpeech(text, job.signal);
                voice.catch(() => { }); // error ta niche queue te dhora hoy
                queue = queue.then(async () => {
                    const pcm = await voice;
                    if (job.signal.aborted || ws.readyState !== WebSocket.OPEN) return;
                    audio.push(pcm);
                    send(ws, { type: "sentence", text });
                    ws.send(pcm, { binary: true });
                });
                queue.catch(() => { });
            };

            try {
                const stream = await chat.sendMessageStream({ message });

                for await (const chunk of stream) {
                    // barge_in holeo stream sesh porjonto porte hobe, na hole chat history nosto hoy
                    if (job.signal.aborted || !chunk.text) continue;

                    send(ws, { type: "chunk", text: chunk.text });
                    buffer += chunk.text;

                    let match: RegExpMatchArray | null;
                    while ((match = buffer.match(/^([\s\S]*?(?:[.!?](?=\s)|।|\n))([\s\S]*)$/))) {
                        speak(match[1]!);
                        buffer = match[2]!;
                    }
                }

                if (!job.signal.aborted) speak(buffer);
                await queue;
                if (job.signal.aborted) return;

                // shesh reply ta public/audio/replay.wav e save hoy
                let audioFile: string | undefined;
                if (audio.length) {
                    const wav = new WavFileWriter(
                        path.join(process.cwd(), "public", "audio", "replay.wav"),
                        { sampleRate: SAMPLE_RATE, numChannels: 1, bitsPerSample: 16 },
                    );
                    audio.forEach((pcm) => wav.writePcm(pcm));
                    await wav.close();
                    audioFile = "/audio/replay.wav";
                }
                send(ws, { type: "done", audioFile });
            } catch (error) {
                if (job.signal.aborted) return;
                job.abort();
                console.error(error);
                send(ws, { type: "error", message: "Unable to generate assistant response." });
            } finally {
                if (active === job) active = null;
            }
        };

        ws.on("message", (raw, isBinary) => {
            if (isBinary) {
                if (!speechType) return send(ws, { type: "error", message: "Send speech info first" });
                const data = (raw as Buffer).toString("base64");
                const mimeType = speechType.split(";")[0]!;
                speechType = null;
                void reply([{ inlineData: { mimeType, data } }, { text: "Reply to this voice message." }]);
                return;
            }

            let msg: { type?: string; text?: unknown; mimeType?: unknown };
            try {
                msg = JSON.parse(raw.toString()) ?? {};
            } catch {
                return send(ws, { type: "error", message: "Invalid JSON Input" });
            }

            if (msg.type === "barge_in") {
                cancel();
                return send(ws, { type: "cancelled" }); // er porer shob data notun reply'r
            }
            if (msg.type === "speech" && typeof msg.mimeType === "string") {
                speechType = msg.mimeType;
                console.log("Speech : ", msg)
                return;
            }
            if (msg.type === "chat" && typeof msg.text === "string" && msg.text.trim()) {
                void reply(msg.text.trim().slice(0, 5000));
            }
        });

        ws.on("close", cancel);
        ws.on("error", (error) => console.error("WebSocket error:", error));
        send(ws, { type: "ready", model: env.MODEL });
    });

    // Heartbeat
    const heartbeat = setInterval(() => wss.clients.forEach((ws) => ws.ping()), 30000);
    server.on("close", () => clearInterval(heartbeat));

    console.log(`WebSocket initialized: ${WS_PATH}`);
    return wss;
};

export default createChatSocket;