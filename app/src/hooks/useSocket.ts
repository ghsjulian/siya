// app/src/hooks/useSocket.ts
//
// app/.env.local e:  VITE_ASSISTANT_TOKEN=<server er ASSISTANT_TOKEN>
//
// Use:
//   const socket = useSocket({
//     onSentence: (text) => console.log("Siya:", text),
//     onDone: () => console.log("done"),
//     onError: (message) => console.warn(message),
//   });
//   socket.sendText("hello");          // text pathano
//   socket.sendSpeech(data.blob);      // stopSpeaking() er audio pathano
//   socket.bargeIn();                  // Siya ke thamano
//   <Avatar getMouth={socket.getMouth} ... />   // lips match
//
// Note: browser e page a ekbar click na korle sound bajbe na.
import { useCallback, useEffect, useRef, useState } from "react";
import { shapeAt, toLipSteps, totalMs, type LipStep } from "../emotions/lipSync";

const SOCKET_URL = import.meta.env.SOCKET_URL || "ws://localhost:3000/ws/assistant";
const SAMPLE_RATE = 24000;

export interface SocketHandlers {
    onChunk?: (text: string) => void; // reply text, ektu ektu kore
    onSentence?: (text: string) => void; // ei line ta ekhon bola hobe
    onDone?: (audioFile?: string) => void; // server er kaj sesh (voice tokhono bajte pare)
    onError?: (message: string) => void;
}

interface Line {
    steps: LipStep[];
    start: number; // AudioContext time
    duration: number; // seconds
}

