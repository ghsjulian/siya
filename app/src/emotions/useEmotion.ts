import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_EXPRESSION, EXPRESSIONS, type ExpressionName } from "./expressions";
import { shapeAt, toLipSteps, totalMs, type LipStep } from "./lipSync";

export interface ExpressOptions {
  /** Voice file from the server. Without it the browser voice is used. */
  audioUrl?: string;
  /** Stay in this expression until express() or stop() is called. */
  keep?: boolean;
}

interface Speech {
  steps: LipStep[];
  startedAt: number;
  speed: number;
}

const useEmotion = () => {
  const [expression, setExpression] = useState<ExpressionName>(DEFAULT_EXPRESSION);
  const [isMuted, setMuted] = useState(false);

  const mutedRef = useRef(false);
  const speechRef = useRef<Speech | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const turnRef = useRef(0); // ignores events from older sentences

  const silence = useCallback(() => {
    turnRef.current++;
    timersRef.current.forEach(window.clearTimeout);
    timersRef.current = [];
    speechRef.current = null;
    audioRef.current?.pause();
    audioRef.current = null;
    window.speechSynthesis?.cancel();
  }, []);

  /** Show an expression and say a sentence with matching lips. */
  const express = useCallback(
    (name: ExpressionName, sentence?: string, options: ExpressOptions = {}) => {
      const target = EXPRESSIONS[name];
      if (!target) {
        console.warn(`[emotion] unknown expression "${name}"`);
        return;
      }
      silence();
      const turn = turnRef.current;
      setExpression(name);

      const text = sentence ?? target.say;
      const steps = toLipSteps(text);
      const speech: Speech = { steps, startedAt: performance.now(), speed: 1 };
      speechRef.current = steps.length ? speech : null;

      const after = (ms: number, task: () => void) => {
        timersRef.current.push(
          window.setTimeout(() => turn === turnRef.current && task(), ms),
        );
      };
      let finished = false;
      const finish = () => {
        if (finished || turn !== turnRef.current) return;
        finished = true;
        speechRef.current = null;
        if (!options.keep) {
          after((target.hold ?? 1.5) * 1000, () => setExpression(DEFAULT_EXPRESSION));
        }
      };
      const length = totalMs(steps);

      if (options.audioUrl) {
        const audio = new Audio(options.audioUrl);
        audioRef.current = audio;
        audio.muted = mutedRef.current;
        speechRef.current = null; // wait until the sound really starts
        audio.onplaying = () => {
          if (turn !== turnRef.current) return;
          // stretch the lip movement to the length of the voice
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            speech.speed = length / (audio.duration * 1000);
          }
          speech.startedAt = performance.now() - audio.currentTime * 1000;
          speechRef.current = speech;
        };
        audio.onended = finish;
        const fallback = () => {
          if (turn !== turnRef.current) return;
          speech.startedAt = performance.now();
          speechRef.current = speech;
          after(length, finish);
        };
        audio.play().catch(fallback);
        return;
      }

      if (text && window.speechSynthesis && !mutedRef.current) {
        const voice = new SpeechSynthesisUtterance(text);
        voice.lang = /[ঀ-৿]/.test(text) ? "bn-BD" : "en-US";
        voice.pitch = 1.3;
        voice.onstart = () => {
          speech.startedAt = performance.now();
        };
        voice.onend = finish;
        voice.onerror = () => after(length, finish);
        window.speechSynthesis.speak(voice);
        after(length * 2 + 3000, finish); // some systems never send "end"
      } else {
        after(length, finish); // muted: lips still move
      }
    },
    [silence],
  );

  /** Stop talking and go back to the default pose. */
  const stop = useCallback(() => {
    silence();
    setExpression(DEFAULT_EXPRESSION);
  }, [silence]);

  const toggleMute = useCallback(() => {
    const muted = !mutedRef.current;
    mutedRef.current = muted;
    setMuted(muted);
    if (audioRef.current) audioRef.current.muted = muted;
    // the browser voice cannot be muted halfway, so it is cancelled
    if (muted) window.speechSynthesis?.cancel();
  }, []);

  /** Read by the avatar on every frame. */
  const getMouth = useCallback(() => {
    const s = speechRef.current;
    return s ? shapeAt(s.steps, (performance.now() - s.startedAt) * s.speed) : null;
  }, []);

  useEffect(() => silence, [silence]);

  return { expression, express, stop, isMuted, toggleMute, getMouth };
};

export default useEmotion;
