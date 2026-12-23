// React-er dorkarি hooks import করি।
import React, { useEffect, useState } from "react";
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

// Server-er address environment file theke নিই।
const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3000").replace(/\/$/, "");
// Server-er access token environment file theke নিই।
const API_TOKEN = import.meta.env.VITE_ASSISTANT_TOKEN || "";

// WAV audio ke Base64 text-e convert করি।
const toBase64 = (buffer: ArrayBuffer): string => {
  // Binary data read করার জন্য byte array বানাই।
  const bytes = new Uint8Array(buffer);
  // Base64 encoder-er input তৈরি করি।
  let binary = "";
  // Prottek byte string-e যোগ করি।
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  // Base64 string ফেরত দিই।
  return window.btoa(binary);
};

// Server-er response-er shape নির্ধারণ করি।
interface ChatResponse {
  transcript: string;
  answer: string;
  audioUrl: string;
}

// Main application শুরু।
const App: React.FC = () => {
  // Chat open state এবং avatar loading state নিই।
  const { isChat, toggleChat, modelStatus, setModelStatus } = useApp();
  // Avatar emotion এবং speech control নিই।
  const { expression, express, stop, isMuted, toggleMute, getMouth } = useEmotion();
  // Chat message list রাখি।
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // Server response আসা পর্যন্ত loading দেখাই।
  const [isThinking, setThinking] = useState(false);
  // Voice বা text request-er error দেখাই।
  const [error, setError] = useState("");
  // User কোন ভাষায় উত্তর চায় সেটি রাখি।
  const [language, setLanguage] = useState<"en" | "bn" | "hi">("en");
  // User manually microphone বন্ধ করেছে কি না রাখি।
  const [manualMicOff, setManualMicOff] = useState(false);

  // Chat list-e নতুন message যোগ করি।
  const addMessage = (from: "me" | "siya", text: string) => {
    // Message-er unique id এবং সময় তৈরি করি।
    const message = { id: Date.now() + Math.random(), from, text, time: new Date().toLocaleTimeString() };
    // পুরোনো message-er শেষে নতুন message রাখি।
    setMessages((old) => [...old, message]);
  };

  // Text অথবা recorded audio server-e পাঠাই।
  const sendRequest = async (data: { text?: string; audio?: string }) => {
    // আগের error সরিয়ে thinking শুরু করি।
    setError("");
    setThinking(true);
    express("thinking", "", { keep: true });

    // User-er text chat-e দেখাই; voice transcript server থেকে আসবে।
    if (data.text) addMessage("me", data.text);

    try {
      // সাধারণ HTTP POST request পাঠাই।
      const response = await fetch(API_URL + "/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + API_TOKEN,
        },
        body: JSON.stringify({ ...data, language, history: messages.map((message) => ({ role: message.from === "me" ? "user" : "model", text: message.text })) }),
      });

      // Server error হলে message দেখাই।
      if (!response.ok) throw new Error((await response.json()).error || "Server request failed.");

      // Server থেকে transcript, answer এবং audio URL নিই।
      const result = await response.json() as ChatResponse;

      // Voice input হলে transcript chat-এ যোগ করি।
      if (data.audio && result.transcript) addMessage("me", result.transcript);

      // User-er speech text browser console-এ log করি।
      console.log("[Siya] User said:", result.transcript || data.text);
      // AI response browser console-এ log করি।
      console.log("[Siya] AI response:", result.answer);

      // Siya-r answer chat-এ দেখাই।
      addMessage("siya", result.answer);
      // Server-er audio file-er full URL তৈরি করি।
      const audioUrl = result.audioUrl ? API_URL + result.audioUrl : undefined;
      // Avatar-er expression বদলে response speak করি।
      express("smiling", result.answer, { audioUrl });
    } catch (requestError) {
      // Error user-ke এবং browser console-এ দেখাই।
      const message = requestError instanceof Error ? requestError.message : "Something went wrong.";
      console.error("[Siya] Conversation error:", requestError);
      setError(message);
      stop();
    } finally {
      // Request শেষ হলে thinking বন্ধ করি।
      setThinking(false);
    }
  };

  // Microphone hook-এর event handler তৈরি করি।
  const voice = useVoice({
    // Voice playback চললেও microphone চালু থাকবে।
    isSiyaTalking: () => false,
    // User কথা শুরু করলে listening emotion দেখাই।
    onSpeechStart: () => express("listening", "", { keep: true }),
    // User কথা শেষ করলে WAV audio server-এ পাঠাই।
    onSpeechEnd: (wav) => { void sendRequest({ audio: toBase64(wav) }); },
    // Noise হলে আগের emotion reset করি।
    onNoise: stop,
  });

  // Avatar load হলে microphone auto-start করি।
  useEffect(() => {
    if (modelStatus === "VRM READY" && !voice.isOn && !manualMicOff) void voice.start();
  }, [modelStatus, voice.isOn, voice.start, manualMicOff]);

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
        <Avatar
          expression={expression}
          isListening={voice.isHearing}
          onModelStatus={setModelStatus}
          getMouth={getMouth}
          enableLipSync
          enableBlinking
          enableEyeGaze
        />
        <div className="controls">
          <button onClick={toggleMicrophone} type="button" className={`mic-btn ${voice.isOn ? "active" : ""}`}>
            <span>{voice.isHearing ? "Hearing..." : voice.isOn ? "Listening" : "Speak"}</span>
          </button>
          <button onClick={toggleMute} type="button" className="mic-btn">
            <span>{isMuted ? "Unmute" : "Mute"}</span>
          </button>
          <button onClick={toggleChat} type="button" className="mic-btn">
            <span>{isChat ? "Close Chat" : "Start Chat"}</span>
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        {voice.error && <p className="error">{voice.error}</p>}
      </section>
      {isChat && (
        <section className="right-section active">
          <ChatRoom
            onClose={toggleChat}
            messages={messages}
            isThinking={isThinking}
            onSend={(text) => { void sendRequest({ text }); }}
          />
        </section>
      )}
    </main>
  );
};

// App component export করি।
export default App;
