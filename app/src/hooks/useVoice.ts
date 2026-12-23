// Mic shob shomoy shune. Kotha thamlei sei ongsho WAV baniye pathay (Gemini Live er moto).
import { useCallback, useEffect, useRef, useState } from "react";

const SILENCE_MS = 700; // short pause between words; send after a natural pause
const INACTIVITY_MS = 10000; // Siya checks in after 10 seconds without speech
const PREROLL_MS = 400; // kotha shurur ager ongsho, jate prothom shobdo na hariye
const MIN_VOICE_MS = 250; // er cheye choto awaj = noise
const MAX_MS = 20000; // ekbar e sobcheye lomba kotha
const RATE = 16000; // server e pathano sample rate
const MIN_LEVEL = 0.015; // er niche shob noise (mic khub aste hole komiye din)

// audio thread e chole: mic er sample joma kore main thread e pathay
const WORKLET = `
class Mic extends AudioWorkletProcessor {
  buffer = new Float32Array(2048); used = 0;
  process(inputs) {
    for (const v of inputs[0][0] ?? []) {
      this.buffer[this.used++] = v;
      if (this.used === 2048) { this.port.postMessage(this.buffer.slice()); this.used = 0; }
    }
    return true;
  }
}
registerProcessor("siya-mic", Mic);`;

// sample gulo -> 16kHz mono 16-bit WAV
const toWav = (frames: Float32Array[], from: number): ArrayBuffer => {
  const input = new Float32Array(frames.reduce((n, f) => n + f.length, 0)); // shob frame jora
  frames.reduce((at, f) => (input.set(f, at), at + f.length), 0);
  const count = Math.floor((input.length * RATE) / from); // notun length
  const view = new DataView(new ArrayBuffer(44 + count * 2)); // header + data
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + count * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, count * 2, true);
  for (let i = 0; i < count; i++) {
    const v = input[Math.floor((i * from) / RATE)] ?? 0; // rate komano
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true);
  }
  return view.buffer;
};

export interface VoiceHandlers {
  isSiyaTalking: () => boolean; // Siya ekhon bolche?
  onSpeechStart: () => void; // apni kotha shuru korlen
  onSpeechEnd: (wav: ArrayBuffer) => void; // kotha sesh, pathao
  onNoise: () => void; // khub choto awaj, baad
  onSilence?: () => boolean | void; // notify Siya after 10 seconds without speech
}

const useVoice = (handlers: VoiceHandlers) => {
  const [isOn, setOn] = useState(false); // mic chalu?
  const [isHearing, setHearing] = useState(false); // ekhon kotha shunche?
  const [error, setError] = useState<string | null>(null);
  const handlersRef = useRef(handlers); // shobcheye notun handler
  useEffect(() => {
    handlersRef.current = handlers;
  });
  const sessionRef = useRef<{ close: () => void } | null>(null); // cholti mic

  const stop = useCallback(() => {
    sessionRef.current?.close(); // mic bondho
    sessionRef.current = null;
    setOn(false);
    setHearing(false);
  }, []);

  const start = useCallback(async () => {
    if (sessionRef.current) return; // age thekei chalu
    let closed = false;
    let stream: MediaStream | undefined;
    let ctx: AudioContext | undefined;
    const session = {
      close: () => {
        closed = true;
        stream?.getTracks().forEach((t) => t.stop()); // mic er laal batti off
        void ctx?.close();
        ctx = undefined;
        window.removeEventListener("pointerdown", resume);
        window.removeEventListener("keydown", resume);
      },
    };
    const resume = () => void ctx?.resume(); // browser audio atkale click e chalu
    sessionRef.current = session;

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        // autoGainControl off: na hole browser durer awaj keo jore kore dey
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
      });
      if (closed) return stream.getTracks().forEach((t) => t.stop()); // majhe off korle

      ctx = new AudioContext();
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      if (closed || !ctx) return;

      const node = new AudioWorkletNode(ctx, "siya-mic");
      // shudhu manusher golar frequency rakha (fan, gari, hiss baad)
      const low = new BiquadFilterNode(ctx, { type: "highpass", frequency: 100 });
      const high = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 4000 });
      ctx.createMediaStreamSource(stream).connect(low).connect(high).connect(node); // mic -> filter -> worklet
      node.connect(ctx.destination); // worklet chalu rakhte (kono awaj ber hoy na)
      resume();
      window.addEventListener("pointerdown", resume);
      window.addEventListener("keydown", resume);

      const rate = ctx.sampleRate;
      let frames: Float32Array[] = []; // joma audio
      let noise = 0.005; // ghorer noise er level
      let myVoice = 0; // apnar golar jor (sobcheye jor awaj)
      let speaking = false; // kotha confirm hoyeche?
      let voiced = 0; // koto ms awaj
      let silent = 0; // koto ms chup
      let lastVoiceAt = Date.now(); // last detected speech time
      let silenceNotified = false; // one check-in per quiet period
      let lastSilenceAttemptAt = 0; // throttle retries while Siya is busy

      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        const ms = (data.length / rate) * 1000; // ei frame koto ms
        const level = Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length); // awaj er jor
        const talking = handlersRef.current.isSiyaTalking();
        // limit: noise er 4 gun, ar apnar golar 35% er beshi
        const base = Math.max(MIN_LEVEL, Math.min(0.08, noise * 4), Math.min(0.1, myVoice * 0.35));
        const loud = level > (talking ? Math.max(0.05, base * 2.5) : base); // Siya bolle jore bolte hobe (echo baad)

        frames.push(data);
        myVoice *= 0.999; // dhire dhire bhule jawa
        if (loud) {
          lastVoiceAt = Date.now(); // keep the listening session alive while speech is detected
          silenceNotified = false;
          if (speaking) myVoice = Math.max(myVoice, level * 0.8); // apnar golar jor shikhe neya
          voiced += ms;
          silent = 0;
        } else {
          silent += ms;
          if (!speaking) noise = noise * 0.95 + level * 0.05; // noise shikhe neya
        }

        if (!speaking) {
          // Keep listening; Siya checks in once after 10 seconds, then waits for speech.
          if (Date.now() - lastVoiceAt >= INACTIVITY_MS && !silenceNotified && !talking && Date.now() - lastSilenceAttemptAt >= 1000) {
            lastSilenceAttemptAt = Date.now();
            const sent = handlersRef.current.onSilence?.();
            if (sent !== false) silenceNotified = true;
          }
          if (voiced >= (talking ? 300 : 120)) { // sotti kotha shuru
            speaking = true;
            setHearing(true);
            handlersRef.current.onSpeechStart();
          } else {
            if (silent > 200) voiced = 0; // hotat shobdo baad
            while (frames.length * ms > PREROLL_MS + voiced) frames.shift(); // shudhu shesh ektu rakho
          }
          return;
        }

        if (silent >= SILENCE_MS || frames.length * ms >= MAX_MS) { // kotha sesh
          if (voiced >= MIN_VOICE_MS) handlersRef.current.onSpeechEnd(toWav(frames, rate));
          else handlersRef.current.onNoise();
          frames = [];
          speaking = false;
          voiced = silent = 0;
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

  // Microphone starts only after the user presses the mic button.
  useEffect(() => () => stop(), [stop]);

  return { isOn, isHearing, error, start, stop };
};

export default useVoice;
