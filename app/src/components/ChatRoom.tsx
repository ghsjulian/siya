import React, { useEffect, useRef, useState } from "react";
import Header from "./Header";
import "../styles/chat-room.css";
import type { ChatMessage } from "../hooks/useSocket";

interface Props {
  onClose: () => void; // chat bondho
  messages: ChatMessage[]; // shob message
  isThinking: boolean; // Siya vabche
  onSend: (text: string) => boolean; // message pathano
  language: "en" | "bn" | "hi";
  onLanguageChange: (language: "en" | "bn" | "hi") => void;
}

const ChatRoom: React.FC<Props> = ({ onClose, messages, isThinking, onSend, language, onLanguageChange }) => {
  const [text, setText] = useState(""); // input e ja lekha
  const endRef = useRef<HTMLDivElement>(null); // list er shesh

  // notun message ele niche scroll
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, isThinking]);

  // Enter ba send button
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault(); // page reload bondho
    if (onSend(text)) setText(""); // pathano gele input khali
  };

  return (
    <>
      <Header title="Chatting With Siya" onClose={onClose} />
      <div className="chat-language">
        <label htmlFor="chat-language">Conversation language</label>
        <select id="chat-language" value={language} onChange={(e) => onLanguageChange(e.target.value as "en" | "bn" | "hi")}>
          <option value="en">English</option>
          <option value="bn">বাংলা</option>
          <option value="hi">हिन्दी</option>
        </select>
      </div>
      <div className="chat-room">
        <div className="chat-section">
          {messages.map((m) => (
            // nijer message dane, Siya'r message baame
            <div key={m.id} className={`chat-bubble chat-bubble--${m.from === "me" ? "right" : "left"}`}>
              <p className="chat-text">{m.text}</p>
              <span className="chat-time">{m.time}</span>
            </div>
          ))}
          {isThinking && (
            <div className="chat-bubble chat-bubble--left">
              <p className="chat-text">...</p>
            </div>
          )}
          <div ref={endRef} />
        </div>
        <form className="chat-input" onSubmit={handleSubmit}>
          <button type="button">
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
              className="lucide lucide-circle-plus preview-icon"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M8 12h8" />
              <path d="M12 8v8" />
            </svg>
          </button>
          <input
            type="text"
            placeholder="Share your thoughts..."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" title="Send">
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
              className="lucide lucide-send-horizontal preview-icon"
            >
              <path d="M22 12H6" />
              <path d="M3.1 5.43a1 1 0 0 1 1.28-1.35l17 7a1 1 0 0 1 0 1.84l-17 7a1 1 0 0 1-1.28-1.35l2.5-5.28a3 3 0 0 0 0-2.58z" />
            </svg>
          </button>
        </form>
      </div>
    </>
  );
};

export default ChatRoom;
