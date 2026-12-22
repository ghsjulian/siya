import { useCallback, useEffect, useRef, useState } from "react";

export interface SpeechData {
    blob: Blob;
    mimeType: string;
    size: number; // bytes
    startedAt: string; // ISO time
    durationMs: number;
    spokeMs: number; // how long a voice was detected
    levels: { t: number; level: number; speaking: boolean }[]; // every 100 ms
}

export interface SpeechRecorderOptions {
    /** Live audio pieces, for streaming to the backend. */
    onChunk?: (chunk: Blob, mimeType: string) => void;
    /** Final data, after recording stops. */
    onStop?: (data: SpeechData) => void;
    chunkMs?: number;
    /** Volume (0..1) above which it counts as speaking. */
    threshold?: number;
    /** Silence needed before isSpeaking turns false. */
    silenceMs?: number;
}

interface Session {
    cancelled: boolean;
    ctx: AudioContext;
    stream?: MediaStream;
    recorder?: MediaRecorder;
    timer?: number;
    done?: Promise<SpeechData>;
}

// First one the browser supports. Safari / iOS use mp4.
const MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
const TICK = 100;

const release = (s: Session) => {
    window.clearInterval(s.timer);
    s.stream?.getTracks().forEach((track) => track.stop()); // turns the mic off
    if (s.ctx.state !== "closed") void s.ctx.close();
};

const useRecording = (options: SpeechRecorderOptions = {}) => {
    const [isRecording, setRecording] = useState(false);
    const [isSpeaking, setSpeaking] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const optionsRef = useRef(options);
    optionsRef.current = options;

    const sessionRef = useRef<Session | null>(null);
    const levelRef = useRef(0);

    const reset = () => {
        levelRef.current = 0;
        setRecording(false);
        setSpeaking(false);
    };

    /** Call from a click or tap (iOS requires it). */
    const startSpeaking = useCallback(async (): Promise<boolean> => {
        if (sessionRef.current) return false; // already running
        setError(null);

        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
            setError("Recording is not supported here. Use HTTPS or localhost and an updated browser.");
            return false;
        }

        let session: Session | null = null;
        try {
            // Created before any await, so iOS treats it as part of the tap.
            const Ctx: typeof AudioContext =
                window.AudioContext ?? (window as any).webkitAudioContext;
            const s: Session = { cancelled: false, ctx: new Ctx() };
            session = sessionRef.current = s;
            void s.ctx.resume();

            const stream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            });
            s.stream = stream;

            if (s.cancelled) {
                release(s); // stopped while the permission popup was open
                return false;
            }

            const analyser = s.ctx.createAnalyser();
            analyser.fftSize = 1024;
            s.ctx.createMediaStreamSource(stream).connect(analyser);
            const samples = new Uint8Array(analyser.fftSize);

            const supported = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
            const recorder = new MediaRecorder(stream, supported ? { mimeType: supported } : undefined);
            s.recorder = recorder;

            const chunks: Blob[] = [];
            const levels: SpeechData["levels"] = [];
            const start = Date.now();
            let spokeMs = 0;
            let lastVoice = 0;

            recorder.ondataavailable = (e) => {
                if (!e.data.size) return;
                chunks.push(e.data);
                optionsRef.current.onChunk?.(e.data, recorder.mimeType || e.data.type);
            };

            s.done = new Promise<SpeechData>((resolve) => {
                recorder.onstop = () => {
                    release(s);
                    if (sessionRef.current === s) {
                        sessionRef.current = null;
                        reset();
                    }
                    const mimeType = recorder.mimeType || chunks[0]?.type || "";
                    const blob = new Blob(chunks, { type: mimeType });
                    const data: SpeechData = {
                        blob,
                        mimeType,
                        size: blob.size,
                        startedAt: new Date(start).toISOString(),
                        durationMs: Date.now() - start,
                        spokeMs,
                        levels,
                    };
                    console.log("[speech] data:", data);
                    optionsRef.current.onStop?.(data);
                    resolve(data);
                };
            });

            recorder.start(optionsRef.current.chunkMs ?? 500);
            setRecording(true);

            // Voice detection
            s.timer = window.setInterval(() => {
                analyser.getByteTimeDomainData(samples);
                let sum = 0;
                for (let i = 0; i < samples.length; i++) {
                    const v = (samples[i] - 128) / 128;
                    sum += v * v;
                }
                const level = Math.sqrt(sum / samples.length);
                const { threshold = 0.02, silenceMs = 600 } = optionsRef.current;

                const now = Date.now();
                if (level > threshold) lastVoice = now;
                const speaking = lastVoice > 0 && now - lastVoice < silenceMs;
                if (speaking) spokeMs += TICK;

                levelRef.current = level;
                levels.push({ t: now - start, level: Number(level.toFixed(3)), speaking });
                setSpeaking(speaking);
            }, TICK);

            return true;
        } catch (err) {
            if (session) {
                release(session);
                if (sessionRef.current === session) sessionRef.current = null;
            }
            reset();
            console.error("[speech] start failed:", err);
            setError(err instanceof Error ? `${err.name}: ${err.message}` : "Could not start recording");
            return false;
        }
    }, []);

    const stopSpeaking = useCallback(async (): Promise<SpeechData | null> => {
        const s = sessionRef.current;
        if (!s) return null;

        if (!s.recorder) {
            s.cancelled = true; // still waiting for permission
            sessionRef.current = null;
            release(s);
            return null;
        }
        if (s.recorder.state !== "inactive") s.recorder.stop();
        return s.done ?? null;
    }, []);

    // Turn the mic off if the component unmounts.
    useEffect(
        () => () => {
            const s = sessionRef.current;
            if (!s) return;
            s.cancelled = true;
            sessionRef.current = null;
            if (s.recorder && s.recorder.state !== "inactive") s.recorder.stop();
            release(s);
        },
        [],
    );

    const getAudioLevel = useCallback(() => levelRef.current, []);

    return { startSpeaking, stopSpeaking, isRecording, isSpeaking, error, getAudioLevel };
}

export default useRecording