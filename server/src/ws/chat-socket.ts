// SIYA WEBSOCKET SERVER
//
// Client -> Server
//   { type: "chat", text }     lekha message
//   binary                     voice (WAV file)
//   { type: "greet" }          "Namastei" bolo
//   { type: "barge_in" }       thamo
//
// Server -> Client
//   { type: "ready" }              connection hoyeche
//   { type: "user", text }         apni voice e ki bolechen
//   { type: "expression", name }   Siya'r expression
//   { type: "chunk", text }        reply er lekha, ektu ektu kore
//   { type: "sentence", text }     porer binary ta ei line er voice
//   binary                         voice (PCM 16-bit, mono, 24kHz)
//   { type: "done" }               reply sesh
//   { type: "cancelled" }          barge_in er uttor
//   { type: "error", message }     somossa

import type http from "node:http"; // server er type
import { timingSafeEqual } from "node:crypto"; // token nirapod vabe milano
import { GoogleGenAI, type Chat } from "@google/genai"; // Gemini AI
import { WebSocketServer, WebSocket } from "ws"; // WebSocket library
import env from "../configs/config.js"; // .env value
import { SYSTEM_PROMPT } from "../services/gemini.service.js"; // Siya'r personality

const WS_PATH = "/ws/assistant"; // WebSocket er thikana
const MAX_PAYLOAD = 15 * 1024 * 1024; // sobcheye boro message 15 MB
const ALLOWED_ORIGINS = new Set([ // shudhu ei website gulo connect korte parbe
    "http://localhost:5000",
    "http://127.0.0.1:5000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]);
const EXPRESSIONS = [ // app/src/emotions er nam gulo theke
    "smiling", "hello", "cute", "love", "laughing", "excited", "shy", "wink", "thinking",
    "surprised", "confused", "sad", "angry", "sleepy", "clapping", "thumbsUp", "dance", "peace",
];
const INSTRUCTION = `${SYSTEM_PROMPT}
# Output format
- Start every reply with exactly one mood tag in square brackets, chosen from: ${EXPRESSIONS.join(", ")}. Example: [cute] then the reply.
- When you reply in Bangla or Banglish, write the Bangla words in Bangla script so they are pronounced correctly.`;

const gemini = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }); // Gemini client

// client ke JSON pathano
const send = (ws: WebSocket, message: object): void => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message)); // khola thakle pathao
};

// token thik kina
const validToken = (given: string | null): boolean => {
    const a = Buffer.from(given ?? ""); // client er token
    const b = Buffer.from(env.ASSISTANT_TOKEN); // amader token
    return a.length === b.length && timingSafeEqual(a, b); // duita soman hote hobe
};

// lekha -> voice (Cartesia)
const textToSpeech = async (text: string, signal: AbortSignal): Promise<Buffer> => {
    const response = await fetch("https://api.cartesia.ai/tts/bytes", { // Cartesia ke request
        method: "POST",
        headers: {
            Authorization: `Bearer ${env.CARTESIA_API}`, // API key
            "Cartesia-Version": "2026-08-14", // API version
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            model_id: "sonic-3.6", // voice model
            transcript: text, // ja bolte hobe
            voice: { id: env.CARTESIA_VOICE_ID }, // kar golay bolbe
            language: /[\u0980-\u09FF]/.test(text) ? "bn" : "en", // Bangla okkhor thakle Bangla
            output_format: { container: "raw", encoding: "pcm_s16le", sample_rate: 24000 }, // kacha audio
        }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]), // thamale ba 45s por bondho
    });
    if (!response.ok) throw new Error(`Cartesia ${response.status}: ${await response.text()}`); // vul hole
    return Buffer.from(await response.arrayBuffer()); // audio ferot
};

// voice -> lekha (Gemini)
const speechToText = async (wav: Buffer): Promise<string> => {
    const response = await gemini.models.generateContent({
        model: env.MODEL, // .env er model
        contents: [{
            role: "user",
            parts: [
                { inlineData: { mimeType: "audio/wav", data: wav.toString("base64") } }, // apnar voice
                { text: "Write down exactly what is said, in the speaker's language. Only the words. Empty if there is no speech." },
            ],
        }],
    });
    return response.text?.trim() ?? ""; // ja shunlo
};

