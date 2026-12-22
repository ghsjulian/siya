import { useState } from "react";
import Avatar from "./components/Avatar";
import { useAudioRecorder } from "./hooks/useAudioRecorder";
import type { Emotion, Status } from "./types/types";
import "./App.css";

const EMOTIONS: Emotion[] = [
  "neutral",
  "happy",
  "smiling",
  "thinking",
  "surprised",
  "sad",
  "angry",
];

export default function App() {
  const [status, setStatus] = useState<Status>("idle");
  const [emotion, setEmotion] = useState<Emotion>("happy");
  const [modelStatus, setModelStatus] = useState(
    "Loading /models/avatar.vrm...",
  );
  const [transcript, setTranscript] = useState(
    "Tap Speak and talk to animate lips & expressions.",
  );

  const {
    isRecording,
    audioUrl,
    audioBlob,
    audioLevelRef,
    errorMsg,
    startRecording,
    stopRecording,
  } = useAudioRecorder({
    onStart: () => {
      setStatus("listening");
      setEmotion("surprised");
      setTranscript("Listening...");
    },
    onStop: (blob) => {
      setStatus("processing");
      setEmotion("thinking");
      setTranscript(
        `Captured ${(blob.size / 1024).toFixed(1)} KB (${blob.type}).`,
      );
      setTimeout(() => {
        setStatus("idle");
        setEmotion("smiling");
      }, 1200);
    },
    onError: () => {
      setStatus("error");
    },
  });

  console.log("Audio Blob : ", audioBlob);

  return (
    <main className="app">
      <section className="avatar-card">
        <Avatar
          emotion={emotion}
          isListening={isRecording}
          audioLevelRef={audioLevelRef}
          onModelStatus={setModelStatus}
          smileIntensity={0.8}
          enableLipSync
          enableBlinking
          enableEyeGaze
        />

        {/* <div
          className="mood-row"
          role="group"
          aria-label="Character expressions"
        >
          {EMOTIONS.map((mood) => (
            <button
              key={mood}
              type="button"
              className={`mood-btn ${emotion === mood ? "is-active" : ""}`}
              onClick={() => setEmotion(mood)}
            >
              {mood}
            </button>
          ))}
        </div> */}
      </section>

      <section className="controls">
        <button
          type="button"
          className={`mic-btn ${isRecording ? "mic-btn--active" : ""}`}
          onClick={isRecording ? stopRecording : startRecording}
        >
          {isRecording ? "Stop Listening" : "Speak"}
        </button>

        {audioUrl && <audio controls src={audioUrl} />}

        <p className="transcript">
          {modelStatus} — {transcript}
        </p>
        {errorMsg && <p className="error">{errorMsg}</p>}
      </section>
    </main>
  );
}
