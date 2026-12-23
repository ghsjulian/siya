import React, { useCallback, useEffect, useState } from "react";
import Avatar from "./components/Avatar";
import "./styles/app-ui.css";
import "./styles/animations.css";
import useApp from "./hooks/useApp";
import ChatRoom from "./components/ChatRoom";
import useVoice from "./hooks/useVoice";
import Loader from "./components/Loader";
import { useEmotion, type ExpressionName } from "./emotions";
import useSocket from "./hooks/useSocket";
import { parseDesktopCommand } from "./desktop/command-parser";
import { parseAutomationCommand } from "./desktop/automation-parser";

const App: React.FC = () => {
  const { isChat, toggleChat, modelStatus, setModelStatus } = useApp(); // chat, model status
  const { expression, express, stop } = useEmotion(); // Siya'r pose ar face
  const [isClosing, setClosing] = useState(false); // chat bondho howar animation cholche?
  const [manualMicOff, setManualMicOff] = useState(false); // do not auto-restart after the user stops the mic
  const [offlineRequested, setOfflineRequested] = useState(false);
  const [desktopNotice, setDesktopNotice] = useState(""); // Desktop task-er result dekhanor jonno

  // Voice transcript theke command bujhe Electron automation chalai.
  const handleDesktopCommand = useCallback(async (text: string): Promise<boolean> => {
    const lower = text.trim().toLowerCase();

    // "Stop" bollei current voice/automation stop; mic chalu thakbe.
    if (/^(stop|cancel|থামো|বন্ধ করো|theme jao|bondho koro)$/i.test(lower)) {
      socketStopRef.current?.();
      return true;
    }

    // "Chup thako" = voice output mute, microphone on thakbe.
    if (/^(chup thako|chup koro|be quiet|stop talking|চুপ থাকো|চুপ করো)$/i.test(lower)) {
      muteRef.current?.(true);
      socketStopRef.current?.();
      return true;
    }
    // "Siya kotha bolo" = abar voice output on.
    if (/^(siya kotha bolo|talk siya|speak siya|unmute siya|সিয়া কথা বলো)$/i.test(lower)) {
      muteRef.current?.(false);
      return true;
    }

    const action = parseAutomationCommand(text);
    const desktopCommand = parseDesktopCommand(text);
    if ((!action && !desktopCommand) || !window.siyaDesktop?.isDesktop) return false;

    setDesktopNotice("Siya is working...");
    try {
      const result = action
        ? await window.siyaDesktop.automate(action)
        : await window.siyaDesktop.runTask(desktopCommand!);
      setDesktopNotice(result.message);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown desktop error";
      setDesktopNotice("Could not complete the task: " + message);
    }
    window.setTimeout(() => setDesktopNotice(""), 7000);
    return true; // command complete; Gemini-r duplicate answer block.
  }, []);

  const socketStopRef = React.useRef<(() => void) | null>(null);
  const muteRef = React.useRef<((value: boolean) => void) | null>(null);
