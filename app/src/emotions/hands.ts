import type { Hand } from "./types";

// Ready-made hand positions, used by expressions.ts
export const namaste: Hand = { pos: [0.035, -0.34, 0.44], dir: [-0.12, 1, 0.2], palm: [-1, 0, 0], elbow: [1, -0.7, 0], fingers: "open" };
export const down: Hand = { pos: [0.34, -0.95, 0.04], dir: [0, -1, 0.05], palm: [-1, 0, 0], elbow: [0.4, 0, -1], fingers: "relaxed" };
export const wave: Hand = { pos: [0.72, 0.12, 0.3], dir: [0.1, 1, 0], palm: [0, 0, 1], elbow: [0.6, -1, 0], fingers: "open", swing: [0.14, 0, 0], speed: 9 };
export const up: Hand = { pos: [0.64, 0.48, 0.18], dir: [0.15, 1, 0], palm: [0, 0, 1], elbow: [1, -0.3, 0], fingers: "open" };
export const cheek: Hand = { pos: [0.2, 0.08, 0.34], dir: [0.25, 1, -0.2], palm: [-0.4, 0, -1], elbow: [0.5, -1, 0.1], fingers: "relaxed" };
export const heart: Hand = { pos: [0.03, -0.3, 0.36], dir: [-1, 0.25, 0], palm: [0, 0, -1], elbow: [1, -0.6, 0], fingers: "relaxed" };
export const chin: Hand = { pos: [0.05, 0.02, 0.36], dir: [-0.35, 1, -0.2], palm: [-0.3, 0, -1], elbow: [0.3, -1, 0.3], fingers: "point" };
export const mouth: Hand = { pos: [0.05, -0.03, 0.4], dir: [-0.6, 0.8, 0], palm: [0, 0, -1], elbow: [0.6, -1, 0.1], fingers: "open" };
export const eyes: Hand = { pos: [0.14, 0.18, 0.36], dir: [-0.2, 1, -0.1], palm: [0, 0, -1], elbow: [0.4, -1, 0.2], fingers: "fist", swing: [0.02, 0, 0], speed: 10 };
export const hip: Hand = { pos: [0.38, -0.72, 0.05], dir: [-0.5, -0.8, 0.2], palm: [-1, 0, 0], elbow: [1, 0, -0.4], fingers: "relaxed" };
export const low: Hand = { pos: [0.05, -0.82, 0.3], dir: [-0.5, -1, 0], palm: [0, 0, -1], elbow: [1, 0, -0.3], fingers: "relaxed" };
export const folded: Hand = { pos: [-0.12, -0.42, 0.34], dir: [-1, 0, 0], palm: [0, 0, -1], elbow: [1, -0.7, 0.2], fingers: "relaxed" };
export const shrug: Hand = { pos: [0.68, -0.42, 0.34], dir: [0.8, 0, 0.6], palm: [0, 1, 0], elbow: [0.5, -1, 0], fingers: "open" };
export const clap: Hand = { pos: [0.1, -0.22, 0.48], dir: [-0.1, 0.8, 0.6], palm: [-1, 0, 0], elbow: [1, -0.7, 0], fingers: "open", swing: [0.07, 0, 0], speed: 16 };
export const peace: Hand = { pos: [0.42, 0.06, 0.4], dir: [0.1, 1, 0], palm: [0, 0, 1], elbow: [0.5, -1, 0], fingers: "peace" };
export const thumb: Hand = { pos: [0.28, -0.28, 0.55], dir: [-0.2, 0, 1], palm: [-1, 0, 0], elbow: [0.7, -1, 0], fingers: "thumbsUp" };
export const point: Hand = { pos: [0.22, -0.18, 0.7], dir: [0, 0.1, 1], palm: [0, -1, 0], elbow: [0.7, -1, 0], fingers: "point" };
export const punch: Hand = { pos: [0.32, -0.02, 0.36], dir: [0, 1, 0.2], palm: [-1, 0, 0], elbow: [0.4, -1, 0], fingers: "fist", swing: [0, 0.08, 0], speed: 8 };
