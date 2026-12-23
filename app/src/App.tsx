// React hooks import করি।
import React, { useEffect, useRef, useState } from "react";
// Siya-r 3D avatar দেখাই।
import Avatar from "./components/Avatar";
// App-er design load করি।
import "./styles/app-ui.css";
import "./styles/animations.css";
// Chat panel দেখাই।
import ChatRoom, { type ChatMessage } from "./components/ChatRoom";
// Microphone theke voice record করি।
import useVoice from "./hooks/useVoice";
// Loading message দেখাই।
import Loader from "./components/Loader";
// Avatar-er emotion control করি।
import { useEmotion } from "./emotions";
// Avatar load status রাখি।
import useApp from "./hooks/useApp";

// WebSocket server-er address environment file theke নিই।
const SOCKET_URL = import.meta.env.VITE_WS_URL || "ws://localhost:3000/ws";
// Server-er access token environment file theke নিই।
const SOCKET_TOKEN = import.meta.env.VITE_ASSISTANT_TOKEN || "";

// WAV audio ke Base64 text-e convert করি।
const toBase64 = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return window.btoa(binary);
};

// Server theke আসা response-এর shape।
interface SocketResponse {
  transcript?: string;
  answer?: string;
  audioUrl?: string;
  error?: string;
}

// WebSocket message handler-এর type।
type PendingRequest = {
  resolve: (result: SocketResponse) => void;
  reject: (error: Error) => void;
};

