import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_EXPRESSION, EXPRESSIONS, type ExpressionName } from "./expressions";
import { shapeAt, toLipSteps, totalMs, type LipStep } from "./lipSync";

export interface ExpressOptions {
  /** server er voice file. na dile browser er voice */
  audioUrl?: string;
  /** express() ba stop() na dakha porjonto ei expression thakbe */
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
  const [isSpeaking, setSpeaking] = useState(false);

  const mutedRef = useRef(false);
  const speechRef = useRef<Speech | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const turnRef = useRef(0); // purono line er event baad

  const silence = useCallback(() => {
    turnRef.current++;
    timersRef.current.forEach(window.clearTimeout);
    timersRef.current = [];
    speechRef.current = null;
    setSpeaking(false);
    audioRef.current?.pause();
    audioRef.current = null;
    window.speechSynthesis?.cancel();
  }, []);

  /** expression dekhano ar thot miliye line bola */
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
        setSpeaking(false);
        if (!options.keep) {
          after((target.hold ?? 1.5) * 1000, () => setExpression(DEFAULT_EXPRESSION));
        }
      };
      const length = totalMs(steps);

      if (options.audioUrl) {
        const audio = new Audio(options.audioUrl);
        audioRef.current = audio;
        audio.muted = mutedRef.current;
        speechRef.current = null; // awaj shuru howa porjonto opekkha
        audio.onplaying = () => {
          if (turn !== turnRef.current) return;
          setSpeaking(true);
          // thot er timing voice er length e milano
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            speech.speed = length / (audio.duration * 1000);
          }
          speech.startedAt = performance.now() - audio.currentTime * 1000;
          speechRef.current = speech;
        };
        audio.onended = finish;
        const fallback = () => {
          if (turn !== turnRef.current) return;
          setSpeaking(true);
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
          setSpeaking(true);
          speech.startedAt = performance.now();
        };
        voice.onend = finish;
        voice.onerror = () => after(length, finish);
        window.speechSynthesis.speak(voice);
        after(length * 2 + 3000, finish); // kichu system "end" pathay na
      } else {
        after(length, finish); // mute thakleo thot nore
      }
    },
    [silence],
  );

  /** kotha thamiye default pose */
  const stop = useCallback(() => {
    silence();
    setExpression(DEFAULT_EXPRESSION);
  }, [silence]);

  const toggleMute = useCallback(() => {
    const muted = !mutedRef.current;
    mutedRef.current = muted;
    setMuted(muted);
    if (audioRef.current) audioRef.current.muted = muted;
    // browser voice majhe mute hoy na, tai bondho
    if (muted) window.speechSynthesis?.cancel();
  }, []);

  /** avatar proti frame e pore */
  const getMouth = useCallback(() => {
    const s = speechRef.current;
    return s ? shapeAt(s.steps, (performance.now() - s.startedAt) * s.speed) : null;
  }, []);

  useEffect(() => silence, [silence]);

  return { expression, express, stop, isMuted, isSpeaking, toggleMute, getMouth };
};

export default useEmotion;
