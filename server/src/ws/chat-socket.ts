import type http from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import env from "../configs/config.js";
import type { ClientMessage, ServerAudioPayload, ServerMessage } from "../types/chat-types.js";
import createGemini from "../services/gemini.service.js";
import getVoiceReplay, { cancelVoiceReplay } from "../services/tts.service.js";
import path from "node:path";
import { WavFileWriter } from "../utils/wav.js";

const sendAudio = (ws: WebSocket, audio: ServerAudioPayload): boolean => {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(audio, { binary: true });
        return true;
    }
    return false;
};

const sendText = (ws: WebSocket, msg: ServerMessage): boolean => {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
        return true;
    }
    return false;
};

const validToken = (given: string | null): boolean => {
    if (!given) return false;
    const a = Buffer.from(given);
    const b = Buffer.from(env.ASSISTANT_TOKEN);
    return a.length === b.length && timingSafeEqual(a, b);
};
const wavPath = path.join(process.cwd(), "../public/", `replay.wav`);
const wavWriter = new WavFileWriter(wavPath, {
    sampleRate: 24000,
    numChannels: 1,
    bitsPerSample: 16,
});

const createChatSocket = (server: http.Server) => {
    const wss = new WebSocketServer({ server, maxPayload: 1024 * 1024 });

    wss.on("connection", (ws, req) => {
        const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
        if (!validToken(url.searchParams.get("token"))) {
            ws.close(401, "Unauthorized Access Detected");
            return;
        }

        let busy = false;
        let activeContextId: string | null = null;
        const chat = createGemini();
        sendText(ws, { type: "ready", model: env.MODEL });

        ws.on("message", async (raw) => {
            let msg: ClientMessage;
            try {
                msg = JSON.parse(raw.toString());
            } catch {
                return sendText(ws, { type: "error", message: "Invalid JSON Input" });
            }

            if ((msg as { type: string }).type === "barge_in") {
                if (activeContextId) cancelVoiceReplay(activeContextId);
                activeContextId = null;
                busy = false;
                return;
            }

            if (msg.type !== "chat" || !msg.text?.trim()) return;
            if (busy) return sendText(ws, { type: "error", message: "Previous response is still pending" });

            busy = true;
            const contextId = randomUUID();
            activeContextId = contextId;

            let sentenceBuf = "";
            let ttsChain = Promise.resolve();

            const enqueueSentence = (sentence: string, hasMore: boolean) => {
                const trimmed = sentence.trim();
                if (!trimmed) return;
                ttsChain = ttsChain.then(() => {
                    if (activeContextId !== contextId) return;
                    return getVoiceReplay(trimmed, {
                        contextId,
                        hasMore,
                        onAudio: (pcm) => {
                            const buf = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm as unknown as Uint8Array);
                            wavWriter.writePcm(buf);
                            if (activeContextId === contextId) {
                                sendAudio(ws, pcm as unknown as ServerAudioPayload);
                            }
                        },
                    });
                });
            };

            try {
                const stream = await chat.sendMessageStream({ message: msg.text });

                for await (const chunk of stream) {
                    if (activeContextId !== contextId) break;
                    const delta = chunk?.text;
                    if (!delta) continue;

                    sendText(ws, { type: "chunk", text: delta });
                    sentenceBuf += delta;

                    const match = sentenceBuf.match(/^(.*?[.!?।\n])\s*([\s\S]*)$/);
                    if (match) {
                        const [, completeSentence, rest] = match;
                        enqueueSentence(completeSentence as string, true);
                        sentenceBuf = rest as string;
                    }
                }

                if (sentenceBuf.trim() && activeContextId === contextId) {
                    enqueueSentence(sentenceBuf, false);
                }

                await ttsChain;
                sendText(ws, { type: "done" });
            } catch (err) {
                console.error(err);
                sendText(ws, {
                    type: "error",
                    message: err instanceof Error ? err.message : "Unknown error",
                });
            } finally {
                if (activeContextId === contextId) activeContextId = null;
                busy = false;
                const savedWav = await wavWriter.close();
                sendText(ws, { type: "done", audioFile: savedWav } as ServerMessage);
            }
        });

        ws.on("close", () => {
            if (activeContextId) cancelVoiceReplay(activeContextId);
            activeContextId = null;
        });
    });

    return wss;
};

export default createChatSocket;