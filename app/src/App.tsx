import React, { useEffect, useMemo, useState } from "react";
import Avatar from "./components/Avatar";
import "./styles/app-ui.css";
import useApp from "./hooks/useApp";
import ChatRoom from "./components/ChatRoom";
import useRecording from "./hooks/useRecording";
import { useEmotion, type ExpressionName } from "./emotions";
import useSocket from "./hooks/useSocket";

const App: React.FC = () => {
  const [blob, setBlob] = useState<Blob | null>(null); // shesh recording
  const { isChat, toggleChat, setModelStatus } = useApp(); // chat khola/bondho
  const { expression, express, stop } = useEmotion(); // Siya'r pose ar face
  const { startSpeaking, stopSpeaking, isSpeaking, isRecording, error } =
    useRecording(); // mic

  const socket = useSocket({
    // server je mood pathay sei expression (lekha "" = browser voice bondho)
    onExpression: (name) => express(name, "", { keep: true }),
    onIdle: stop, // kotha sesh hole default pose
    onError: (message) => {
      console.warn(message);
      express("confused", ""); // bujhte pare ni
    },
  });

  // recording shonar jonno link (purono link memory theke muche jay)
  const blobUrl = useMemo(() => (blob ? URL.createObjectURL(blob) : ""), [blob]);
  useEffect(() => () => URL.revokeObjectURL(blobUrl), [blobUrl]);

  // test: browser console e likhun  express("dance")
  useEffect(() => {
    if (import.meta.env.DEV) {
      Object.assign(window, {
        express: (name: ExpressionName, sentence?: string) => express(name, sentence),
      });
    }
  }, [express]);

  // Speak button: ek click e shuru, abar click e pathano
  const handleClick = async () => {
    if (!isRecording) {
      socket.bargeIn(); // apni bolar somoy Siya chup
      stop();
      if (await startSpeaking()) express("listening", "", { keep: true });
      return;
    }
    const data = await stopSpeaking(); // recording bondho
    if (!data) return;
    setBlob(data.blob);
    express("thinking", "", { keep: true }); // vabche
    if (!(await socket.sendSpeech(data.blob))) stop(); // server e pathano
  };

  return (
    <main className="app">
      <section className={`avatar-card ${isChat && "active"}`}>
        <Avatar
          expression={expression}
          isListening={isRecording}
          onModelStatus={setModelStatus}
          smileIntensity={0.5}
          getMouth={socket.getMouth}
          enableLipSync
          enableBlinking
          enableEyeGaze
        />
        <div className="controls">
          <button
            onClick={handleClick}
            title={error ?? "Start talking with siya"}
            type="button"
            className={`mic-btn ${isRecording && "active"}`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="lucide lucide-mic-audio-lines preview-icon"
            >
              <path d="M10 3v2.341" />
              <path d="M12 17v4" />
              <path d="M14 5v.341" />
              <path d="M18 5v13" />
              <path d="M2 10v3" />
              <path d="M22 10v3" />
              <path d="M6 6v11" />
              <path d="M9 21h6" />
              <rect width="4" height="8" x="10" y="9" rx="2" />
            </svg>
            <span>{isSpeaking ? "Speaking" : "Speak"}</span>
          </button>
          <button
            onClick={socket.toggleMute}
            title={socket.isMuted ? "Unmute siya" : "Mute siya"}
            aria-pressed={socket.isMuted}
            type="button"
            className={`mic-btn ${socket.isMuted ? "active" : ""}`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="lucide lucide-volume-off preview-icon"
            >
              <path d="M16 9a5 5 0 0 1 .95 2.293" />
              <path d="M19.364 5.636a9 9 0 0 1 1.889 9.96" />
              <path d="m2 2 20 20" />
              <path d="m7 7-.587.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298V11" />
              <path d="M9.828 4.172A.686.686 0 0 1 11 4.657v.686" />
            </svg>
            <span>Mute</span>
          </button>
          <button
            title="Open Chat"
            onClick={toggleChat}
            type="button"
            className={`mic-btn ${isChat ? "active" : ""}`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="lucide lucide-messages-circle preview-icon"
            >
              <path d="M19.95 10.05a7 7 0 0 1 1.412 7.872 1 1 0 0 0-.058.787l.675 2.089a1 1 0 0 1-1.236 1.168l-2.155-.631a1 1 0 0 0-.745.06 7 7 0 0 1-7.793-1.445" />
              <path d="M2.696 12.708a1 1 0 0 0-.058-.785 7 7 0 1 1 3.518 3.473 1 1 0 0 0-.744-.061l-2.155.63a1 1 0 0 1-1.236-1.167z" />
            </svg>
            <span>Start Chat</span>
          </button>
          {blob && <audio controls src={blobUrl} />}
        </div>
      </section>
      {isChat && (
        <section className={`right-section ${isChat && "active"}`}>
          <ChatRoom
            onClose={toggleChat}
            messages={socket.messages}
            isThinking={socket.isThinking}
            onSend={socket.sendText}
          />
        </section>
      )}
    </main>
  );
};

export default App;
