// React lifecycle এবং connection state ব্যবহার করি।
import { useCallback, useEffect, useRef, useState } from "react";
import { getPlatform } from "../helper/detect-enviroment";

// Client device-এর ধরন।
export type DeviceType = "web" | "linux" | "electron" | "android" | "ios" | "windows";

// Server-এ পাঠানো chat data।
type ChatRequest = {
  type: "chat";
  text?: string;
  audio?: string;
  language: "en" | "bn" | "hi";
  history: { role: "user" | "model"; text: string }[];
};

export interface AIResponse {
  intent: "chat" | "open_app" | "system_control" | "run_command" | "search_web";
  action: string | null;
  reply: string;
  needsConfirmation: boolean;
}
// Server থেকে পাওয়া response।
export interface SocketResponse {
  transcript?: string;
  answer?: AIResponse;
  audioUrl?: string;
  error?: string;
}

// Hook-এর configuration।
interface UseSocketOptions {
  url: string;
  token: string;
  onTranscript?: (text: string) => void;
  onError?: (message: string) => void;
}


// একই WebSocket connection পুরো component lifetime-এ ব্যবহার করি।
const useSocket = ({ url, token, onTranscript, onError }: UseSocketOptions) => {
  const [isConnected, setConnected] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);
  const readyRef = useRef<Promise<void> | null>(null);
  const resolveReadyRef = useRef<(() => void) | null>(null);
  const rejectReadyRef = useRef<((error: Error) => void) | null>(null);
  const pendingRef = useRef<{
    resolve: (response: SocketResponse) => void;
    reject: (error: Error) => void;
  } | null>(null);
  const callbacksRef = useRef({ onTranscript, onError });
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(false);
  const retryRef = useRef(1000);

  // Callback update হলে socket নতুন করে connect করি না।
  useEffect(() => {
    callbacksRef.current = { onTranscript, onError };
  }, [onTranscript, onError]);

  // Server-এর সঙ্গে connection তৈরি করি।
  const connect = useCallback(() => {
    if (!mountedRef.current) return;
    if (socketRef.current?.readyState === WebSocket.OPEN) return;
    if (socketRef.current?.readyState === WebSocket.CONNECTING) return;

    const socket = new WebSocket(url);
    socketRef.current = socket;

    // Connection open হলে একবার authentication পাঠাই।
    socket.onopen = () => {
      socket.send(JSON.stringify({
        type: "auth",
        token,
        device: getPlatform()
      }));
    };

    // Server-এর message handle করি।
    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data as string) as SocketResponse & { type: string };

        if (data.type === "ready") {
          retryRef.current = 1000;
          setConnected(true);
          resolveReadyRef.current?.();
          resolveReadyRef.current = null;
          rejectReadyRef.current = null;
          return;
        }

        if (data.type === "transcript" && data.transcript) {
          console.log("[Siya] User said:", data.transcript);
          callbacksRef.current.onTranscript?.(data.transcript);
          return;
        }

        if (data.type === "response") {
          console.log("[Siya] AI response:", data.answer);
          pendingRef.current?.resolve(data);
          pendingRef.current = null;
          return;
        }

        if (data.type === "error") {
          const message = data.error || "WebSocket request failed.";
          pendingRef.current?.reject(new Error(message));
          pendingRef.current = null;
          callbacksRef.current.onError?.(message);
          if (message === "Unauthorized request.") socket.close();
        }
      } catch (error) {
        console.error("[Siya] Invalid server message:", error);
      }
    };

    // Connection error handle করি।
    socket.onerror = () => {
      const error = new Error("Could not connect to Siya server.");
      rejectReadyRef.current?.(error);
      rejectReadyRef.current = null;
      pendingRef.current?.reject(error);
      pendingRef.current = null;
      callbacksRef.current.onError?.(error.message);
    };

    // Connection বন্ধ হলে clean করে reconnect schedule করি।
    socket.onclose = () => {
      if (socketRef.current === socket) socketRef.current = null;
      setConnected(false);

      const error = new Error("Siya server connection closed.");
      rejectReadyRef.current?.(error);
      rejectReadyRef.current = null;
      pendingRef.current?.reject(error);
      pendingRef.current = null;

      if (mountedRef.current) {
        // পরের reconnect-এর জন্য নতুন ready promise তৈরি করি।
        readyRef.current = new Promise<void>((resolve, reject) => {
          resolveReadyRef.current = resolve;
          rejectReadyRef.current = reject;
        });
        void readyRef.current.catch(() => { });
        reconnectTimerRef.current = setTimeout(() => {
          connect();
          retryRef.current = Math.min(retryRef.current * 2, 15000);
        }, retryRef.current);
      }
    };
  }, [url, token]);

  // Component mount হলে একবার connect করি, unmount হলে close করি।
  useEffect(() => {
    mountedRef.current = true;
    readyRef.current = new Promise<void>((resolve, reject) => {
      resolveReadyRef.current = resolve;
      rejectReadyRef.current = reject;
    });
    // Connection failure handle করার promise rejection background-এ catch করি।
    void readyRef.current.catch(() => { });
    connect();

    return () => {
      mountedRef.current = false;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      pendingRef.current?.reject(new Error("Siya connection closed."));
      pendingRef.current = null;
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [connect]);

  // একই connected socket দিয়ে message পাঠাই; নতুন socket তৈরি করি না।
  const send = useCallback(async (data: ChatRequest): Promise<SocketResponse> => {
    if (pendingRef.current) {
      throw new Error("Please wait for Siya's current response.");
    }

    let socket = socketRef.current;

    // প্রথম connection এখনো ready না হলে সেটির জন্য অপেক্ষা করি।
    if (!socket || socket.readyState !== WebSocket.OPEN || !isConnected) {
      if (!readyRef.current) {
        readyRef.current = new Promise<void>((resolve, reject) => {
          resolveReadyRef.current = resolve;
          rejectReadyRef.current = reject;
        });
      }
      await readyRef.current;
      socket = socketRef.current;
    }

    if (!socket || socket.readyState !== WebSocket.OPEN) {
      throw new Error("Siya is not connected. Please try again.");
    }

    return new Promise<SocketResponse>((resolve, reject) => {
      pendingRef.current = { resolve, reject };

      try {
        socket!.send(JSON.stringify(data));
      } catch (error) {
        pendingRef.current = null;
        reject(error instanceof Error ? error : new Error("Could not send message to Siya."));
      }
    });
  }, [isConnected]);

  return { send, isConnected };
};

export default useSocket;
