import React from "react";
import Header from "./Header";
import "../styles/chat-room.css";

const ChatRoom: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return (
    <>
      <Header title="Chating With Siya" onClose={onClose} />
      <div className="chat-room">
        <div className="chat-section">
          <div className="chat-bubble chat-bubble--left">
            <p className="chat-text">
              Hey! API integration ta ki complete hoyeche?
            </p>
            <span className="chat-time">10:06 PM</span>
          </div>

          <div className="chat-bubble chat-bubble--right">
            <p className="chat-text">
              Hae, socket events test korchi. Almost done!
            </p>
            <span className="chat-time">10:07 PM</span>
          </div>
          <div className="chat-bubble chat-bubble--left">
            <p className="chat-text">
              Hey! API integration ta ki complete hoyeche?
            </p>
            <span className="chat-time">10:06 PM</span>
          </div>

          <div className="chat-bubble chat-bubble--right">
            <p className="chat-text">
              Hae, socket events test korchi. Almost done!
            </p>
            <span className="chat-time">10:07 PM</span>
          </div>
          <div className="chat-bubble chat-bubble--left">
            <p className="chat-text">
              Hey! API integration ta ki complete hoyeche?
            </p>
            <span className="chat-time">10:06 PM</span>
          </div>

          <div className="chat-bubble chat-bubble--right">
            <p className="chat-text">
              Hae, socket events test korchi. Almost done!
            </p>
            <span className="chat-time">10:07 PM</span>
          </div>
          <div className="chat-bubble chat-bubble--left">
            <p className="chat-text">
              Hey! API integration ta ki complete hoyeche?
            </p>
            <span className="chat-time">10:06 PM</span>
          </div>

          <div className="chat-bubble chat-bubble--right">
            <p className="chat-text">
              Hae, socket events test korchi. Almost done!
            </p>
            <span className="chat-time">10:07 PM</span>
          </div>
          <div className="chat-bubble chat-bubble--left">
            <p className="chat-text">
              Hey! API integration ta ki complete hoyeche?
            </p>
            <span className="chat-time">10:06 PM</span>
          </div>

          <div className="chat-bubble chat-bubble--right">
            <p className="chat-text">
              Hae, socket events test korchi. Almost done!
            </p>
            <span className="chat-time">10:07 PM</span>
          </div>
        </div>
        <div className="chat-input">
          <button>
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
          <input type="text" placeholder="Share your thoughts..." />
          <button>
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
        </div>
      </div>
    </>
  );
};

export default ChatRoom;
