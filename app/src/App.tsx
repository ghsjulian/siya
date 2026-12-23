// React component এবং state hook import করি।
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
// Persistent WebSocket connection hook।
import useSocket from "./hooks/useSocket";
// Loading message দেখাই।
import Loader from "./components/Loader";
// Avatar-er emotion control করি।
import { useEmotion } from "./emotions";
// Avatar load status রাখি।
import useApp from "./hooks/useApp";
// Screenshot-based desktop task চালানোর hook import করি।
import useVisualAutomation from "./desktop/useVisualAutomation";

// Server-এর WebSocket address environment file থেকে নিই।
const SOCKET_URL = import.meta.env.VITE_WS_URL || "ws://localhost:3000/ws";
// Server access token environment file থেকে নিই।
const SOCKET_TOKEN = import.meta.env.VITE_ASSISTANT_TOKEN || "";

// WAV audio ke Base64 text-e convert করি।
const toBase64 = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return window.btoa(binary);
};

// Main application শুরু।
const App: React.FC = () => {
  // Chat এবং avatar state নিই।
  const { isChat, toggleChat, modelStatus, setModelStatus } = useApp();
  // Avatar emotion এবং speech control নিই।
  const { expression, express, stop, isMuted, isSpeaking, toggleMute, getMouth } =
    useEmotion();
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
  // Desktop automation-এর task state নিই।
  const computer = useVisualAutomation();

  // App চালু হলে hook একবার WebSocket connect করবে।
  const socket = useSocket({
    url: SOCKET_URL,
    token: SOCKET_TOKEN,
    onTranscript: (text) => addMessage("me", text),
    onError: (message) => setError(message),
  });

  // Chat list-এ নতুন message যোগ করি।
  function addMessage(from: "me" | "siya", text: string) {
    const message = {
      id: Date.now() + Math.random(),
      from,
      text,
      time: new Date().toLocaleTimeString(),
    };
    setMessages((old) => [...old, message]);
  }

  // Text অথবা recorded audio একই WebSocket connection দিয়ে পাঠাই।
  const sendRequest = async (data: { text?: string; audio?: string }) => {
    setError("");
    setThinking(true);
    express("thinking", "", { keep: true });

    // Text message chat-এ আগে দেখাই।
    if (data.text) addMessage("me", data.text);

    try {
      // আগের থেকে connected socket দিয়েই request পাঠাই।
      const history = messages.map((message) => ({
        role: message.from === "me" ? ("user" as const) : ("model" as const),
        text: message.text,
      }));

      const result = await socket.send({
        type: "chat",
        ...data,
        language,
        history,
      });

      // Siya-r answer chat-এ দেখাই।
      if (result.answer) {
        addMessage("siya", result.answer?.reply);
        const audioUrl = result.audioUrl
          ? new URL(result.audioUrl, SOCKET_URL)
              .toString()
              .replace(/^ws/, "http")
          : undefined;
        express("smiling", result.answer?.reply, { audioUrl });
      }
    } catch (requestError) {
      const message =
        requestError instanceof Error
          ? requestError.message
          : "Something went wrong.";
      console.error("[Siya] Conversation error:", requestError);
      setError(message);
      stop();
    } finally {
      setThinking(false);
    }
  };

  // Microphone hook-এর event handler তৈরি করি।
  const voice = useVoice({
    isSiyaTalking: () => isSpeaking,
    onSpeechStart: () => express("listening", "", { keep: true }),
    onSpeechEnd: (wav) => {
      void sendRequest({ audio: toBase64(wav) });
    },
    onNoise: stop,
  });

  // Avatar load হলে microphone auto-start করি।
  useEffect(() => {
    if (modelStatus === "VRM READY" && !voice.isOn && !manualMicOff)
      void voice.start();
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
          <select
            id="siya-language"
            value={language}
            onChange={(event) =>
              setLanguage(event.target.value as "en" | "bn" | "hi")
            }
          >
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
          <button
            onClick={toggleMicrophone}
            type="button"
            className={`mic-btn ${voice.isOn ? "active" : ""}`}
          >
            <span>
              {voice.isHearing
                ? "Hearing..."
                : voice.isOn
                  ? "Listening"
                  : "Speak"}
            </span>
          </button>
          <button onClick={toggleMute} type="button" className="mic-btn">
            <span>{isMuted ? "Unmute" : "Mute"}</span>
          </button>
          <button onClick={toggleChat} type="button" className="mic-btn">
            <span>{isChat ? "Close Chat" : "Start Chat"}</span>
          </button>
        </div>
        <p className="connection-status">
          {socket.isConnected ? "Connected" : "Connecting..."}
        </p>
        {error && <p className="error">{error}</p>}
        {voice.error && <p className="error">{voice.error}</p>}
      </section>
      {isChat && (
        <section className="right-section active">
          <ChatRoom
            onClose={toggleChat}
            computerStatus={computer.status}
            isComputerRunning={computer.isRunning}
            onStopComputer={computer.stopTask}
            onComputerTask={(task) => {
              addMessage("me", "Computer task: " + task);
              void computer.runTask(task);
            }}
            messages={messages}
            isThinking={isThinking}
            onSend={(text) => {
              void sendRequest({ text });
            }}
          />
        </section>
      )}
    </main>
  );
};

// App component export করি।
export default App;
