import React from "react";

const Header: React.FC<{ title: string; onClose: () => void }> = ({
  title,
  onClose,
}) => {
  return (
    <header>
      <h3>{title}</h3>
      <button onClick={onClose} title="Close Section">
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
          className="lucide lucide-circle-x preview-icon"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="m15 9-6 6" />
          <path d="m9 9 6 6" />
        </svg>
      </button>
    </header>
  );
};

export default Header;
