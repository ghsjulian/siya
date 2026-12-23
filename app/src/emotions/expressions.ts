import * as h from "./hands";
import type { Expression } from "./types";

// Add a new expression here. Its name works right away: express("myName").
const list = {
  // Default: folded hands, smiling
  namaste: { say: "Namastei!", face: { happy: 0.6 }, left: h.namaste, right: h.namaste, head: { pitch: 0.12 }, wind: 0.1 },

  smiling: { say: "I am so happy to see you.", face: { happy: 1 }, left: h.down, right: h.down, head: { roll: 0.08 }, motion: "sway" },
  hello: { say: "Hi! Hello there!", face: { happy: 0.9 }, left: h.down, right: h.wave, head: { roll: -0.1 }, wind: 0.3 },
  handsUp: { say: "Hi! Look, both hands up!", face: { happy: 0.8, surprised: 0.2 }, left: h.up, right: h.up, motion: "bounce", wind: 0.4 },
  blinking: { say: "Blink blink, can you see my eyes?", face: { happy: 0.4 }, left: h.down, right: h.down, head: { roll: 0.14 } },
  wink: { say: "That is our little secret.", face: { happy: 0.55 }, left: h.hip, right: h.peace, head: { roll: -0.14 }, eyes: "wink" },
  cute: { say: "Am I looking cute?", face: { happy: 0.75, relaxed: 0.3 }, left: h.cheek, right: h.cheek, head: { roll: 0.18, pitch: 0.06 }, motion: "sway", wind: 0.25 },
  hairFly: { say: "Wow, look at my hair flying!", face: { happy: 0.8 }, left: h.down, right: h.down, head: { pitch: -0.08 }, motion: "sway", wind: 1, hold: 3 },
  dance: { say: "Let us dance, la la la!", face: { happy: 1 }, left: { ...h.up, swing: [0.1, 0.15, 0], speed: 5 }, right: { ...h.wave, speed: 5 }, motion: "dance", wind: 0.7, hold: 4 },
  love: { say: "I love spending time with you.", face: { happy: 0.6, relaxed: 0.5 }, left: h.heart, right: h.heart, head: { roll: 0.14 }, eyes: "closed", motion: "sway" },
  shy: { say: "Stop it, you are making me shy.", face: { happy: 0.45, relaxed: 0.4 }, left: h.low, right: h.low, head: { yaw: 0.25, pitch: 0.2, roll: 0.1 }, motion: "sway" },
  laughing: { say: "Ha ha ha, that is so funny!", face: { happy: 1 }, left: h.down, right: h.mouth, head: { pitch: -0.05 }, motion: "shiver", eyes: "closed" },
  excited: { say: "Yay! We did it!", face: { happy: 1, surprised: 0.2 }, left: h.punch, right: h.punch, motion: "bounce", wind: 0.6 },
  clapping: { say: "Very good! Well done!", face: { happy: 0.85 }, left: h.clap, right: h.clap, motion: "nod" },
  thumbsUp: { say: "Great job, I am proud of you.", face: { happy: 0.8 }, left: h.hip, right: h.thumb, motion: "nod" },
  peace: { say: "Peace! Say cheese.", face: { happy: 0.9 }, left: h.down, right: h.peace, head: { roll: -0.16 } },
  thinking: { say: "Hmm, let me think.", face: { relaxed: 0.3, surprised: 0.15 }, left: h.folded, right: h.chin, head: { pitch: -0.08, roll: 0.12, yaw: -0.12 } },
  listening: { say: "", face: { happy: 0.25, surprised: 0.1 }, left: h.low, right: h.low, head: { roll: 0.1, pitch: 0.04 } },
  talking: { say: "Let me tell you something.", face: { happy: 0.3 }, left: h.down, right: { ...h.shrug, pos: [0.4, -0.45, 0.45], swing: [0.04, 0.03, 0], speed: 3 }, motion: "nod" },
  surprised: { say: "Oh! Really?", face: { surprised: 1 }, left: h.mouth, right: h.mouth, head: { pitch: -0.08 } },
  confused: { say: "I did not understand that.", face: { surprised: 0.3, sad: 0.2 }, left: h.shrug, right: h.shrug, head: { roll: 0.18 } },
  sad: { say: "That makes me a little sad.", face: { sad: 0.85 }, left: h.down, right: h.heart, head: { pitch: 0.22 } },
  crying: { say: "Please do not leave me hanging.", face: { sad: 1 }, left: h.eyes, right: h.eyes, head: { pitch: 0.18 }, motion: "shiver", eyes: "closed" },
  angry: { say: "Hey! I am a bit angry now.", face: { angry: 0.9 }, left: h.hip, right: h.hip, head: { pitch: 0.08 }, motion: "shake" },
  crossed: { say: "You are working too much again.", face: { angry: 0.35, relaxed: 0.2 }, left: h.folded, right: { ...h.folded, pos: [-0.12, -0.34, 0.39] }, head: { roll: -0.1 } },
  pointing: { say: "Yes, I am talking to you!", face: { happy: 0.4, angry: 0.15 }, left: h.hip, right: h.point, motion: "nod" },
  sleepy: { say: "I am feeling sleepy. Good night.", face: { relaxed: 0.8 }, left: h.down, right: h.mouth, head: { roll: 0.24, pitch: 0.14 }, eyes: "closed", motion: "sway", hold: 3 },
} satisfies Record<string, Expression>;

export type ExpressionName = keyof typeof list;
export const EXPRESSIONS: Record<ExpressionName, Expression> = list;
export const DEFAULT_EXPRESSION: ExpressionName = "thinking";
