// Continuous microphone capture with a conservative speech gate.
// A complete utterance is sent only after two seconds of silence.
import { useCallback, useEffect, useRef, useState } from "react";

const SILENCE_MS = 2000; // Wait two full seconds after the last speech frame.
const PREROLL_MS = 320; // Keep a short lead-in so the first consonant is not clipped.
const MIN_VOICE_MS = 450; // Reject clicks, bumps and very short noise bursts.
const START_VOICE_MS = 220; // Require sustained speech-like sound before opening a turn.
const MAX_MS = 25000; // Hard limit for one utterance.
const RATE = 16000; // Server receives 16 kHz mono WAV.

// AudioWorklet transfers small frames without blocking React's main thread.
const WORKLET = `
class Mic extends AudioWorkletProcessor {
  buffer = new Float32Array(2048);
  used = 0;
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) {
      this.buffer[this.used++] = sample;
      if (this.used === this.buffer.length) {
        this.port.postMessage(this.buffer.slice());
        this.used = 0;
      }
    }
    return true;
  }
}
registerProcessor("siya-mic", Mic);`;

// Convert the captured microphone frames into a 16 kHz mono PCM WAV.
const toWav = (frames: Float32Array[], from: number): ArrayBuffer => {
  const input = new Float32Array(frames.reduce((n, frame) => n + frame.length, 0));
  frames.reduce((at, frame) => (input.set(frame, at), at + frame.length), 0);

  const count = Math.floor((input.length * RATE) / from);
  const view = new DataView(new ArrayBuffer(44 + count * 2));
  const writeText = (at: number, value: string) =>
    [...value].forEach((char, index) => view.setUint8(at + index, char.charCodeAt(0)));

  writeText(0, "RIFF");
  view.setUint32(4, 36 + count * 2, true);
  writeText(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, count * 2, true);

  for (let i = 0; i < count; i++) {
    const sample = input[Math.floor((i * from) / RATE)] ?? 0;
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 32767, true);
  }
  return view.buffer;
};

export interface VoiceHandlers {
  isSiyaTalking: () => boolean;
  onSpeechStart: () => void;
  onSpeechEnd: (wav: ArrayBuffer) => void;
  onNoise: () => void;
}

const useVoice = (handlers: VoiceHandlers) => {
  const [isOn, setOn] = useState(false);
  const [isHearing, setHearing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handlersRef = useRef(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  });

  const sessionRef = useRef<{ close: () => void } | null>(null);

  const stop = useCallback(() => {
    sessionRef.current?.close();
    sessionRef.current = null;
    setOn(false);
    setHearing(false);
  }, []);

  const start = useCallback(async () => {
    if (sessionRef.current) return;

    let closed = false;
    let stream: MediaStream | undefined;
    let ctx: AudioContext | undefined;

    const resume = () => void ctx?.resume();
    const session = {
      close: () => {
        closed = true;
        stream?.getTracks().forEach((track) => track.stop());
        void ctx?.close();
        ctx = undefined;
        window.removeEventListener("pointerdown", resume);
        window.removeEventListener("keydown", resume);
      },
    };
    sessionRef.current = session;

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
          channelCount: 1,
        },
      });
      if (closed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      ctx = new AudioContext();
      const moduleUrl = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
      try {
        await ctx.audioWorklet.addModule(moduleUrl);
      } finally {
        URL.revokeObjectURL(moduleUrl);
      }
      if (closed || !ctx) return;

      const node = new AudioWorkletNode(ctx, "siya-mic");
      const highPass = new BiquadFilterNode(ctx, { type: "highpass", frequency: 100 });
      const lowPass = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 4200 });
      ctx.createMediaStreamSource(stream).connect(highPass).connect(lowPass).connect(node);
      node.connect(ctx.destination);
      resume();
      window.addEventListener("pointerdown", resume);
      window.addEventListener("keydown", resume);

      const rate = ctx.sampleRate;
      let frames: Float32Array[] = [];
      let bufferedMs = 0;
      let noiseFloor = 0.004;
      let speaking = false;
      let voicedMs = 0;
      let silenceMs = 0;
      let utteranceMs = 0;

      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (closed) return;

        const frameMs = (data.length / rate) * 1000;
        let energy = 0;
        let crossings = 0;
        let previous = data[0] ?? 0;

        for (let i = 0; i < data.length; i++) {
          const sample = data[i]!;
          energy += sample * sample;
          if ((sample >= 0 && previous < 0) || (sample < 0 && previous >= 0)) crossings++;
          previous = sample;
        }

        const rms = Math.sqrt(energy / data.length);
        const zeroCrossingRate = crossings / data.length;
        // A short transient, very flat hum, or extreme high-frequency noise is less speech-like.
        const speechLike = zeroCrossingRate > 0.008 && zeroCrossingRate < 0.42;
        const threshold = Math.max(0.011, noiseFloor * 2.8);
        const talkingOverPlayback = handlersRef.current.isSiyaTalking();
        const activeThreshold = talkingOverPlayback ? Math.max(0.026, threshold * 1.8) : threshold;
        const voiceFrame = rms > activeThreshold && speechLike;

        frames.push(data);
        bufferedMs += frameMs;

        if (voiceFrame) {
          voicedMs += frameMs;
          silenceMs = 0;
        } else {
          silenceMs += frameMs;
          // Learn only from non-speech frames; cap adaptation so a loud transient
          // cannot permanently raise the microphone threshold.
          if (!speaking) {
            noiseFloor = Math.min(0.025, noiseFloor * 0.97 + Math.min(rms, 0.04) * 0.03);
          }
        }

        if (!speaking) {
          if (voicedMs >= START_VOICE_MS) {
            speaking = true;
            utteranceMs = bufferedMs;
            setHearing(true);
            handlersRef.current.onSpeechStart();
          } else {
            if (silenceMs > 260) voicedMs = 0;
            while (bufferedMs > PREROLL_MS + voicedMs && frames.length > 1) {
              const removed = frames.shift()!;
              bufferedMs -= (removed.length / rate) * 1000;
            }
          }
          return;
        }

        utteranceMs += frameMs;
        if (silenceMs >= SILENCE_MS || utteranceMs >= MAX_MS) {
          if (voicedMs >= MIN_VOICE_MS) {
            handlersRef.current.onSpeechEnd(toWav(frames, rate));
          } else {
            handlersRef.current.onNoise();
          }

          frames = [];
          bufferedMs = 0;
          speaking = false;
          voicedMs = 0;
          silenceMs = 0;
          utteranceMs = 0;
          setHearing(false);
        }
      };

      setError(null);
      setOn(true);
    } catch (err) {
      console.error("Mic start failed:", err);
      setError("Could not start the microphone. Please allow mic permission.");
      session.close();
      if (sessionRef.current === session) sessionRef.current = null;
    }
  }, []);

  useEffect(() => () => stop(), [stop]);

  return { isOn, isHearing, error, start, stop };
};

export default useVoice;
