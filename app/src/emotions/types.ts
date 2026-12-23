export type MouthShape = "aa" | "ih" | "ou" | "ee" | "oh";

export type FaceName =
  | "happy" | "sad" | "angry" | "surprised" | "relaxed" | MouthShape;
export type Face = Partial<Record<FaceName, number>>;

export type Vec = [x: number, y: number, z: number];
export type Fingers = "relaxed" | "open" | "fist" | "peace" | "point" | "thumbsUp";

/**
 * Ekta haat. x = shorir er majh theke baire (negative hole opor pashe),
 * y = kadh theke upore, z = samne. 1 = puro haat er length.
 */
export interface Hand {
  pos: Vec;
  dir: Vec; // angul kon dike
  palm: Vec; // haat er talu kon dike
  elbow?: Vec; // konui kon dike
  fingers?: Fingers;
  swing?: Vec; // samne-pichhe nora (wave, clap)
  speed?: number; // norar speed
}

export type Motion = "none" | "bounce" | "sway" | "dance" | "nod" | "shake" | "shiver";

export interface Expression {
  say: string; // default line, thot etar sathe mile
  face: Face;
  left: Hand;
  right: Hand;
  head?: { yaw?: number; pitch?: number; roll?: number };
  motion?: Motion;
  wind?: number; // 0..1, chul koto urbe
  eyes?: "closed" | "wink";
  hold?: number; // bolar por koto second thakbe
}
