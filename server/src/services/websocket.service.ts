import {
    WebSocketServer,
    WebSocket,
    type RawData
} from "ws";

import type {
    Server,
    IncomingMessage
} from "node:http";

import { randomUUID } from "node:crypto";

import { generateAIResponse } from "./gemini.service.js";

import { generateSpeech } from "./cartesia.service.js";


// ==========================================
// TYPES
// ==========================================

interface AssistantMessage {
    type: "assistant:message";
    message: string;
}

interface SocketResponse {
    type: string;
    data?: unknown;
    message?: string;
}


// ==========================================
// CONFIGURATION
// ==========================================

const MAX_PAYLOAD = 10 * 1024;

const allowedOrigins = new Set([
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:5000", // vite port (app/vite.config.ts)
    "http://127.0.0.1:5000"
]);


// ==========================================
// ACTIVE CLIENTS
// ==========================================

const clients = new Set<WebSocket>();


// ==========================================
// GENERATION QUEUE
// ==========================================

// We use the same MP3 file for every response.
// Therefore, generation must happen sequentially.

let generationQueue: Promise<void> = Promise.resolve();


// ==========================================
// SEND SOCKET EVENT
// ==========================================

const sendEvent = (
    socket: WebSocket,
    event: SocketResponse
): void => {

    if (socket.readyState !== WebSocket.OPEN) {
        return;
    }

    socket.send(JSON.stringify(event));

};


// ==========================================
// QUEUE GENERATION
// ==========================================

const queueGeneration = (
    task: () => Promise<void>
): Promise<void> => {

    const current = generationQueue.then(task);

    generationQueue = current.catch((error) => {

        console.error(
            "Generation queue error:",
            error
        );

    });

    return current;

};


// ==========================================
// VALIDATE MESSAGE
// ==========================================

const parseMessage = (
    raw: RawData
): AssistantMessage | null => {

    try {

        const parsed = JSON.parse(raw.toString());

        if (
            !parsed ||
            parsed.type !== "assistant:message" ||
            typeof parsed.message !== "string" ||
            !parsed.message.trim() ||
            parsed.message.length > 5000
        ) {

            return null;

        }

        return {
            type: "assistant:message",
            message: parsed.message.trim()
        };

    } catch {

        return null;

    }

};


// ==========================================
// HANDLE ASSISTANT MESSAGE
// ==========================================

const handleAssistantMessage = async (
    socket: WebSocket,
    message: string
): Promise<void> => {

    const requestId = randomUUID();

    await queueGeneration(async () => {

        // Ignore disconnected clients.
        if (socket.readyState !== WebSocket.OPEN) {
            return;
        }

        try {

            // ----------------------------------
            // STEP 1: THINKING EVENT
            // ----------------------------------

            sendEvent(socket, {

                type: "assistant:thinking",

                data: {
                    requestId
                }

            });


            // ----------------------------------
            // STEP 2: GEMINI AI RESPONSE
            // ----------------------------------

            const answer = await generateAIResponse(
                message
            );

            if (!answer || !answer.trim()) {

                throw new Error(
                    "Gemini returned an empty response."
                );

            }


            // ----------------------------------
            // STEP 3: SEND TEXT RESPONSE
            // ----------------------------------

            sendEvent(socket, {

                type: "assistant:response",

                data: {
                    requestId,
                    answer
                }

            });


            // ----------------------------------
            // STEP 4: GENERATE SPEECH
            // ----------------------------------

            const audioUrl = await generateSpeech(
                answer
            );


            // ----------------------------------
            // STEP 5: SEND AUDIO URL
            // ----------------------------------

            sendEvent(socket, {

                type: "assistant:audio",

                data: {
                    requestId,
                    audioUrl
                }

            });

        } catch (error) {

            console.error(
                "Assistant generation error:",
                error
            );

            sendEvent(socket, {

                type: "assistant:error",

                data: {
                    requestId
                },

                message: "Unable to generate assistant response."

            });

        }

    });

};


// ==========================================
// VALIDATE CONNECTION ORIGIN
// ==========================================

const authorizeOrigin = (
    req: IncomingMessage
): boolean => {

    const origin = req.headers.origin;

    // Bruno may connect without an Origin header.
    // Browser clients must use an allowed Origin.

    if (!origin) {
        return true;
    }

    return allowedOrigins.has(origin);

};


// ==========================================
// INITIALIZE WEBSOCKET SERVER
// ==========================================

export const initializeWebSocket = (
    server: Server
) => {

    const wss = new WebSocketServer({

        noServer: true,

        maxPayload: MAX_PAYLOAD

    });


    // ======================================
    // HTTP UPGRADE
    // ======================================

    server.on("upgrade", (req, socket, head) => {

        let pathname: string;

        try {

            pathname = new URL(
                req.url || "/",
                `http://${req.headers.host || "localhost"}`
            ).pathname;

        } catch {

            socket.destroy();

            return;

        }


        // Validate WebSocket endpoint.
        if (pathname !== "/ws/assistant") {

            socket.destroy();

            return;

        }


        // Validate Origin.
        if (!authorizeOrigin(req)) {

            socket.write(
                "HTTP/1.1 403 Forbidden\r\n\r\n"
            );

            socket.destroy();

            return;

        }


        // Upgrade HTTP connection to WebSocket.
        wss.handleUpgrade(
            req,
            socket,
            head,
            (ws) => {

                wss.emit(
                    "connection",
                    ws,
                    req
                );

            }
        );

    });


    // ======================================
    // CONNECTION EVENT
    // ======================================

    wss.on("connection", (socket) => {

        console.log(
            "Assistant client connected."
        );

        clients.add(socket);


        // ==================================
        // MESSAGE EVENT
        // ==================================

        socket.on("message", (raw) => {

            const parsed = parseMessage(raw);

            if (!parsed) {

                sendEvent(socket, {

                    type: "assistant:error",

                    message: "Invalid message format."

                });

                return;

            }


            // Handle AI request.
            void handleAssistantMessage(
                socket,
                parsed.message
            );

        });


        // ==================================
        // DISCONNECT EVENT
        // ==================================

        socket.on("close", () => {

            clients.delete(socket);

            console.log(
                "Assistant client disconnected."
            );

        });


        // ==================================
        // ERROR EVENT
        // ==================================

        socket.on("error", (error) => {

            console.error(
                "WebSocket error:",
                error
            );

        });


        // ==================================
        // WELCOME EVENT
        // ==================================

        sendEvent(socket, {

            type: "assistant:connected",

            data: {

                message: "Voice assistant connected."

            }

        });

    });


    // ======================================
    // HEARTBEAT
    // ======================================

    const heartbeat = setInterval(() => {

        for (const client of clients) {

            if (client.readyState === WebSocket.OPEN) {

                client.ping();

            }

        }

    }, 30000);


    // Cleanup.
    wss.on("close", () => {

        clearInterval(heartbeat);

        clients.clear();

    });


    console.log(
        "WebSocket initialized: /ws/assistant"
    );


    return wss;

};