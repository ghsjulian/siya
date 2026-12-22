import { useCallback, useEffect, useRef, useState } from "react";

function getSupportedMimeType(): string {
    const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
    return candidates.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

export interface UseAudioRecorderOptions {
    onStart?: () => void;
    onStop?: (blob: Blob) => void;
    onError?: (message: string) => void;
}

export function useAudioRecorder(options: UseAudioRecorderOptions = {}) {
    const [isRecording, setIsRecording] = useState(false);
    const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
    const [audioUrl, setAudioUrl] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState("");

    const recorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const audioCtxRef = useRef<AudioContext | null>(null);
    const rafLevelRef = useRef<number>(0);
    const audioLevelRef = useRef<number>(0);

    const optionsRef = useRef(options);
    optionsRef.current = options;

    const stopAudioMeter = useCallback(() => {
        cancelAnimationFrame(rafLevelRef.current);
        audioLevelRef.current = 0;
        if (audioCtxRef.current) {
            void audioCtxRef.current.close();
            audioCtxRef.current = null;
        }
    }, []);

    // Safely manage object URL lifecycle to avoid memory leaks
    useEffect(() => {
        if (!audioBlob) {
            setAudioUrl(null);
            return;
        }
        const url = URL.createObjectURL(audioBlob);
        setAudioUrl(url);
        return () => URL.revokeObjectURL(url);
    }, [audioBlob]);

    // Clean up microphone/audio context on unmount
    useEffect(() => {
        return () => {
            stopAudioMeter();
            if (recorderRef.current && recorderRef.current.state !== "inactive") {
                recorderRef.current.stop();
            }
        };
    }, [stopAudioMeter]);

    const startRecording = useCallback(async () => {
        try {
            setErrorMsg("");
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

            const AudioContextCtor =
                window.AudioContext ||
                (window as unknown as { webkitAudioContext: typeof AudioContext })
                    .webkitAudioContext;
            const ctx = new AudioContextCtor();
            audioCtxRef.current = ctx;

            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            const data = new Uint8Array(analyser.frequencyBinCount);

            const tickLevel = () => {
                analyser.getByteFrequencyData(data);
                let sum = 0;
                for (let i = 0; i < data.length; i++) sum += data[i];
                audioLevelRef.current = sum / data.length / 255;
                rafLevelRef.current = requestAnimationFrame(tickLevel);
            };
            tickLevel();

            const mimeType = getSupportedMimeType();
            const recorder = mimeType
                ? new MediaRecorder(stream, { mimeType })
                : new MediaRecorder(stream);

            chunksRef.current = [];
            recorder.ondataavailable = (e) => {
                if (e.data.size > 0) chunksRef.current.push(e.data);
            };

            recorder.onstop = () => {
                stopAudioMeter();
                stream.getTracks().forEach((t) => t.stop());
                const blob = new Blob(chunksRef.current, {
                    type: recorder.mimeType || "audio/webm",
                });
                setAudioBlob(blob);
                setIsRecording(false);
                optionsRef.current.onStop?.(blob);
            };

            recorder.start();
            recorderRef.current = recorder;
            setIsRecording(true);
            optionsRef.current.onStart?.();
        } catch (err) {
            stopAudioMeter();
            setIsRecording(false);
            const message =
                err instanceof Error ? err.message : "Microphone access denied";
            setErrorMsg(message);
            optionsRef.current.onError?.(message);
        }
    }, [stopAudioMeter]);

    const stopRecording = useCallback(() => {
        if (recorderRef.current && recorderRef.current.state !== "inactive") {
            recorderRef.current.stop();
        }
    }, []);

    return {
        isRecording,
        audioBlob,
        audioUrl,
        audioLevelRef,
        errorMsg,
        startRecording,
        stopRecording,
    };
}