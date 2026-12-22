import * as THREE from "three";
import type { VRM, VRMHumanBoneName } from "@pixiv/three-vrm";
import type { Fingers, Hand, Vec } from "./types";

// Moves the arms, fingers and hair of the model.
const V = THREE.Vector3;
const Q = THREE.Quaternion;
const DOWN = new V(0, -1, 0);

/** Rotation that turns the pair (a, b) into the pair (c, d). */
const turn = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
  const basis = (x: THREE.Vector3, hint: THREE.Vector3) => {
    const first = x.clone().normalize();
    const second = hint.clone().addScaledVector(first, -hint.dot(first)).normalize();
    const third = new V().crossVectors(first, second);
    return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(first, second, third));
  };
  return basis(c, d).multiply(basis(a, b).invert());
};

const CURL: Record<Fingers, number[]> = {
  // thumb, index, middle, ring, little (radians per joint)
  relaxed: [0.15, 0.25, 0.3, 0.35, 0.4],
  open: [0, 0, 0, 0, 0],
  fist: [0.6, 1.4, 1.4, 1.4, 1.4],
  peace: [0.7, 0, 0, 1.4, 1.4],
  point: [0.6, 0, 1.4, 1.4, 1.4],
  thumbsUp: [0, 1.4, 1.4, 1.4, 1.4],
};
const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Little"] as const;

export const createRig = (vrm: VRM) => {
  const bone = (name: string) =>
    vrm.humanoid.getNormalizedBoneNode(name as VRMHumanBoneName);
  const front = vrm.meta.metaVersion === "0" ? -1 : 1;

  vrm.scene.updateMatrixWorld(true);
  const rest = (name: string) => {
    const node = bone(name);
    return node ? vrm.scene.worldToLocal(node.getWorldPosition(new V())) : null;
  };
  const centre = rest("hips")?.x ?? 0;

  const arms = (["left", "right"] as const).flatMap((side) => {
    const upper = bone(`${side}UpperArm`);
    const lower = bone(`${side}LowerArm`);
    const hand = bone(`${side}Hand`);
    const s = rest(`${side}UpperArm`);
    const e = rest(`${side}LowerArm`);
    const w = rest(`${side}Hand`);
    if (!upper || !lower || !hand || !s || !e || !w) return [];

    return [{
      side, upper, lower, hand,
      shoulder: s,
      out: Math.sign(s.x - centre) || 1,
      upperDir: e.clone().sub(s).normalize(),
      lowerDir: w.clone().sub(e).normalize(),
      a: s.distanceTo(e),
      b: e.distanceTo(w),
    }];
  });

  const poseArm = (arm: (typeof arms)[number], h: Hand, time: number, blend: number) => {
    const toRig = ([x, y, z]: Vec) => new V(x * arm.out, y, z * front);
    const length = arm.a + arm.b;

    const target = toRig(h.pos).multiplyScalar(length);
    target.x += centre;
    target.y += arm.shoulder.y;
    target.z += arm.shoulder.z;
    if (h.swing) {
      target.addScaledVector(toRig(h.swing), length * Math.sin(time * (h.speed ?? 6)));
    }

    // Two-bone IK: find where the elbow goes
    const toHand = target.sub(arm.shoulder);
    const reach = THREE.MathUtils.clamp(toHand.length(), Math.abs(arm.a - arm.b) + 0.01, length - 0.001);
    toHand.normalize();
    const along = (arm.a ** 2 - arm.b ** 2 + reach ** 2) / (2 * reach);
    const side = Math.sqrt(Math.max(arm.a ** 2 - along ** 2, 0));
    const pole = toRig(h.elbow ?? [1, -1, 0]);
    pole.addScaledVector(toHand, -pole.dot(toHand)).normalize();
    const elbow = toHand.clone().multiplyScalar(along).addScaledVector(pole, side);
    const upperDir = elbow.clone().normalize();
    const lowerDir = toHand.clone().multiplyScalar(reach).sub(elbow).normalize();

    const forward = new V(0, 0, front);
    const upperQ = turn(arm.upperDir, forward, upperDir, lowerDir.clone().addScaledVector(upperDir, 0.001));
    const lowerQ = turn(arm.lowerDir, forward, lowerDir, upperDir.clone().negate().add(new V(0, 0.001, 0)));
    const handQ = turn(arm.lowerDir, DOWN, toRig(h.dir), toRig(h.palm));

    // let the forearm share half of the wrist twist
    const palmNow = DOWN.clone().applyQuaternion(
      new Q().setFromUnitVectors(arm.lowerDir, lowerDir),
    );
    const palmWanted = toRig(h.palm).normalize();
    const flat = (v: THREE.Vector3) => v.clone().addScaledVector(lowerDir, -v.dot(lowerDir)).normalize();
    const from = flat(palmNow);
    const to = flat(palmWanted);
    const twist = Math.atan2(new V().crossVectors(from, to).dot(lowerDir), from.dot(to));
    lowerQ.copy(new Q().setFromUnitVectors(arm.lowerDir, lowerDir))
      .premultiply(new Q().setFromAxisAngle(lowerDir, twist * 0.5));

    arm.upper.quaternion.slerp(upperQ, blend);
    arm.lower.quaternion.slerp(upperQ.clone().invert().multiply(lowerQ), blend);
    arm.hand.quaternion.slerp(lowerQ.clone().invert().multiply(handQ), blend);

    // fingers
    const axis = new V().crossVectors(arm.lowerDir, DOWN).normalize();
    const curls = CURL[h.fingers ?? "relaxed"];
    FINGERS.forEach((finger, i) => {
      const joints = i === 0
        ? ["Metacarpal", "Proximal", "Distal"]
        : ["Proximal", "Intermediate", "Distal"];
      const bend = new Q().setFromAxisAngle(axis, (curls[i] ?? 0) * (i === 0 ? 0.5 : 1));
      joints.forEach((joint) => bone(`${arm.side}${finger}${joint}`)?.quaternion.slerp(bend, blend));
    });
  };

  // Hair: a changing wind added to the spring bone gravity
  const all = [...(vrm.springBoneManager?.joints ?? [])];
  const hair = all.filter((j) => /hair/i.test(j.bone.name));
  const strands = (hair.length ? hair : all).map((joint) => ({
    joint,
    gravity: joint.settings.gravityDir.clone().multiplyScalar(joint.settings.gravityPower),
  }));

  return {
    pose(left: Hand, right: Hand, time: number, blend: number) {
      for (const arm of arms) poseArm(arm, arm.side === "left" ? left : right, time, blend);
    },
    wind(strength: number, time: number) {
      const air = new V(
        Math.sin(time * 2.3) * 0.7,
        0.35 + Math.sin(time * 3.7) * 0.25,
        Math.sin(time * 1.6) * 0.4,
      ).multiplyScalar(strength);
      for (const { joint, gravity } of strands) {
        const total = gravity.clone().add(air);
        joint.settings.gravityPower = total.length();
        if (total.lengthSq() > 0) joint.settings.gravityDir.copy(total.normalize());
      }
    },
  };
};