// Gemini theke reply niye lekha ar voice pathano
const answer = async (ws: WebSocket, chat: Chat, message: string, signal: AbortSignal) => {
    let buffer = ""; // je lekha ekhono bola hoy ni
    let tagDone = false; // mood tag pora hoyeche kina
    let queue = Promise.resolve(); // voice gulo serial e pathanor line

    const speak = (sentence: string) => {
        const text = sentence.trim(); // age-pichhe faka baad
        if (!text) return; // faka hole kichu na
        const voice = textToSpeech(text, signal); // voice toiri shuru
        voice.catch(() => { }); // error ta niche queue te dhora hobe
        queue = queue.then(async () => { // ager line er por
            const pcm = await voice; // voice er opekkha
            if (signal.aborted || ws.readyState !== WebSocket.OPEN) return; // thamano hole baad
            send(ws, { type: "sentence", text }); // age lekha
            ws.send(pcm); // tarpor voice
        });
        queue.catch(() => { }); // niche await queue te dhora hobe
    };

    const take = (text: string) => { // reply er notun ongsho
        send(ws, { type: "chunk", text }); // chat e dekhanor jonno
        buffer += text; // jomao
        let match: RegExpMatchArray | null;
        while ((match = buffer.match(/^([\s\S]*?(?:[.!?](?=\s)|।|\n))([\s\S]*)$/))) { // purno line pele
            speak(match[1]!); // bolo
            buffer = match[2]!; // baki ta rakho
        }
    };

    const readTag = () => { // shurur [cute] tag ber kora
        const match = buffer.match(/^\s*\[(\w+)\]\s*/); // tag khoja
        const name = match && EXPRESSIONS.includes(match[1]!) ? match[1]! : "smiling"; // na pele smiling
        send(ws, { type: "expression", name }); // app ke janao
        const rest = buffer.slice(match?.[0].length ?? 0); // tag bad diye baki lekha
        buffer = "";
        tagDone = true;
        if (rest) take(rest);
    };

    const stream = await chat.sendMessageStream({ message }); // Gemini ke jiggesh

    for await (const chunk of stream) { // reply ektu ektu kore ase
        if (signal.aborted || !chunk.text) continue; // thamale porbo kintu pathabo na (history thik thake)
        if (tagDone) {
            take(chunk.text);
        } else {
            buffer += chunk.text; // tag puro asha porjonto jomao
            if (buffer.includes("]") || buffer.length > 30) readTag();
        }
    }

    if (signal.aborted) return; // thamano hoyeche
    if (!tagDone) readTag(); // khub choto reply
    speak(buffer); // shesh line
    await queue; // shob voice pathano porjonto opekkha
};

const createChatSocket = (server: http.Server) => {
    const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD }); // WebSocket server

    server.on("upgrade", (req, socket, head) => { // browser WebSocket chaile
        const url = new URL(req.url ?? "/", "http://localhost"); // thikana vaga kora
        const origin = req.headers.origin; // kon website theke (Bruno te thake na)

        if (url.pathname !== WS_PATH) return socket.destroy(); // vul thikana
        if ((origin && !ALLOWED_ORIGINS.has(origin)) || !validToken(url.searchParams.get("token"))) {
            console.warn("Rejected: check ASSISTANT_TOKEN and VITE_ASSISTANT_TOKEN, origin:", origin);
            socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n"); // onumoti nei
            return socket.destroy();
        }
        wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req)); // connect
    });

    wss.on("connection", (ws) => { // notun client
        const chat = gemini.chats.create({ model: env.MODEL, config: { systemInstruction: INSTRUCTION } }); // kotha mone rakhe
        let active: AbortController | null = null; // ekhon je reply cholche

        const cancel = () => {
            active?.abort(); // thamao
            active = null;
        };

        const run = async (task: (signal: AbortSignal) => Promise<void>) => {
            cancel(); // ager kaj thamao
            const job = new AbortController(); // notun kaj er thamanor button
            active = job;
            try {
                await task(job.signal); // kaj koro
                if (!job.signal.aborted) send(ws, { type: "done" }); // sesh
            } catch (error) {
                if (job.signal.aborted) return; // thamano hole error na
                job.abort();
                console.error(error); // terminal e asol karon
                send(ws, { type: "error", message: "Reply toiri kora gelo na. Server terminal dekhun." });
            }
        };

        ws.on("message", (raw, isBinary) => { // client theke kichu elo
            if (isBinary) { // voice
                void run(async (signal) => {
                    const text = await speechToText(raw as Buffer); // lekha banao
                    if (signal.aborted) return;
                    if (!text) return send(ws, { type: "error", message: "Kichu shunte pai ni, abar bolun." });
                    send(ws, { type: "user", text }); // chat e dekhao
                    await answer(ws, chat, text, signal); // reply
                });
                return;
            }

            let msg: { type?: string; text?: unknown };
            try {
                msg = JSON.parse(raw.toString()) ?? {}; // JSON pora
            } catch {
                return send(ws, { type: "error", message: "Invalid JSON" });
            }

            if (msg.type === "barge_in") { // thamo
                cancel();
                return send(ws, { type: "cancelled" });
            }
            if (msg.type === "greet") { // shurur "Namastei"
                void run(async (signal) => {
                    const pcm = await textToSpeech("Namastei!", signal);
                    if (signal.aborted) return;
                    send(ws, { type: "expression", name: "namaste" });
                    send(ws, { type: "sentence", text: "Namastei!" });
                    ws.send(pcm);
                });
                return;
            }
            if (msg.type === "chat" && typeof msg.text === "string" && msg.text.trim()) { // lekha
                const text = msg.text.trim().slice(0, 5000); // 5000 okkhor porjonto
                void run((signal) => answer(ws, chat, text, signal));
            }
        });

        ws.on("close", cancel); // chole gele kaj bondho
        ws.on("error", (error) => console.error("WebSocket error:", error));
        send(ws, { type: "ready" }); // connect hoyeche
    });

    const heartbeat = setInterval(() => wss.clients.forEach((ws) => ws.ping()), 30000); // connection jinda rakha
    server.on("close", () => clearInterval(heartbeat)); // server bondho hole timer o bondho

    console.log(`WebSocket ready: ${WS_PATH}`);
    return wss;
};

export default createChatSocket;
