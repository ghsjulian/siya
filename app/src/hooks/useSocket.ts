// Server er sathe shob kotha-barta ei hook e hoy.
import { useCallback, useEffect, useRef, useState } from "react";
import { shapeAt, toLipSteps, totalMs, type LipStep } from "../emotions/lipSync";
import type { ExpressionName } from "../emotions";

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || "ws://localhost:3000/ws/assistant"; // server thikana
const TOKEN = import.meta.env.VITE_ASSISTANT_TOKEN ?? ""; // app/.env.local theke

export interface ChatMessage {
  id: number;
  from: "me" | "siya"; // ke bolche
  text: string;
  time: string;
}

export interface SocketHandlers {
  onExpression?: (name: ExpressionName) => void; // Siya'r mood
  onIdle?: () => void; // kotha bola sesh
  onOffline?: () => void; // Siya farewell diye mic bondho kore
  onError?: (message: string) => void; // somossa
  onUser?: (text: string) => boolean | void | Promise<boolean | void>; // true hole desktop command handled
}

interface Line {
  steps: LipStep[]; // thot er shape
  start: number; // kokhon bajbe
  end: number; // kokhon sesh
  done: boolean; // puro voice eshe geche?
}

const useSocket = (handlers: SocketHandlers = {}) => {
  const [isConnected, setConnected] = useState(false); // server connect ache?
  const [isThinking, setThinking] = useState(false); // uttor er opekkha
  const [isMuted, setMuted] = useState(false); // sound bondho?
  const [messages, setMessages] = useState<ChatMessage[]>([]); // chat er shob message
  const [language, setLanguageState] = useState<"en" | "bn" | "hi">(() => {
    const saved = localStorage.getItem("siya-language");
    return saved === "bn" || saved === "hi" ? saved : "en";
  });
  const languageRef = useRef<"en" | "bn" | "hi">(language);

  const handlersRef = useRef(handlers); // shobcheye notun handler
  useEffect(() => {
    handlersRef.current = handlers;
  });

  const wsRef = useRef<WebSocket | null>(null); // socket
  const ctxRef = useRef<AudioContext | null>(null); // audio engine
  const gainRef = useRef<GainNode | null>(null); // volume
  const mutedRef = useRef(false);
  const sourcesRef = useRef(new Set<AudioBufferSourceNode>()); // je audio gulo bajche
  const linesRef = useRef<Line[]>([]); // lip sync er timing
  const endRef = useRef(0); // porer audio kokhon shuru
  const textRef = useRef(""); // je line er voice asche
  const lineRef = useRef<Line | null>(null); // cholti line er lip timing
  const replyingRef = useRef(false); // server ekhono reply dicche?
  const replyIdRef = useRef<number | null>(null); // cholti Siya bubble
  const ignoreRef = useRef(false); // thamanor por purono data baad
  const greetedRef = useRef(false); // greeting ekbar e
  const idleReplyRef = useRef(false);
  const idleTimeoutRef = useRef<number | null>(null);

  // chat e notun message
  const addMessage = useCallback((from: ChatMessage["from"], text: string) => {
    const id = Date.now() + Math.random(); // alada id
    const time = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    setMessages((list) => [...list, { id, from, text, time }]);
    return id;
  }, []);

  // audio engine (ekbar e toiri hoy)
  const getContext = useCallback(() => {
    if (!ctxRef.current) {
      ctxRef.current = new AudioContext();
      gainRef.current = ctxRef.current.createGain();
      gainRef.current.gain.value = mutedRef.current ? 0 : 1;
      gainRef.current.connect(ctxRef.current.destination); // speaker e jora
    }
    void ctxRef.current.resume(); // browser bondho rakhle chalu
    return ctxRef.current;
  }, []);

  // shob audio thamao
  const stopAudio = useCallback(() => {
    sourcesRef.current.forEach((source) => {
      source.onended = null;
      source.stop();
    });
    sourcesRef.current.clear();
    linesRef.current = [];
    lineRef.current = null;
    endRef.current = 0;
  }, []);

  // reply ar audio duitai sesh hole janao
  const checkIdle = useCallback(() => {
    if (!replyingRef.current && !sourcesRef.current.size) handlersRef.current.onIdle?.();
  }, []);

  // server er voice bajano (PCM 16-bit, 24kHz)
  const play = useCallback((bytes: ArrayBuffer) => {
    const pcm = new Int16Array(bytes, 0, Math.floor(bytes.byteLength / 2));
    if (!pcm.length) return;

    const ctx = getContext();
    const buffer = ctx.createBuffer(1, pcm.length, 24000); // mono
    buffer.getChannelData(0).set(Float32Array.from(pcm, (v) => v / 32768)); // -1 theke 1

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gainRef.current!);

    const start = Math.max(ctx.currentTime + 0.08, endRef.current); // ager tukro'r por
    endRef.current = start + buffer.duration;
    if (!lineRef.current) { // notun line er prothom tukro
      lineRef.current = { steps: toLipSteps(textRef.current), start, end: endRef.current, done: false };
      linesRef.current = [...linesRef.current.slice(-20), lineRef.current];
    }
    lineRef.current.end = endRef.current;

    source.onended = () => {
      sourcesRef.current.delete(source);
      checkIdle();
    };
    sourcesRef.current.add(source);
    source.start(start);
  }, [getContext, checkIdle]);

  // ---------- RECEIVE: server -> app ----------
  useEffect(() => {
    let closed = false;
    let retry = 0;

    const endReply = () => {
      replyingRef.current = false;
      replyIdRef.current = null;
      setThinking(false);
    };

    const connect = () => {
      const ws = new WebSocket(`${SOCKET_URL}?token=${encodeURIComponent(TOKEN)}`);
      ws.binaryType = "arraybuffer"; // audio ArrayBuffer hisebe asbe
      wsRef.current = ws;

      ws.onopen = () => {
        ignoreRef.current = false;
        setConnected(true);
        ws.send(JSON.stringify({ type: "language", language: languageRef.current }));
        if (!greetedRef.current) {
          greetedRef.current = true;
          replyingRef.current = true;
          ws.send(JSON.stringify({ type: "greet" })); // Siya "Namastei" bolbe
        }
      };

      ws.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
        if (typeof event.data !== "string") { // voice
          if (!ignoreRef.current) play(event.data);
          return;
        }
        const msg = JSON.parse(event.data);
        if (msg.type === "cancelled") ignoreRef.current = false; // ekhon theke notun data
        if (ignoreRef.current) return;

        if (msg.type === "user") {
          addMessage("me", msg.text); // apnar voice er lekha
          Promise.resolve(handlersRef.current.onUser?.(msg.text)).then((handled) => {
            if (!handled || ws.readyState !== WebSocket.OPEN) return;
            // Desktop command handle hoye gele Gemini-r duplicate spoken reply cancel kori.
            ignoreRef.current = true;
            stopAudio();
            replyingRef.current = false;
            setThinking(false);
            ws.send(JSON.stringify({ type: "barge_in" }));
          });
        }
        if (msg.type === "expression") handlersRef.current.onExpression?.(msg.name);
        if (msg.type === "sentence") { // porer voice er lekha
          textRef.current = msg.text;
          lineRef.current = null;
        }
        if (msg.type === "sentence_end" && lineRef.current) lineRef.current.done = true;
        if (msg.type === "chunk") { // reply er lekha jora deya
          setThinking(false);
          if (replyIdRef.current === null) {
            replyIdRef.current = addMessage("siya", msg.text);
          } else {
            const id = replyIdRef.current;
            setMessages((list) => list.map((m) => (m.id === id ? { ...m, text: m.text + msg.text } : m)));
          }
        }
        if (msg.type === "done") {
          endReply();
          if (idleReplyRef.current) {
            idleReplyRef.current = false;
            if (idleTimeoutRef.current !== null) window.clearTimeout(idleTimeoutRef.current);
            idleTimeoutRef.current = window.setTimeout(() => {
              if (wsRef.current?.readyState === WebSocket.OPEN) {
                replyingRef.current = true;
                setThinking(true);
                wsRef.current.send(JSON.stringify({ type: "offline" }));
              }
            }, 10000);
          }
          checkIdle();
        }
        if (msg.type === "idle_suppressed") {
          idleReplyRef.current = false;
          endReply();
        }
        if (msg.type === "offline_done") {
          handlersRef.current.onOffline?.();
        }
        if (msg.type === "error") {
          endReply();
          handlersRef.current.onError?.(msg.message);
          addMessage("siya", msg.message);
        }
      };

      ws.onclose = () => {
        setConnected(false);
        endReply();
        if (!closed) retry = window.setTimeout(connect, 3000); // 3s por abar chesta
      };
    };
    connect();

    const unlock = () => void getContext(); // prothom click e sound chalu (browser rule)
    window.addEventListener("pointerdown", unlock, { once: true });

    return () => { // page bondho hole shob porishkar
      closed = true;
      window.clearTimeout(retry);
      if (idleTimeoutRef.current !== null) window.clearTimeout(idleTimeoutRef.current);
      window.removeEventListener("pointerdown", unlock);
      wsRef.current?.close();
      stopAudio();
    };
  }, [addMessage, checkIdle, getContext, play, stopAudio]);

  // ---------- SEND: app -> server ----------

  /** Siya ke thamano */
  const bargeIn = useCallback(() => {
    if (idleTimeoutRef.current !== null) window.clearTimeout(idleTimeoutRef.current);
    idleTimeoutRef.current = null;
    idleReplyRef.current = false;
    stopAudio();
    replyingRef.current = false;
    replyIdRef.current = null;
    setThinking(false);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      ignoreRef.current = true; // "cancelled" asha porjonto
      wsRef.current.send(JSON.stringify({ type: "barge_in" }));
    }
  }, [stopAudio]);

  // connect thakle pathanor jonno ready kora
  const prepare = () => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) {
      const message = "Not connected. Check that the server is running and the token matches.";
      handlersRef.current.onError?.(message);
      addMessage("siya", message);
      return false;
    }
    bargeIn(); // ager kotha thamao
    getContext();
    replyingRef.current = true;
    setThinking(true);
    return true;
  };

  /** Change Siya's response and voice language. */
  const setLanguage = useCallback((next: "en" | "bn" | "hi") => {
    if (next === languageRef.current) return;
    bargeIn(); // prevent the previous language response from continuing
    languageRef.current = next;
    setLanguageState(next);
    localStorage.setItem("siya-language", next);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "language", language: next }));
    }
  }, [bargeIn]);

  /** Siya gently checks in after a quiet period. */
  const sendIdleNudge = useCallback(() => {
    if (wsRef.current?.readyState !== WebSocket.OPEN || replyingRef.current) return false;
    replyingRef.current = true;
    idleReplyRef.current = true;
    setThinking(true);
    wsRef.current.send(JSON.stringify({ type: "idle" }));
    return true;
  }, []);

  /** lekha pathano */
  const sendText = (text: string) => {
    if (!text.trim() || !prepare()) return false;
    addMessage("me", text.trim()); // nijer bubble
    Promise.resolve(handlersRef.current.onUser?.(text.trim())).then((handled) => {
      if (handled) {
        bargeIn(); // Desktop action handled locally; no Gemini reply needed.
        return;
      }
      wsRef.current?.send(JSON.stringify({ type: "chat", text: text.trim() }));
    });
    return true;
  };

  /** voice (WAV) pathano */
  const sendVoice = (wav: ArrayBuffer) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN || !prepare()) return false;
    wsRef.current.send(wav);
    return true;
  };

  /** Siya'r voice ekhon bajche? */
  const isTalking = useCallback(() => sourcesRef.current.size > 0, []);

  /** Speaker sound on/off; microphone listening is not affected. */
  const setVoiceMuted = useCallback((value: boolean) => {
    mutedRef.current = value;
    setMuted(value);
    if (gainRef.current) gainRef.current.gain.value = value ? 0 : 1;
  }, []);

  const toggleMute = useCallback(() => setVoiceMuted(!mutedRef.current), [setVoiceMuted]);

  /** Avatar proti frame e eta theke thot er shape ney */
  const getMouth = useCallback(() => {
    const now = ctxRef.current?.currentTime ?? 0;
    const line = linesRef.current.find((l) => now >= l.start && now < l.end);
    if (!line) return null; // chup
    const scale = line.done ? totalMs(line.steps) / ((line.end - line.start) * 1000) : 1; // lekha ar voice er length milano
    return shapeAt(line.steps, (now - line.start) * 1000 * scale);
  }, []);

  return { isConnected, isThinking, isMuted, messages, language, setLanguage, sendIdleNudge, sendText, sendVoice, isTalking, bargeIn, toggleMute, setMuted: setVoiceMuted, getMouth };
};

export default useSocket;
