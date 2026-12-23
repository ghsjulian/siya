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
import type { ScreenCapture, VisualPlan } from "./types/desktop";

const App: React.FC = () => {
  const { isChat, toggleChat, modelStatus, setModelStatus } = useApp(); // chat, model status
  const { expression, express, stop } = useEmotion(); // Siya'r pose ar face
  const [isClosing, setClosing] = useState(false); // chat bondho howar animation cholche?
  const [manualMicOff, setManualMicOff] = useState(false); // do not auto-restart after the user stops the mic
  const [offlineRequested, setOfflineRequested] = useState(false);
  const [desktopNotice, setDesktopNotice] = useState(""); // Desktop task-er result dekhanor jonno

  const socketStopRef = React.useRef<(() => void) | null>(null);
  const muteRef = React.useRef<((value: boolean) => void) | null>(null);
  const speakTextRef = React.useRef<((text: string) => boolean) | null>(null);
  const languageRef = React.useRef<"en" | "bn" | "hi">("en");
  const visualTaskRef = React.useRef<((task: string, capture: ScreenCapture) => boolean) | null>(null);
  const visualPlanRef = React.useRef<((plan: VisualPlan) => void) | null>(null);
  const lastCaptureRef = React.useRef<ScreenCapture | null>(null);
  const visualTaskStateRef = React.useRef<{ task: string; verifying: boolean; requestId: number; attempt: number } | null>(null);
  const visualCancelledRef = React.useRef(false);
  const visualRequestIdRef = React.useRef(0);

  // Voice transcript theke desktop action bujhi.
  const handleDesktopCommand = useCallback((text: string): boolean => {
    const lower = text.trim().toLowerCase();
    const command = lower.replace(/[,.!?।]/g, " ").replace(/\s+/g, " ").trim();

    // "Stop" = current voice and automation immediately stop; mic stays on.
    if (/^(stop|cancel|থামো|বন্ধ করো|theme jao|bondho koro)$/i.test(command)) {
      muteRef.current?.(true); // Stop means silence the speaker, not the microphone.
      socketStopRef.current?.();
      return true;
    }

    // Quiet mode: mute Siya's speaker, not the microphone.
    if (/^(chup thako|chup koro|be quiet|stop talking|চুপ থাকো|চুপ করো)$/i.test(command)) {
      muteRef.current?.(true);
      socketStopRef.current?.();
      return true;
    }

    // Explicit wake phrase: acknowledge locally instead of sending it to Gemini.
    if (/^(?:siya here|hey siya|hello siya|সিয়া এখানে|হেই সিয়া|सिया यहाँ है)$/i.test(command)) {
      const wakeReply = languageRef.current === "bn"
        ? "আমি আছি। কী করতে হবে বলো?"
        : languageRef.current === "hi"
          ? "मैं यहीं हूँ। बताओ, क्या करना है?"
          : "I'm here. What would you like me to do?";
      // onUser() returns true after this callback; speak after its barge-in message.
      window.setTimeout(() => speakTextRef.current?.(wakeReply), 0);
      return true;
    }

    // Wake Siya's voice again.
    if (/^(haa ekhon kotha bolo|ha ekhon kotha bolo|haan ekhon kotha bolo|হ্যাঁ এখন কথা বলো|এখন কথা বলো|siya kotha bolo|talk siya|speak siya|unmute siya|সিয়া কথা বলো)$/i.test(command)) {
      muteRef.current?.(false);
      return false; // Let Gemini answer now that voice output is enabled again.
    }

    const action = parseAutomationCommand(text);
    const desktopCommand = parseDesktopCommand(text);
    if ((!action && !desktopCommand) || !window.siyaDesktop?.isDesktop) return false;

    // Visual request hole OS picker diye screen capture permission niye Gemini Vision-e pathai.
    if (action?.type === "visual_task") {
      const requestId = ++visualRequestIdRef.current;
      visualCancelledRef.current = false;
      visualTaskStateRef.current = { task: action.task, verifying: false, requestId, attempt: 0 };
      setDesktopNotice("Please allow Siya to view the screen in the system sharing dialog...");
      void (async () => {
        try {
          const capture = await window.siyaDesktop!.captureScreen();
          if (visualCancelledRef.current || requestId !== visualRequestIdRef.current) return;
          lastCaptureRef.current = capture;
          setDesktopNotice("Screen shared. Asking Siya to inspect the visible interface...");
          if (!visualTaskRef.current?.(action.task, capture)) {
            throw new Error("Could not send the screen image to the assistant server.");
          }
        } catch (error) {
          visualTaskStateRef.current = null;
          const message = error instanceof Error ? error.message : "Unknown screen capture error";
          setDesktopNotice("Visual task failed: " + message);
          window.setTimeout(() => setDesktopNotice(""), 9000);
        }
      })();
      return true;
    }

    setDesktopNotice("Siya is working...");
    // Execute in background; return immediately so Gemini speech is cancelled before it repeats the command.
    void (async () => {
      try {
        const result = action
          ? await window.siyaDesktop!.automate(action)
          : await window.siyaDesktop!.runTask(desktopCommand!);
        setDesktopNotice(result.message);
        // Opening a known folder starts a guided, multi-turn desktop task.
        if (desktopCommand?.type === "open_folder" && result.success) {
          const folderLabel = desktopCommand.folder.charAt(0).toUpperCase() + desktopCommand.folder.slice(1);
          const followUp = languageRef.current === "bn"
            ? `${folderLabel} ফোল্ডারটি খুলেছি। এখানে কী করতে চাও?`
            : languageRef.current === "hi"
              ? `${folderLabel} फ़ोल्डर खुल गया है। यहाँ क्या करना चाहोगे?`
              : `${folderLabel} folder opened. What would you like me to do here?`;
          speakTextRef.current?.(followUp);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown desktop error";
        setDesktopNotice("Could not complete the task: " + message);
      }
      window.setTimeout(() => setDesktopNotice(""), 7000);
    })();
    return true; // Handled locally; suppress Gemini's duplicate response.
  }, []);

  // chat khola ba bondho
  const handleChat = () => {
    if (isChat) setClosing(true); // age animation, tarpor bondho
    else toggleChat();
  };

  // bondho howar animation sesh hole asholei bondho
  const handleChatClosed = (e: React.AnimationEvent) => {
    if (!isClosing || e.target !== e.currentTarget) return; // bubble er animation baad
    setClosing(false);
    toggleChat();
  };
  const socket = useSocket({
    // server je mood pathay sei expression (lekha "" = browser voice bondho)
    onExpression: (name) => express(name, "", { keep: true }),
    onUser: (text) => handleDesktopCommand(text), // Return true when handled locally.
    onVisualPlan: (plan) => visualPlanRef.current?.(plan), // Execute Gemini Vision plan locally.
    onIdle: stop, // kotha sesh hole default pose
    onOffline: () => setOfflineRequested(true),
    onError: (message) => {
      setDesktopNotice(message);
      visualTaskStateRef.current = null;
      console.warn(message);
      express("confused", ""); // bujhte pare ni
    },
  });

  // Keep command handlers connected to the latest socket functions.
  socketStopRef.current = () => {
    visualRequestIdRef.current += 1;
    visualCancelledRef.current = true;
    visualTaskStateRef.current = null;
    socket.bargeIn(); // Stop Siya's current speech and Gemini generation.
    void window.siyaDesktop?.stopAutomation(); // Stop active mouse/keyboard task.
  };
  muteRef.current = socket.setMuted; // Mic remains active while speaker is muted.
  speakTextRef.current = socket.speakText;
  languageRef.current = socket.language;
  visualTaskRef.current = socket.sendVisualTask; // Send screenshots to remote vision model.

  // Vision plan-er prottekta action validate kore Electron engine-e sequentially chalai.
  visualPlanRef.current = (plan) => {
    void (async () => {
      try {
        const state = visualTaskStateRef.current;
        if (!state || state.requestId !== visualRequestIdRef.current || visualCancelledRef.current) return;
        if (state.verifying) {
          if (plan.complete) {
            visualTaskStateRef.current = null;
            setDesktopNotice("Verified complete: " + plan.explanation);
            speakTextRef.current?.(plan.explanation);
            window.setTimeout(() => setDesktopNotice(""), 9000);
            return;
          }

          // Bounded observe-act-verify loop: re-plan from a fresh screenshot twice.
          if (state.attempt < 2 && lastCaptureRef.current) {
            const nextState = { ...state, verifying: false, attempt: state.attempt + 1 };
            visualTaskStateRef.current = nextState;
            setDesktopNotice("Not complete yet. Re-scanning the window (" + (nextState.attempt + 1) + "/3)...");
            if (!visualTaskRef.current?.(state.task, lastCaptureRef.current)) {
              throw new Error("Could not send the updated screenshot for another attempt.");
            }
            return;
          }

          visualTaskStateRef.current = null;
          setDesktopNotice("Not fully verified: " + plan.explanation);
          speakTextRef.current?.("I could not fully verify that. " + plan.explanation);
          window.setTimeout(() => setDesktopNotice(""), 9000);
          return;
        }

        if (plan.complete) {
          visualTaskStateRef.current = null;
          setDesktopNotice("Screen scan: " + plan.explanation);
          speakTextRef.current?.(plan.explanation);
          window.setTimeout(() => setDesktopNotice(""), 9000);
          return;
        }

        if (!plan.actions.length) {
          visualTaskStateRef.current = null;
          setDesktopNotice(plan.explanation || "I could not find a safe visible action.");
          if (plan.explanation) speakTextRef.current?.(plan.explanation);
          window.setTimeout(() => setDesktopNotice(""), 9000);
          return;
        }

        setDesktopNotice(plan.explanation || "I found the requested control. Working...");
        const capture = lastCaptureRef.current;
        for (const action of plan.actions) {
          if (visualCancelledRef.current || state.requestId !== visualRequestIdRef.current) throw new Error("Stopped by the user.");
          // Gemini coordinates are based on the resized screenshot; convert them to display pixels.
          const sx = capture ? capture.screenWidth / capture.width : 1;
          const sy = capture ? capture.screenHeight / capture.height : 1;
          const scaled = action.type === "move_mouse"
            ? { ...action, x: Math.round(action.x * sx), y: Math.round(action.y * sy) }
            : action.type === "drag_mouse"
              ? { ...action, fromX: Math.round(action.fromX * sx), fromY: Math.round(action.fromY * sy), toX: Math.round(action.toX * sx), toY: Math.round(action.toY * sy) }
              : action;
          await window.siyaDesktop!.automate(scaled);
        }
        if (visualCancelledRef.current || state.requestId !== visualRequestIdRef.current) throw new Error("Stopped by the user.");

        // Take another screenshot and ask Gemini to verify the result without further actions.
        const task = state?.task || "the requested desktop task";
        const verificationCapture = await window.siyaDesktop!.captureScreen();
        if (visualCancelledRef.current || state.requestId !== visualRequestIdRef.current) throw new Error("Stopped by the user.");
        lastCaptureRef.current = verificationCapture;
        visualTaskStateRef.current = { task, verifying: true, requestId: state.requestId, attempt: state.attempt };
        if (!visualTaskRef.current?.("VERIFY_ONLY: Check whether this task is now complete: " + task, verificationCapture)) {
          throw new Error("The task ran, but its result could not be sent for visual verification.");
        }
        setDesktopNotice("Actions completed. Checking the screen...");
      } catch (error) {
        visualTaskStateRef.current = null;
        const message = error instanceof Error ? error.message : "Unknown automation error";
        setDesktopNotice("Visual automation stopped: " + message);
      }
      window.setTimeout(() => setDesktopNotice(""), 9000);
    })();
  };

  // mic: button click korle shuru hoy; turn-er majhe listening chalu thake
  const voice = useVoice({
    isSiyaTalking: socket.isTalking,
    onSpeechStart: () => { // apni bolle Siya chup kore shune
      visualRequestIdRef.current += 1;
      visualCancelledRef.current = true;
      visualTaskStateRef.current = null;
      socket.bargeIn();
      void window.siyaDesktop?.stopAutomation(); // Speaking interrupts the current desktop task too.
      express("listening", "", { keep: true });
    },
    onSpeechEnd: (wav) => {
      express("thinking", "", { keep: true }); // vabche
      if (!socket.sendVoice(wav)) stop(); // server na thakle default pose
    },
    onNoise: stop,
  });

  // test: browser console e likhun  express("dance")
  useEffect(() => {
    if (import.meta.env.DEV) {
      Object.assign(window, {
        express: (name: ExpressionName, sentence?: string) => express(name, sentence),
      });
    }
  }, [express]);

  useEffect(() => {
    if (!offlineRequested) return;
    setManualMicOff(true);
    voice.stop();
    setOfflineRequested(false);
  }, [offlineRequested, voice.stop]);

  // ready na howa porjonto loading
  const modelReady = modelStatus === "VRM READY";

  // Ask for mic permission and start listening automatically once the avatar and server are ready.
  useEffect(() => {
    if (modelReady && socket.isConnected && !voice.isOn && !manualMicOff) void voice.start();
  }, [modelReady, socket.isConnected, voice.isOn, voice.start, manualMicOff]);
  const loading = !modelReady
    ? modelStatus === "LOADING" ? "Loading Siya..." : modelStatus
    : !socket.isConnected ? "Connecting to server..." : null;

  // Speak button: mic on/off
  const toggleMic = () => {
    if (voice.isOn) {
      setManualMicOff(true);
      voice.stop();
      stop();
    } else {
      setManualMicOff(false);
      void voice.start();
    }
  };

  return (
    <main className={`app ${loading ? "" : "ready"}`}>
      {desktopNotice && (
        <div role="status" aria-live="polite" style={{
          position: "fixed", top: 18, left: "50%", transform: "translateX(-50%)",
          zIndex: 1000, maxWidth: "min(90vw, 560px)", padding: "12px 18px",
          borderRadius: 14, background: "rgba(25, 20, 45, 0.96)",
          border: "1px solid rgba(160, 120, 255, 0.65)", color: "#fff",
          boxShadow: "0 10px 35px rgba(0,0,0,.35)", fontSize: 14
        }}>{desktopNotice}</div>
      )}
      {loading && <Loader label={loading} />}
      <section className={`avatar-card ${isChat ? "active" : ""}`}>
        <div className="language-picker">
          <label htmlFor="siya-language">Siya speaks</label>
          <select id="siya-language" value={socket.language} onChange={(e) => socket.setLanguage(e.target.value as "en" | "bn" | "hi")}>
            <option value="en">English</option>
            <option value="bn">বাংলা</option>
            <option value="hi">हिन्दी</option>
          </select>
        </div>
        <Avatar
          expression={expression}
          isListening={voice.isHearing}
          onModelStatus={setModelStatus}
          smileIntensity={0.5}
          getMouth={socket.getMouth}
          enableLipSync
          enableBlinking
          enableEyeGaze
        />
        <div className="controls">
          <button
            onClick={toggleMic}
            title={voice.error ?? (voice.isOn ? "Turn mic off" : "Turn mic on")}
            aria-pressed={voice.isOn}
            type="button"
            className={`mic-btn ${voice.isOn ? "active" : ""}`}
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
            <span>{voice.isHearing ? "Hearing" : voice.isOn ? "Listening" : "Speak"}</span>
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
            onClick={handleChat}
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
        </div>
      </section>
      {isChat && (
        <section
          className={`right-section active ${isClosing ? "closing" : "opening"}`}
          onAnimationEnd={handleChatClosed}
        >
          <ChatRoom
            onClose={handleChat}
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