// Main application শুরু।
const App: React.FC = () => {
  // Chat এবং avatar state নিই।
  const { isChat, toggleChat, modelStatus, setModelStatus } = useApp();
  // Avatar emotion এবং speech control নিই।
  const { expression, express, stop, isMuted, toggleMute, getMouth } = useEmotion();
  // Chat message list রাখি।
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // Server response আসা পর্যন্ত loading দেখাই।
  const [isThinking, setThinking] = useState(false);
  // Voice বা text request-এর error দেখাই।
  const [error, setError] = useState("");
  // User কোন ভাষায় উত্তর চায় সেটি রাখি।
  const [language, setLanguage] = useState<"en" | "bn" | "hi">("en");
  // User manually microphone বন্ধ করেছে কি না রাখি।
  const [manualMicOff, setManualMicOff] = useState(false);
  // WebSocket connection এবং request state রাখি।
  const socketRef = useRef<WebSocket | null>(null);
  const readyRef = useRef<Promise<WebSocket> | null>(null);
  const pendingRef = useRef<PendingRequest | null>(null);

  // Server-এর সঙ্গে WebSocket connection তৈরি করি।
  const connectSocket = (): Promise<WebSocket> => {
    if (socketRef.current?.readyState === WebSocket.OPEN) return Promise.resolve(socketRef.current);
    if (readyRef.current) return readyRef.current;

    readyRef.current = new Promise((resolve, reject) => {
      const socket = new WebSocket(SOCKET_URL);
      socketRef.current = socket;

      socket.onopen = () => {
        // Connection হলে token পাঠিয়ে পরিচয় যাচাই করি।
        socket.send(JSON.stringify({ type: "auth", token: SOCKET_TOKEN }));
      };

      socket.onmessage = (event) => {
        const data = JSON.parse(event.data as string) as SocketResponse & { type: string };

        if (data.type === "ready") {
          resolve(socket);
          return;
        }

        if (data.type === "transcript") {
          // Server থেকে পাওয়া transcript chat-এ দেখাই।
          if (data.transcript) {
            console.log("[Siya] User said:", data.transcript);
            addMessage("me", data.transcript);
          }
          return;
        }

        if (data.type === "response") {
          // AI response browser console-এ log করি।
          console.log("[Siya] AI response:", data.answer);
          pendingRef.current?.resolve(data);
          pendingRef.current = null;
          return;
        }

        if (data.type === "error") {
          const message = data.error || "WebSocket request failed.";
          if (pendingRef.current) {
            pendingRef.current.reject(new Error(message));
            pendingRef.current = null;
          } else {
            setError(message);
          }
          if (message === "Unauthorized request.") socket.close();
        }
      };

      socket.onerror = () => {
        const message = new Error("Could not connect to Siya server.");
        reject(message);
        pendingRef.current?.reject(message);
        pendingRef.current = null;
      };

      socket.onclose = () => {
        socketRef.current = null;
        readyRef.current = null;
        const message = new Error("Connection closed. Please try again.");
        reject(message);
        pendingRef.current?.reject(message);
        pendingRef.current = null;
      };
    });

    return readyRef.current;
  };

  // Chat list-এ নতুন message যোগ করি।
  const addMessage = (from: "me" | "siya", text: string) => {
    const message = { id: Date.now() + Math.random(), from, text, time: new Date().toLocaleTimeString() };
    setMessages((old) => [...old, message]);
  };

  // Text অথবা recorded audio WebSocket দিয়ে server-এ পাঠাই।
  const sendRequest = async (data: { text?: string; audio?: string }) => {
    setError("");
    setThinking(true);
    express("thinking", "", { keep: true });

    // Text message chat-এ আগে দেখাই।
    if (data.text) addMessage("me", data.text);

    try {
      const socket = await connectSocket();
      const history = messages.map((message) => ({
        role: message.from === "me" ? "user" : "model",
        text: message.text,
      }));

      // Server-এর response-এর জন্য অপেক্ষা করি।
      const result = await new Promise<SocketResponse>((resolve, reject) => {
        pendingRef.current = { resolve, reject };
        socket.send(JSON.stringify({ type: "chat", ...data, language, history }));
      });

      // Siya-r answer chat-এ দেখাই।
      if (result.answer) {
        addMessage("siya", result.answer);
        const audioUrl = result.audioUrl ? new URL(result.audioUrl, SOCKET_URL).toString().replace(/^ws/, "http") : undefined;
        express("smiling", result.answer, { audioUrl });
      }
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Something went wrong.";
      console.error("[Siya] Conversation error:", requestError);
      setError(message);
      stop();
    } finally {
      setThinking(false);
    }
  };

  // Microphone hook-এর event handler তৈরি করি।
  const voice = useVoice({
    isSiyaTalking: () => false,
    onSpeechStart: () => express("listening", "", { keep: true }),
    onSpeechEnd: (wav) => { void sendRequest({ audio: toBase64(wav) }); },
    onNoise: stop,
  });

  // Avatar load হলে microphone auto-start করি।
  useEffect(() => {
    if (modelStatus === "VRM READY" && !voice.isOn && !manualMicOff) void voice.start();
  }, [modelStatus, voice.isOn, voice.start, manualMicOff]);

  // App বন্ধ হলে WebSocket connection বন্ধ করি।
  useEffect(() => () => socketRef.current?.close(), []);

  // Microphone button চাপলে চালু বা বন্ধ করি।
  const toggleMicrophone = () => {
    if (voice.isOn) {
      setManualMicOff(true);
      voice.stop();
      stop();
    } else {
      setManualMicOff(false);
      void voice.start();
    }
  };

  // Avatar load না হলে loading label দেখাই।
  const loading = modelStatus !== "VRM READY" ? "Loading Siya..." : null;

  // Main UI render করি।
  return (
    <main className="app">
      {loading && <Loader label={loading} />}
      <section className={`avatar-card ${isChat ? "active" : ""}`}>
        <div className="language-picker">
          <label htmlFor="siya-language">Siya speaks</label>
          <select id="siya-language" value={language} onChange={(event) => setLanguage(event.target.value as "en" | "bn" | "hi")}>
            <option value="en">English</option>
            <option value="bn">বাংলা</option>
            <option value="hi">हिन्दी</option>
          </select>
        </div>
        <Avatar expression={expression} isListening={voice.isHearing} onModelStatus={setModelStatus} getMouth={getMouth} enableLipSync enableBlinking enableEyeGaze />
        <div className="controls">
          <button onClick={toggleMicrophone} type="button" className={`mic-btn ${voice.isOn ? "active" : ""}`}>
            <span>{voice.isHearing ? "Hearing..." : voice.isOn ? "Listening" : "Speak"}</span>
          </button>
          <button onClick={toggleMute} type="button" className="mic-btn"><span>{isMuted ? "Unmute" : "Mute"}</span></button>
          <button onClick={toggleChat} type="button" className="mic-btn"><span>{isChat ? "Close Chat" : "Start Chat"}</span></button>
        </div>
        {error && <p className="error">{error}</p>}
        {voice.error && <p className="error">{voice.error}</p>}
      </section>
      {isChat && (
        <section className="right-section active">
          <ChatRoom onClose={toggleChat} messages={messages} isThinking={isThinking} onSend={(text) => { void sendRequest({ text }); }} />
        </section>
      )}
    </main>
  );
};

// App component export করি।
export default App;
