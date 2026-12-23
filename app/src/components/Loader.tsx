import React from "react";
import "../styles/loader.css";

// model ba server ready na howa porjonto ei screen
const Loader: React.FC<{ label: string }> = ({ label }) => (
  <div className="loader" role="status">
    <div className="loader-ring" />
    <p>{label}</p>
  </div>
);

export default Loader;
