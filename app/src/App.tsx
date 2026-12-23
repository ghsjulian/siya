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
import { parseCommands } from "./desktop/plan";
import type { ScreenCapture, VisualPlan } from "./types/desktop";

const MAX_ROUNDS = 8; // visual task e sobcheye beshi koto bar screen dekhe kaj korbe
const pause = (ms: number) => new Promise((done) => window.setTimeout(done, ms));

const App: React.FC = () => {
  const { isChat, toggleChat, modelStatus, setModelStatus } = useApp(); // chat, model status
  const { expression, express, stop } = useEmotion(); // Siya'r pose ar face
  const [isClosing, setClosing] = useState(false); // chat bondho howar animation cholche?
  const [manualMicOff, setManualMicOff] = useState(false); // do not auto-restart after the user stops the mic
  const [desktopNotice, setDesktopNotice] = useState(""); // Desktop task-er result dekhanor jonno

  const socketStopRef = React.useRef<(() => void) | null>(null);
  const muteRef = React.useRef<((value: boolean) => void) | null>(null);
  const speakTextRef = React.useRef<((text: string) => boolean) | null>(null);
  const languageRef = React.useRef<"en" | "bn" | "hi">("en");
  const visualTaskRef = React.useRef<((task: string, capture: ScreenCapture) => boolean) | null>(null);
  const visualPlanRef = React.useRef<((plan: VisualPlan) => void) | null>(null);
  const lastCaptureRef = React.useRef<ScreenCapture | null>(null);
  const offlineRef = React.useRef<(() => void) | null>(null);
  const visualTaskStateRef = React.useRef<{ task: string; requestId: number; round: number; done: string[] } | null>(null);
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

    const steps = parseCommands(text); // ek ba onek dhap
    if (!steps.length) return false; // sadharon golpo, Gemini uttor dibe
    if (!window.siyaDesktop?.isDesktop) {
      setDesktopNotice("Desktop control works only in the Siya desktop app (npm run dev:electron).");
      window.setTimeout(() => setDesktopNotice(""), 7000);
      return false;
    }

    const requestId = ++visualRequestIdRef.current;
    visualCancelledRef.current = false;
    const stopped = () => visualCancelledRef.current || requestId !== visualRequestIdRef.current;

    // Screen capture kore Gemini Vision-e pathai.
    const startVisual = async (task: string) => {
      visualTaskStateRef.current = { task, requestId, round: 1, done: [] };
      setDesktopNotice("Please allow Siya to view the screen in the system sharing dialog...");
      try {
        const capture = await window.siyaDesktop!.captureScreen();
        if (stopped()) return;
        lastCaptureRef.current = capture;
        setDesktopNotice("Screen shared. Looking at it...");
        if (!visualTaskRef.current?.(task, capture)) throw new Error("Could not send the screen image to the assistant server.");
      } catch (error) {
        visualTaskStateRef.current = null;
        setDesktopNotice("Visual task failed: " + (error instanceof Error ? error.message : "Unknown screen capture error"));
        window.setTimeout(() => setDesktopNotice(""), 9000);
      }
    };

    visualTaskStateRef.current = null;
    setDesktopNotice("Siya is working...");
    // Background e ekta ekta dhap; sathe sathe return kori jate Gemini command ta abar na bole.
    void (async () => {
      try {
        for (const [index, step] of steps.entries()) {
          if (index) await pause(1500); // ager window khulte dei
          if (stopped()) return;
          if (step.kind === "action" && step.action.type === "visual_task") return await startVisual(step.action.task);
          const result = step.kind === "task"
            ? await window.siyaDesktop!.runTask(step.command)
            : await window.siyaDesktop!.automate(step.action);
          setDesktopNotice(result.message);
          // Opening a known folder starts a guided, multi-turn desktop task.
          if (steps.length === 1 && step.kind === "task" && step.command.type === "open_folder" && result.success) {
            const folderLabel = step.command.folder.charAt(0).toUpperCase() + step.command.folder.slice(1);
            const followUp = languageRef.current === "bn"
              ? `${folderLabel} ফোল্ডারটি খুলেছি। এখানে কী করতে চাও?`
              : languageRef.current === "hi"
                ? `${folderLabel} फ़ोल्डर खुल गया है। यहाँ क्या करना चाहोगे?`
                : `${folderLabel} folder opened. What would you like me to do here?`;
            speakTextRef.current?.(followUp);
          }
        }
      } catch (error) {
        setDesktopNotice("Could not complete the task: " + (error instanceof Error ? error.message : "Unknown desktop error"));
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
    onOffline: () => offlineRef.current?.(),
    onError: (message) => {
      setDesktopNotice(message);
      visualTaskStateRef.current = null;
      console.warn(message);
      express("confused", ""); // bujhte pare ni
    },
  });

  // Keep command handlers connected to the latest socket functions.
  useEffect(() => {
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

    // Screen dekho -> kaj koro -> abar dekho, kaj sesh na howa porjonto.
    visualPlanRef.current = (plan) => {
      const state = visualTaskStateRef.current;
      if (!state || state.requestId !== visualRequestIdRef.current || visualCancelledRef.current) return;
      const stopped = () => visualCancelledRef.current || state.requestId !== visualRequestIdRef.current;
      const finish = (notice: string, say?: string) => {
        visualTaskStateRef.current = null;
        setDesktopNotice(notice);
        if (say) speakTextRef.current?.(say);
        window.setTimeout(() => setDesktopNotice(""), 9000);
      };

      if (plan.complete) return finish("Done: " + plan.explanation, plan.explanation);
      if (!plan.actions.length) return finish(plan.explanation || "I could not find a safe visible action.", plan.explanation);
      if (state.round > MAX_ROUNDS) return finish("Stopped after " + MAX_ROUNDS + " steps: " + plan.explanation);

      void (async () => {
        try {
          setDesktopNotice(plan.explanation || "Working...");
          const capture = lastCaptureRef.current;
          for (const action of plan.actions) {
            if (stopped()) return;
            // Gemini coordinates are based on the screenshot; convert them to display pixels.
            const sx = capture ? capture.screenWidth / capture.width : 1;
            const sy = capture ? capture.screenHeight / capture.height : 1;
            const scaled = action.type === "move_mouse"
              ? { ...action, x: Math.round(action.x * sx), y: Math.round(action.y * sy) }
              : action.type === "drag_mouse"
                ? { ...action, fromX: Math.round(action.fromX * sx), fromY: Math.round(action.fromY * sy), toX: Math.round(action.toX * sx), toY: Math.round(action.toY * sy) }
                : action;
            await window.siyaDesktop!.automate(scaled);
            await pause(250);
          }
          await pause(900); // screen update hote dei
          if (stopped()) return;
          const next = await window.siyaDesktop!.captureScreen();
          if (stopped()) return;
          lastCaptureRef.current = next;
          const done = [...state.done, plan.explanation].slice(-4);
          visualTaskStateRef.current = { ...state, round: state.round + 1, done };
          if (!visualTaskRef.current?.(`${state.task.slice(0, 600)}\nSTEPS ALREADY PERFORMED: ${done.join(" | ").slice(0, 500)}`, next)) {
            throw new Error("Could not send the new screenshot.");
          }
        } catch (error) {
          if (!stopped()) finish("Visual automation stopped: " + (error instanceof Error ? error.message : "Unknown automation error"));
        }
      })();
    };
  });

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
    offlineRef.current = () => { // farewell sesh: mic bondho
      setManualMicOff(true);
      voice.stop();
    };
  });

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
