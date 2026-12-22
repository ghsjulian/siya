import React, { useEffect, useRef } from "react";

import * as THREE from "three";

import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { VRM, VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";

import type { Emotion } from "../types/types";

export interface AvatarProps {
  emotion: Emotion;
  isListening?: boolean;
  modelUrl?: string;

  onModelStatus?: (label: string) => void;

  smileIntensity?: number;

  enableLipSync?: boolean;
  enableBlinking?: boolean;
  enableEyeGaze?: boolean;
}

const DEFAULT_VRM_URL = "/models/avatar.vrm";

const Avatar: React.FC<AvatarProps> = ({
  emotion,
  isListening = false,
  modelUrl = DEFAULT_VRM_URL,
  onModelStatus,
  smileIntensity = 0.75,
  enableLipSync = true,
  enableBlinking = true,
  enableEyeGaze = true,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);

  const propsRef = useRef({
    emotion,
    isListening,
    smileIntensity,
    enableLipSync,
    enableBlinking,
    enableEyeGaze,
  });

  propsRef.current = {
    emotion,
    isListening,
    smileIntensity,
    enableLipSync,
    enableBlinking,
    enableEyeGaze,
  };

  useEffect(() => {
    const container = mountRef.current;

    if (!container) return;

    let disposed = false;
    let rafId = 0;

    let vrm: VRM | null = null;

    // --------------------------------
    // 1. Scene
    // --------------------------------

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 30);

    camera.position.set(0, 1.4, 1.2);

    // --------------------------------
    // 2. Low-power renderer
    // --------------------------------

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: false,
      powerPreference: "low-power",
      stencil: false,
      depth: true,
      preserveDrawingBuffer: false,
    });

    // Avoid high-DPI rendering cost.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));

    renderer.setSize(
      container.clientWidth,
      Math.max(container.clientHeight, 1),
    );

    renderer.outputColorSpace = THREE.SRGBColorSpace;

    // Disable expensive tone mapping.
    renderer.toneMapping = THREE.NoToneMapping;

    // Shadows disabled.
    renderer.shadowMap.enabled = false;

    container.appendChild(renderer.domElement);

    // --------------------------------
    // 3. Lightweight lighting
    // --------------------------------

    const ambientLight = new THREE.HemisphereLight(0xffffff, 0x777788, 1.5);

    scene.add(ambientLight);

    const mainLight = new THREE.DirectionalLight(0xffffff, 1.2);

    mainLight.position.set(1, 2, 3);

    scene.add(mainLight);

    // No PMREM.
    // No RoomEnvironment.
    // No environment reflections.
    // No additional lights.

    // --------------------------------
    // 4. Eye gaze target
    // --------------------------------

    const lookTarget = new THREE.Object3D();

    scene.add(lookTarget);

    // --------------------------------
    // 5. VRM loader
    // --------------------------------

    const loader = new GLTFLoader();

    loader.register((parser) => {
      return new VRMLoaderPlugin(parser);
    });

    loader
      .loadAsync(modelUrl)
      .then((gltf) => {
        if (disposed) {
          const loaded = gltf.userData.vrm as VRM | undefined;

          if (loaded) {
            VRMUtils.deepDispose(loaded.scene);
          }

          return;
        }

        const loaded = gltf.userData.vrm as VRM | undefined;

        if (!loaded) {
          onModelStatus?.("Invalid VRM file");
          return;
        }

        vrm = loaded;

        // VRM optimization.
        VRMUtils.removeUnnecessaryVertices(vrm.scene);

        if (typeof VRMUtils.combineSkeletons === "function") {
          VRMUtils.combineSkeletons(vrm.scene);
        }

        if (typeof VRMUtils.rotateVRM0 === "function") {
          VRMUtils.rotateVRM0(vrm);
        }

        // Keep default frustum culling enabled.
        // Do not force every object to render.

        // --------------------------------
        // 6. Arm positioning
        // --------------------------------

        const leftArm = vrm.humanoid?.getNormalizedBoneNode("leftUpperArm");

        const rightArm = vrm.humanoid?.getNormalizedBoneNode("rightUpperArm");

        if (leftArm) leftArm.rotation.z = -1.18;

        if (rightArm) rightArm.rotation.z = 1.18;

        const leftLower = vrm.humanoid?.getNormalizedBoneNode("leftLowerArm");

        const rightLower = vrm.humanoid?.getNormalizedBoneNode("rightLowerArm");

        if (leftLower) leftLower.rotation.y = 0.2;

        if (rightLower) rightLower.rotation.y = -0.2;

        if (vrm.lookAt) {
          vrm.lookAt.target = lookTarget;
        }

        scene.add(vrm.scene);

        // --------------------------------
        // 7. Camera positioning
        // --------------------------------

        vrm.scene.updateMatrixWorld(true);

        const headBone = vrm.humanoid?.getNormalizedBoneNode("head");

        const headPosition = new THREE.Vector3(0, 1.45, 0);

        if (headBone) {
          headBone.getWorldPosition(headPosition);
        } else {
          const box = new THREE.Box3().setFromObject(vrm.scene);

          const size = box.getSize(new THREE.Vector3());

          headPosition.set(0, box.min.y + size.y * 0.86, 0);
        }

        camera.position.set(
          headPosition.x,
          headPosition.y + 0.02,
          headPosition.z + 1.35,
        );

        camera.lookAt(headPosition.x, headPosition.y - 0.03, headPosition.z);

        lookTarget.position.set(
          headPosition.x,
          headPosition.y,
          headPosition.z + 0.2,
        );

        onModelStatus?.("VRM READY");
      })
      .catch((error) => {
        if (disposed) return;

        console.error("VRM loading error:", error);

        onModelStatus?.("VRM loading failed");
      });

    // --------------------------------
    // 8. Animation variables
    // --------------------------------

    const clock = new THREE.Clock();

    let lastFrameTime = 0;

    const TARGET_FPS = 30;

    const FRAME_INTERVAL = 1000 / TARGET_FPS;

    let blinkTimer = 0;

    let blinkPhase = 0;

    let isBlinking = false;

    let nextBlinkDelay = 2.5;

    let gazeTimer = 0;

    let nextGazeDelay = 2;

    const gazeGoal = new THREE.Vector2();

    const gazeCurrent = new THREE.Vector2();

    const expressionValues = new Map<string, number>();

    // --------------------------------
    // 9. Smooth expressions
    // --------------------------------

    const smoothExpr = (name: string, target: number, speed = 0.15) => {
      const manager = vrm?.expressionManager;

      if (!manager) return;

      const current = expressionValues.get(name) ?? 0;

      const next = THREE.MathUtils.lerp(current, target, speed);

      expressionValues.set(name, next);

      manager.setValue(name, next);
    };

    // --------------------------------
    // 10. Animation loop
    // --------------------------------

    const animate = (now: number) => {
      if (disposed) return;

      rafId = requestAnimationFrame(animate);

      // Pause rendering when page is hidden.
      if (document.hidden) return;

      // Limit actual rendering to 30 FPS.
      if (now - lastFrameTime < FRAME_INTERVAL) {
        return;
      }

      const delta = Math.min((now - lastFrameTime) / 1000, 0.05);

      lastFrameTime = now;

      const elapsed = clock.getElapsedTime();

      const {
        emotion: mood,
        isListening: listening,
        smileIntensity: smileAmt,
        enableLipSync: lipsOn,
        enableBlinking: blinkOn,
        enableEyeGaze: gazeOn,
      } = propsRef.current;

      if (!vrm) {
        renderer.render(scene, camera);
        return;
      }

      // --------------------------------
      // 11. Natural blinking
      // --------------------------------

      let blinkAmount = 0;

      if (blinkOn) {
        blinkTimer += delta;

        if (!isBlinking && blinkTimer >= nextBlinkDelay) {
          isBlinking = true;

          blinkPhase = 0;

          blinkTimer = 0;

          nextBlinkDelay = 2.0 + Math.random() * 3.0;
        }

        if (isBlinking) {
          blinkPhase += delta * 10;

          if (blinkPhase >= Math.PI) {
            isBlinking = false;

            blinkPhase = 0;
          } else {
            blinkAmount = Math.sin(blinkPhase);
          }
        }
      }

      // --------------------------------
      // 12. Eye gaze
      // --------------------------------

      if (gazeOn) {
        gazeTimer += delta;

        if (gazeTimer >= nextGazeDelay) {
          gazeTimer = 0;

          nextGazeDelay = 2 + Math.random() * 3;

          if (mood === "thinking") {
            gazeGoal.set(0.15, 0.12);
          } else if (mood === "sad") {
            gazeGoal.set(0, -0.1);
          } else {
            gazeGoal.set(
              (Math.random() - 0.5) * 0.12,
              (Math.random() - 0.5) * 0.07,
            );
          }
        }

        gazeCurrent.lerp(gazeGoal, 0.06);

        lookTarget.position.x = camera.position.x + gazeCurrent.x;

        lookTarget.position.y = camera.position.y + gazeCurrent.y;
      }

      // --------------------------------
      // 13. Audio lip sync
      // --------------------------------

      const micLevel = 0;

      const listeningPulse = listening
        ? (Math.sin(elapsed * 7) * 0.5 + 0.5) * 0.08
        : 0;

      const openAmount = lipsOn
        ? Math.min(1, micLevel * 2.2 + listeningPulse)
        : 0;

      // --------------------------------
      // 14. Expressions
      // --------------------------------

      const happy = mood === "happy" || mood === "smiling";

      smoothExpr("blink", blinkAmount, 0.85);

      smoothExpr(
        "happy",
        mood === "smiling" ? smileAmt : mood === "happy" ? smileAmt * 0.95 : 0,
        0.12,
      );

      smoothExpr("sad", mood === "sad" ? 0.65 : 0, 0.12);

      smoothExpr("angry", mood === "angry" ? 0.65 : 0, 0.12);

      smoothExpr("surprised", mood === "surprised" ? 0.55 : 0, 0.12);

      smoothExpr("relaxed", mood === "thinking" ? 0.3 : 0, 0.12);

      // Lip shapes.
      smoothExpr("aa", openAmount * 0.8, 0.3);

      smoothExpr("oh", openAmount * 0.25, 0.25);

      smoothExpr("ih", openAmount * 0.2, 0.25);

      smoothExpr("ee", happy && openAmount < 0.15 ? 0.8 : 0, 0.12);

      // --------------------------------
      // 15. Breathing
      // --------------------------------

      const spine = vrm.humanoid?.getNormalizedBoneNode("spine");

      if (spine) {
        spine.rotation.x = Math.sin(elapsed * 1.3) * 0.012;
      }

      // --------------------------------
      // 16. Head movement
      // --------------------------------

      const head = vrm.humanoid?.getNormalizedBoneNode("head");

      if (head) {
        const targetY =
          mood === "thinking" ? 0.15 : Math.sin(elapsed * 0.7) * 0.04;

        const targetX =
          mood === "sad" ? 0.08 : listening ? 0.02 : Math.sin(elapsed) * 0.015;

        const targetZ = happy ? 0.035 : Math.sin(elapsed * 0.6) * 5.01;

        head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, targetY, 0.06);

        head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, targetX, 0.06);

        head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, targetZ, 0.06);
      }

      // --------------------------------
      // 17. Update and render
      // --------------------------------

      vrm.update(delta);

      renderer.render(scene, camera);
    };

    // --------------------------------
    // 18. Start animation
    // --------------------------------

    const handleVisibility = () => {
      if (!document.hidden) {
        lastFrameTime = 0;
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);

    rafId = requestAnimationFrame(animate);

    // --------------------------------
    // 19. Resize
    // --------------------------------

    const resizeObserver = new ResizeObserver(() => {
      if (disposed) return;

      const width = container.clientWidth;

      const height = Math.max(container.clientHeight, 1);

      camera.aspect = width / height;

      camera.updateProjectionMatrix();

      renderer.setSize(width, height);
    });

    resizeObserver.observe(container);

    // --------------------------------
    // 20. Cleanup
    // --------------------------------

    return () => {
      disposed = true;

      cancelAnimationFrame(rafId);

      document.removeEventListener("visibilitychange", handleVisibility);

      resizeObserver.disconnect();

      if (vrm) {
        VRMUtils.deepDispose(vrm.scene);
      }

      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [0, modelUrl, onModelStatus]);

  return (
    <div
      ref={mountRef}
      className="avatar-stage"
      aria-label="Lightweight VRM Avatar"
    />
  );
};

export default Avatar;