const useSocket = (handlers: SocketHandlers = {}) => {
    const [isConnected, setConnected] = useState(false);
    const [isPlaying, setPlaying] = useState(false);
    const [isMuted, setMuted] = useState(false);

    const handlersRef = useRef(handlers);
    useEffect(() => {
        handlersRef.current = handlers;
    });

    const wsRef = useRef<WebSocket | null>(null);
    const ctxRef = useRef<AudioContext | null>(null);
    const gainRef = useRef<GainNode | null>(null);
    const mutedRef = useRef(false);
    const sourcesRef = useRef(new Set<AudioBufferSourceNode>());
    const linesRef = useRef<Line[]>([]);
    const endRef = useRef(0); // porer audio kokhon shuru hobe
    const textRef = useRef(""); // je sentence er audio asche
    const ignoreRef = useRef(false); // barge_in er porer purono data baad

    const getContext = useCallback(() => {
        if (!ctxRef.current) {
            const ctx = new AudioContext();
            const gain = ctx.createGain();
            gain.gain.value = mutedRef.current ? 0 : 1;
            gain.connect(ctx.destination);
            ctxRef.current = ctx;
            gainRef.current = gain;
        }
        void ctxRef.current.resume();
        return ctxRef.current;
    }, []);

    const stopAudio = useCallback(() => {
        sourcesRef.current.forEach((source) => {
            source.onended = null;
            source.stop();
        });
        sourcesRef.current.clear();
        linesRef.current = [];
        endRef.current = 0;
        setPlaying(false);
    }, []);

    // Server theke asha PCM bajano
    const play = useCallback(
        (bytes: ArrayBuffer) => {
            const pcm = new Int16Array(bytes, 0, Math.floor(bytes.byteLength / 2));
            if (!pcm.length) return;

            const ctx = getContext();
            const buffer = ctx.createBuffer(1, pcm.length, SAMPLE_RATE);
            const channel = buffer.getChannelData(0);
            for (let i = 0; i < pcm.length; i++) channel[i] = pcm[i]! / 32768;

            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.connect(gainRef.current!);

            const start = Math.max(ctx.currentTime + 0.05, endRef.current);
            endRef.current = start + buffer.duration;
            linesRef.current.push({ steps: toLipSteps(textRef.current), start, duration: buffer.duration });

            source.onended = () => {
                sourcesRef.current.delete(source);
                if (!sourcesRef.current.size) setPlaying(false);
            };
            sourcesRef.current.add(source);
            source.start(start);
            setPlaying(true);
        },
        [getContext],
    );

    useEffect(() => {
        let closed = false;
        let retry = 0;

        const connect = () => {
            const token = encodeURIComponent(import.meta.env.VITE_ASSISTANT_TOKEN ?? "");
            const ws = new WebSocket(`${SOCKET_URL}?token=${token}`);
            ws.binaryType = "arraybuffer";
            wsRef.current = ws;

            ws.onopen = () => {
                ignoreRef.current = false;
                setConnected(true);
            };

            // ---------- RECEIVE (server -> app) ----------
            ws.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
                if (typeof event.data !== "string") {
                    if (!ignoreRef.current) play(event.data); // voice
                    return;
                }
                const msg = JSON.parse(event.data);
                if (msg.type === "cancelled") ignoreRef.current = false;
                if (ignoreRef.current) return;

                if (msg.type === "chunk") handlersRef.current.onChunk?.(msg.text);
                if (msg.type === "sentence") {
                    textRef.current = msg.text;
                    handlersRef.current.onSentence?.(msg.text);
                }
                if (msg.type === "done") handlersRef.current.onDone?.(msg.audioFile);
                if (msg.type === "error") handlersRef.current.onError?.(msg.message);
            };

            ws.onclose = () => {
                setConnected(false);
                if (!closed) retry = window.setTimeout(connect, 3000); // abar connect
            };
        };
        connect();

        // prothom click e audio chalu kora (browser rule)
        const unlock = () => void getContext();
        window.addEventListener("pointerdown", unlock, { once: true });

        return () => {
            closed = true;
            window.clearTimeout(retry);
            window.removeEventListener("pointerdown", unlock);
            wsRef.current?.close();
            stopAudio();
        };
    }, [play, stopAudio, getContext]);

    // ---------- SEND (app -> server) ----------
    const openSocket = () => {
        const ws = wsRef.current;
        if (ws?.readyState === WebSocket.OPEN) return ws;
        handlersRef.current.onError?.("Server is not connected");
        return null;
    };

    /** Siya'r kotha thamano. */
    const bargeIn = useCallback(() => {
        stopAudio();
        ignoreRef.current = true;
        if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: "barge_in" }));
        }
    }, [stopAudio]);

    // notun message pathanor age ager reply thamay
    const sendAfterBarge = (task: (ws: WebSocket) => void) => {
        const ws = openSocket();
        if (!ws) return false;
        bargeIn(); // "cancelled" asha porjonto purono data ignore hoy
        getContext();
        task(ws);
        return true;
    };

    const sendText = (text: string) =>
        sendAfterBarge((ws) => ws.send(JSON.stringify({ type: "chat", text })));

    const sendSpeech = (blob: Blob) =>
        sendAfterBarge((ws) => {
            ws.send(JSON.stringify({ type: "speech", mimeType: blob.type })); // info
            ws.send(blob); // audio
        });

    const toggleMute = useCallback(() => {
        const muted = !mutedRef.current;
        mutedRef.current = muted;
        setMuted(muted);
        if (gainRef.current) gainRef.current.gain.value = muted ? 0 : 1;
    }, []);

    /** Avatar er getMouth prop e din. */
    const getMouth = useCallback(() => {
        const ctx = ctxRef.current;
        if (!ctx) return null;
        const now = ctx.currentTime;
        const line = linesRef.current.find((l) => now >= l.start && now < l.start + l.duration);
        if (!line) return null;
        const scale = totalMs(line.steps) / (line.duration * 1000);
        return shapeAt(line.steps, (now - line.start) * 1000 * scale);
    }, []);

    return { isConnected, isPlaying, isMuted, sendText, sendSpeech, bargeIn, toggleMute, getMouth };
};

export default useSocket;