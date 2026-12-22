export type MouthShape = "aa" | "ih" | "ou" | "ee" | "oh";

export type FaceName =
  | "happy" | "sad" | "angry" | "surprised" | "relaxed" | MouthShape;
export type Face = Partial<Record<FaceName, number>>;

export type Vec = [x: number, y: number, z: number];
export type Fingers = "relaxed" | "open" | "fist" | "peace" | "point" | "thumbsUp";

/**
 * One hand. x = away from the body centre (negative crosses over),
 * y = up from the shoulder, z = forward. 1 = one arm length.
 */
export interface Hand {
  pos: Vec;
  dir: Vec; // where the fingers point
  palm: Vec; // where the palm faces
  elbow?: Vec; // which way the elbow sticks out
  fingers?: Fingers;
  swing?: Vec; // back and forth movement (waving, clapping)
  speed?: number; // swing speed
}

export type Motion = "none" | "bounce" | "sway" | "dance" | "nod" | "shake" | "shiver";

export interface Expression {
  say: string; // default sentence, the lips follow it
  face: Face;
  left: Hand;
  right: Hand;
  head?: { yaw?: number; pitch?: number; roll?: number };
  motion?: Motion;
  wind?: number; // 0..1, how much the hair flies
  eyes?: "closed" | "wink";
  hold?: number; // seconds to stay after speaking
}
