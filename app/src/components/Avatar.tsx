import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { VRM, VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";
import type { VRMHumanBoneName } from "@pixiv/three-vrm";
import { EXPRESSIONS, type ExpressionName } from "../emotions/expressions";
import { createRig } from "../emotions/rig";
import type { Face, MouthShape } from "../emotions/types";

export interface AvatarProps {
  expression: ExpressionName;
  isListening?: boolean;
  modelUrl?: string;
  onModelStatus?: (label: string) => void;
  smileIntensity?: number;
  enableLipSync?: boolean;
  enableBlinking?: boolean;
  enableEyeGaze?: boolean;
  /** Mouth shape of the sentence being spoken right now. */
  getMouth?: () => MouthShape | null;
}

const DEFAULT_VRM_URL = "/models/avatar.vrm";

const TARGET_FPS = 30;
const FRAME_INTERVAL = 1000 / TARGET_FPS;

// Every face channel we drive. A model missing one simply ignores it.
const FACE = [
  "happy",
  "sad",
  "angry",
  "surprised",
  "relaxed",
  "aa",
  "ih",
  "ou",
  "ee",
  "oh",
] as const;
type Gesture = "nod" | "shake" | "tilt";

const GESTURE_SECONDS: Record<Gesture, number> = {
  nod: 1.1,
  shake: 1.4,
  tilt: 2.4,
};

// Small passing expressions used while idle, so the face is never frozen.
const MICRO_FACES: Face[] = [
  { happy: 0.3 }, // soft smile
  { relaxed: 0.45 }, // calm
  { surprised: 0.18 }, // curious, brows up
  { happy: 0.15, ee: 0.1 }, // half smile
  { oh: 0.12, surprised: 0.08 }, // "hmm?"
  {},
];

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(list: readonly T[]) =>
  list[Math.floor(Math.random() * list.length)];
const damp = THREE.MathUtils.damp; // frame-rate independent smoothing

const Avatar: React.FC<AvatarProps> = ({
  expression,
  isListening = false,
  modelUrl = DEFAULT_VRM_URL,
  onModelStatus,
  smileIntensity = 0.75,
  enableLipSync = true,
  enableBlinking = true,
  enableEyeGaze = true,
  getMouth,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);

  // Latest props for the animation loop, without reloading the model.
  const current = {
    expression,
    isListening,
    smileIntensity,
    enableLipSync,
    enableBlinking,
    enableEyeGaze,
    getMouth,
    onModelStatus,
  };
  const propsRef = useRef(current);
  propsRef.current = current;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let vrm: VRM | null = null;
    let flip = 1; // VRM 0.x models have mirrored X/Z bone axes
    let rig: ReturnType<typeof createRig> | null = null;
    let wind = 0;

    // ---------- Scene and low-power renderer ----------
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 30);
    camera.position.set(0, 1.4, 1.2);

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: false,
      powerPreference: "low-power",
      stencil: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
    renderer.setSize(
      container.clientWidth,
      Math.max(container.clientHeight, 1),
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = false;
    container.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x777788, 1.5));
    const mainLight = new THREE.DirectionalLight(0xffffff, 1.2);
    mainLight.position.set(1, 2, 3);
    scene.add(mainLight);

    const lookTarget = new THREE.Object3D();
    scene.add(lookTarget);

    const bone = (name: VRMHumanBoneName) =>
      vrm?.humanoid?.getNormalizedBoneNode(name);

    // ---------- Load model ----------
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));

    loader
      .loadAsync(modelUrl)
      .then((gltf) => {
        const loaded = gltf.userData.vrm as VRM | undefined;

        if (disposed) {
          if (loaded) VRMUtils.deepDispose(loaded.scene);
          return;
        }
        if (!loaded) {
          propsRef.current.onModelStatus?.("Invalid VRM file");
          return;
        }

        vrm = loaded;
        VRMUtils.removeUnnecessaryVertices(vrm.scene);
        VRMUtils.combineSkeletons?.(vrm.scene);
        VRMUtils.rotateVRM0?.(vrm);
        flip = vrm.meta.metaVersion === "0" ? -1 : 1;

        if (vrm.lookAt) vrm.lookAt.target = lookTarget;

        scene.add(vrm.scene);
        vrm.scene.updateMatrixWorld(true);
        rig = createRig(vrm);
        const start = EXPRESSIONS[propsRef.current.expression];
        rig.pose(start.left, start.right, 0, 1);

        const headPos = new THREE.Vector3(0, 1.45, 0);
        bone("head")?.getWorldPosition(headPos);

        // a bit further back, so the hands fit in the picture
        camera.position.set(headPos.x, headPos.y - 0.08, headPos.z + 1.95);
        camera.lookAt(headPos.x, headPos.y - 0.16, headPos.z);
        lookTarget.position.copy(camera.position);

        propsRef.current.onModelStatus?.("VRM READY");
      })
      .catch((error) => {
        if (disposed) return;
        console.error("VRM loading error:", error);
        propsRef.current.onModelStatus?.("VRM loading failed");
      });

    // ---------- Animation state ----------
    let lastTick = 0; // for the FPS limit
    let lastTime = 0; // for delta time
    let time = 0;

    // blinking
    let blinkT = -1; // -1 = not blinking
    let nextBlink = 2;
    let blinkAgain = false;
    let winkT = -1;

    // where she is looking (offset from the camera, in metres)
    const gaze = new THREE.Vector2();
    let nextGaze = 2;
    let lookingAway = false;

    // head pose
    let yaw = 0;
    let pitch = 0;
    let roll = 0;
    let poseRoll = 0;
    let nextPose = 3;

    // gestures
    let gesture: Gesture | null = null;
    let gestureT = 0;
    let gestureSide = 1;
    let nextGesture = 6;
    let lastMood = "";

    // face
    let micro: Face = {};
    let nextMicro = 3;
    const faceValues = new Map<string, number>();

    const startGesture = (g: Gesture) => {
      gesture = g;
      gestureT = 0;
      gestureSide = Math.random() < 0.5 ? -1 : 1;
    };

    // ---------- Animation loop ----------
    const animate = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      if (document.hidden) return;

      // Even 30 FPS pacing (no uneven skipped frames).
      const since = now - lastTick;
      if (since < FRAME_INTERVAL - 1) return;
      lastTick = now - (since % FRAME_INTERVAL);

      const dt = lastTime
        ? Math.min((now - lastTime) / 1000, 0.05)
        : 1 / TARGET_FPS;
      lastTime = now;
      time += dt;

      if (!vrm) {
        renderer.render(scene, camera);
        return;
      }

      const p = propsRef.current;
      const mood = p.expression;
      const look = EXPRESSIONS[mood];
      const listening = p.isListening;
      const neutral = mood === "namaste";

      // React with a movement when the emotion changes.
      if (mood !== lastMood) {
        if (mood === "smiling" || mood === "namaste") startGesture("nod");
        else if (mood === "angry") startGesture("shake");
        else if (mood === "thinking") startGesture("tilt");
        lastMood = mood;
        nextGaze = 0;
      }

      // ----- Eyes: mostly on you, sometimes looking away -----
      nextGaze -= dt;
      if (nextGaze <= 0) {
        if (mood === "thinking") {
          gaze.set(rand(0.25, 0.45) * pick([-1, 1]), rand(0.15, 0.3));
          lookingAway = true;
          nextGaze = rand(1.5, 3);
        } else if (mood === "sad") {
          gaze.set(rand(-0.15, 0.15), rand(-0.3, -0.15));
          lookingAway = true;
          nextGaze = rand(2, 4);
        } else if (!listening && !lookingAway && Math.random() < 0.3) {
          // glance outside, then come back
          gaze.set(rand(0.4, 0.75) * pick([-1, 1]), rand(-0.12, 0.2));
          lookingAway = true;
          nextGaze = rand(1.2, 2.8);
        } else {
          // tiny eye darts around your face
          gaze.set(rand(-0.06, 0.06), rand(-0.04, 0.04));
          lookingAway = false;
          nextGaze = rand(0.8, 2.8);
        }
      }

      const gx = p.enableEyeGaze ? gaze.x : 0;
      const gy = p.enableEyeGaze ? gaze.y : 0;

      // Eyes move fast, the head follows more slowly.
      lookTarget.position.x = damp(
        lookTarget.position.x,
        camera.position.x + gx,
        14,
        dt,
      );
      lookTarget.position.y = damp(
        lookTarget.position.y,
        camera.position.y + gy,
        14,
        dt,
      );
      lookTarget.position.z = camera.position.z;

      // ----- Head pose -----
      nextPose -= dt;
      if (nextPose <= 0) {
        poseRoll = rand(-0.07, 0.07);
        nextPose = rand(2.5, 6);
      }

      const follow = lookingAway ? 0.6 : 0.25;
      const targetYaw =
        Math.atan(gx / 1.35) * follow +
        (look.head?.yaw ?? 0) +
        Math.sin(time * 0.53) * 0.025;
      const targetPitch =
        -Math.atan(gy / 1.35) * follow +
        (look.head?.pitch ?? 0) +
        Math.sin(time * 0.79) * 0.012;
      const targetRoll =
        (look.head?.roll ?? poseRoll) +
        Math.sin(time * 0.41) * 0.012;

      yaw = damp(yaw, targetYaw, 3.5, dt);
      pitch = damp(pitch, targetPitch, 3.5, dt);
      roll = damp(roll, targetRoll, 2.5, dt);

      // ----- Gestures: nod, shake, tilt -----
      nextGesture -= dt;
      if (nextGesture <= 0 && !gesture) {
        if (listening) startGesture("nod");
        else if (neutral) startGesture(pick(["nod", "tilt"] as const));
        nextGesture = listening ? rand(2.5, 5) : rand(6, 12);
      }

      let gYaw = 0;
      let gPitch = 0;
      let gRoll = 0;
      if (gesture) {
        gestureT += dt / GESTURE_SECONDS[gesture];
        if (gestureT >= 1) {
          gesture = null;
        } else {
          const ease = Math.sin(Math.PI * gestureT); // fades in and out
          if (gesture === "nod")
            gPitch = ease * Math.sin(gestureT * Math.PI * 4) * 0.11;
          if (gesture === "shake")
            gYaw = ease * Math.sin(gestureT * Math.PI * 5) * 0.13 * gestureSide;
          if (gesture === "tilt") gRoll = ease * 0.14 * gestureSide;
        }
      }

      const head = bone("head");
      const neck = bone("neck");
      const headShare = neck ? 0.65 : 1;
      head?.rotation.set(
        (pitch + gPitch) * headShare * flip,
        (yaw + gYaw) * headShare,
        (roll + gRoll) * headShare * flip,
      );
      neck?.rotation.set(
        (pitch + gPitch) * 0.35 * flip,
        (yaw + gYaw) * 0.35,
        (roll + gRoll) * 0.35 * flip,
      );

      // ----- Breathing, body movement, arms and hair -----
      const motion = look.motion ?? "none";
      const breath = Math.sin(time * 1.5);
      const sway = Math.sin(time * 0.45);
      const swing =
        motion === "dance" ? Math.sin(time * 5) * 0.14
        : motion === "sway" ? Math.sin(time * 2) * 0.06
        : motion === "shake" ? Math.sin(time * 14) * 0.02
        : 0;
      const hop =
        motion === "bounce" ? Math.abs(Math.sin(time * 7)) * 0.035
        : motion === "dance" ? Math.abs(Math.sin(time * 5)) * 0.02
        : motion === "shiver" ? Math.sin(time * 22) * 0.004
        : 0;
      vrm.scene.position.y = damp(vrm.scene.position.y, hop, 20, dt);
      if (motion === "nod") head?.rotateX(Math.sin(time * 5) * 0.035 * flip);

      bone("spine")?.rotation.set(
        breath * 0.008 * flip,
        yaw * 0.12,
        (sway * 0.012 + swing) * flip,
      );
      bone("chest")?.rotation.set(breath * 0.014 * flip, 0, -swing * 0.4 * flip);

      rig?.pose(look.left, look.right, time, 1 - Math.exp(-9 * dt));
      // moving hair needs a little wind even when calm
      wind = damp(wind, look.wind ?? 0.05, 3, dt);
      rig?.wind(wind, time);

      // ----- Blinking (sometimes a double blink) and winks -----
      let blink = 0;
      if (p.enableBlinking) {
        // the "blinking" expression blinks again and again
        if (mood === "blinking") nextBlink = Math.min(nextBlink, 0.25);
        nextBlink -= dt;
        if (blinkT < 0 && nextBlink <= 0) blinkT = 0;
        if (blinkT >= 0) {
          blinkT += dt / 0.22;
          if (blinkT >= 1) {
            blinkT = -1;
            blinkAgain = !blinkAgain && Math.random() < 0.2;
            nextBlink = blinkAgain ? 0.12 : rand(2, 5);
          } else {
            blink = Math.sin(blinkT * Math.PI);
          }
        }
      }

      let wink = 0;
      if (winkT >= 0) {
        winkT += dt / 0.6;
        if (winkT >= 1) winkT = -1;
        else wink = Math.sin(winkT * Math.PI);
      }

      // ----- Idle micro-expressions -----
      nextMicro -= dt;
      if (nextMicro <= 0) {
        const showing = Object.keys(micro).length > 0;
        micro = showing ? {} : pick(MICRO_FACES);
        nextMicro = showing ? rand(2, 5) : rand(1.2, 3);
        if (!showing && neutral && !listening && Math.random() < 0.04) {
          winkT = 0;
          micro = { happy: 0.35 };
        }
      }

      // ----- Face and mouth -----
      const shape = p.enableLipSync ? (p.getMouth?.() ?? null) : null;
      const strength = p.smileIntensity * 0.4 + 0.6;
      const face: Face = { ...(neutral ? micro : {}), ...look.face };
      if (face.happy) face.happy *= shape ? strength * 0.6 : strength;
      const speech: Face = shape ? { [shape]: 0.85 } : {};
      if (look.eyes === "closed") blink = 1;
      if (look.eyes === "wink") wink = 1;

      const manager = vrm.expressionManager;
      if (manager) {
        for (const name of FACE) {
          const target = Math.min(1, (face[name] ?? 0) + (speech[name] ?? 0));
          const isMouth = ["aa", "ih", "ou", "ee", "oh"].includes(name);
          const value = damp(
            faceValues.get(name) ?? 0,
            target,
            isMouth ? 28 : 6,
            dt,
          );
          faceValues.set(name, value);
          manager.setValue(name, value);
        }
        // Blinks are set directly so they stay crisp.
        manager.setValue("blink", blink);
        manager.setValue("blinkLeft", blink > 0 ? 0 : wink);
      }

      vrm.update(dt);
      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    const handleVisibility = () => {
      if (!document.hidden) lastTime = 0;
    };
    document.addEventListener("visibilitychange", handleVisibility);

    const resizeObserver = new ResizeObserver(() => {
      if (disposed) return;
      const width = container.clientWidth;
      const height = Math.max(container.clientHeight, 1);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", handleVisibility);
      resizeObserver.disconnect();
      if (vrm) VRMUtils.deepDispose(vrm.scene);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [modelUrl]);

  return (
    <div
      ref={mountRef}
      className="avatar-stage"
      aria-label="Lightweight VRM Avatar"
    />
  );
};

export default Avatar;
