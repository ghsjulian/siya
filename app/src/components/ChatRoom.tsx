// React-er state এবং scroll effect import করি।
import React, { useEffect, useRef, useState } from "react";
// Chat header দেখাই।
import Header from "./Header";
// Chat panel-er CSS load করি।
import "../styles/chat-room.css";

// প্রতিটি chat message-er structure।
export interface ChatMessage {
  id: number;
  from: "me" | "siya";
  text: string;
  time: string;
}

// ChatRoom component-er props।
interface Props {
  onClose: () => void;
  messages: ChatMessage[];
  isThinking: boolean;
  onSend: (text: string) => void;
}

// Chat panel component।
const ChatRoom: React.FC<Props> = ({ onClose, messages, isThinking, onSend }) => {
  // Text input-er value রাখি।
  const [text, setText] = useState("");
  // Chat-er bottom element reference রাখি।
  const endRef = useRef<HTMLDivElement>(null);

  // নতুন message এলে নিচে scroll করি।
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, isThinking]);

  // Form submit হলে server-e text পাঠাই।
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    onSend(text.trim());
    setText("");
  };

  // Chat UI render করি।
  return (
    <>
      <Header title="Chatting With Siya" onClose={onClose} />
      <div className="chat-room">
        <div className="chat-section">
          {messages.map((message) => (
            <div key={message.id} className={`chat-bubble chat-bubble--${message.from === "me" ? "right" : "left"}`}>
              <p className="chat-text">{message.text}</p>
              <span className="chat-time">{message.time}</span>
            </div>
          ))}
          {isThinking && <div className="chat-bubble chat-bubble--left"><p className="chat-text">Thinking...</p></div>}
          <div ref={endRef} />
        </div>
        <form className="chat-input" onSubmit={handleSubmit}>
          <input
            type="text"
            placeholder="Write a message..."
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <button type="submit" title="Send">Send</button>
        </form>
      </div>
    </>
  );
};

// ChatRoom export করি।
export default ChatRoom;
