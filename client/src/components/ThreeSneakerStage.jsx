import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const MODEL_URL = "/models/legends-sneaker.glb";

const DESKTOP_POSES = [
  { x: 0.52, y: 0.45, h: 0.46, roll: -4, pitch: 12 },   // Hero
  { x: 0.72, y: 0.55, h: 0.54, roll: 10, pitch: 16 },   // Section 2
  { x: 0.28, y: 0.50, h: 0.50, roll: -8, pitch: -6 },   // Section 3
  { x: 0.70, y: 0.53, h: 0.54, roll: 14, pitch: -12 },  // Section 4
];

const MOBILE_POSES = [
  { x: 0.53, y: 0.37, h: 0.26, roll: -3, pitch: 10 },   // Hero
  { x: 0.53, y: 0.72, h: 0.28, roll: 7, pitch: 12 },    // Section 2
  { x: 0.48, y: 0.71, h: 0.26, roll: -6, pitch: -5 },   // Section 3
  { x: 0.52, y: 0.73, h: 0.28, roll: 10, pitch: -10 },  // Section 4
];

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function createGlowShadowTexture(accentHex) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createRadialGradient(256, 256, 16, 256, 256, 240);
  grad.addColorStop(0, "rgba(0, 0, 0, 0.75)");
  grad.addColorStop(0.45, accentHex ? `${accentHex}33` : "rgba(255, 103, 0, 0.2)");
  grad.addColorStop(0.75, "rgba(7, 13, 13, 0.12)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export default function ThreeSneakerStage({
  product,
  sectionIds,
  spinControlRef,
  onModelReady,
  onWebGLError,
}) {
  const canvasRef = useRef(null);
  const productRef = useRef(product);
  productRef.current = product;

  const updateAccentRef = useRef(null);

  useEffect(() => {
    if (updateAccentRef.current && product) {
      updateAccentRef.current(product);
    }
  }, [product]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      onWebGLError?.();
      return undefined;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(
      28,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      50,
    );
    camera.position.set(0, 0, 10);

    // Clean 3-point studio lighting
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
    keyLight.position.set(2.8, 3.8, 4.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(
      new THREE.Color(productRef.current?.accent || "#ff6700"),
      1.35,
    );
    rimLight.position.set(-3.4, 1.8, -2.6);
    scene.add(rimLight);

    const coolBackLight = new THREE.DirectionalLight(0x9ec0ff, 0.85);
    coolBackLight.position.set(2.2, -1.6, -3.5);
    scene.add(coolBackLight);

    const placeGroup = new THREE.Group();
    const spinGroup = new THREE.Group();
    spinGroup.rotation.y = Math.PI * 0.36; // Clean 3/4 sneaker profile on arrival
    placeGroup.add(spinGroup);
    scene.add(placeGroup);

    // Subtle floating glow shadow & thin metallic orbit halo under the 3D sneaker
    let shadowTex = createGlowShadowTexture(productRef.current?.accent);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
    });
    const shadowDisc = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5), shadowMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = -0.68;
    placeGroup.add(shadowDisc);

    const haloMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(productRef.current?.accent || "#ff6700"),
      emissive: new THREE.Color(productRef.current?.accent || "#ff6700"),
      emissiveIntensity: 0.75,
      metalness: 0.9,
      roughness: 0.18,
      transparent: true,
      opacity: 0.65,
    });
    const orbitHalo = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.011, 16, 128),
      haloMat,
    );
    orbitHalo.rotation.set(Math.PI / 2.25, 0.18, 0);
    orbitHalo.position.y = -0.34;
    spinGroup.add(orbitHalo);

    // Sneaker container normalized to ~2.0 world units height/span
    const modelHolder = new THREE.Group();
    spinGroup.add(modelHolder);
    const modelHeight = 2.0;

    let modelLoadedAt = 0;
    let disposed = false;

    const loader = new GLTFLoader();
    loader.load(
      MODEL_URL,
      (gltf) => {
        if (disposed) return;
        const root = gltf.scene;

        // Enhance PBR reflections slightly without distorting authentic shoe textures
        root.traverse((obj) => {
          if (obj.isMesh && obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((mat) => {
              mat.envMapIntensity = 1.25;
              mat.needsUpdate = true;
            });
          }
        });

        // Compute true bounding box to center and scale cleanly
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        root.position.sub(center);
        const maxSpan = Math.max(size.x, size.y, size.z, 0.001);
        const normalizeScale = 2.15 / maxSpan;
        root.scale.setScalar(normalizeScale);

        modelHolder.add(root);
        modelLoadedAt = performance.now();
        onModelReady?.();
      },
      undefined,
      () => {
        if (!disposed) {
          onWebGLError?.();
        }
      },
    );

    updateAccentRef.current = (nextProduct) => {
      if (!nextProduct) return;
      const accentColor = new THREE.Color(nextProduct.accent || "#ff6700");
      rimLight.color.copy(accentColor);
      haloMat.color.copy(accentColor);
      haloMat.emissive.copy(accentColor);

      const nextShadow = createGlowShadowTexture(nextProduct.accent);
      shadowMat.map = nextShadow;
      shadowMat.needsUpdate = true;
      shadowTex.dispose();
      shadowTex = nextShadow;
    };

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const targetSpeed = (Math.PI * 2) / 8; // Smooth 8s turntable rotation
    let currentSpeed = reducedMotion ? 0 : targetSpeed;
    let nudgeRemaining = 0;
    let isDragging = false;
    let lastTime = performance.now();

    const currentPose = { ...DESKTOP_POSES[0] };
    let poseInitialized = false;

    if (spinControlRef) {
      spinControlRef.current = {
        nudge: (radians) => {
          nudgeRemaining += radians;
        },
        setDragDelta: (dx) => {
          isDragging = true;
          spinGroup.rotation.y += dx * 0.012;
          currentSpeed = dx * 0.012 * 60;
        },
        endDrag: () => {
          isDragging = false;
        },
      };
    }

    function onResize() {
      if (!renderer) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
      camera.updateProjectionMatrix();
    }
    window.addEventListener("resize", onResize);

    let rafId = 0;
    function tick(now) {
      rafId = window.requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const smallScreen =
        window.innerWidth < 860 ||
        window.innerWidth / Math.max(1, window.innerHeight) < 0.8;
      const anchors = smallScreen ? MOBILE_POSES : DESKTOP_POSES;

      const tops = sectionIds.map((id) => {
        const el = document.getElementById(id);
        return el ? el.offsetTop : 0;
      });
      const scrollY = window.scrollY || window.pageYOffset || 0;

      let seg = 0;
      for (let i = 0; i < tops.length - 1; i += 1) {
        if (scrollY >= tops[i]) seg = i;
      }
      const span = Math.max(1, tops[seg + 1] - tops[seg]);
      const u = clamp01((scrollY - tops[seg]) / span);
      const k = easeInOutCubic(clamp01((u - 0.04) / 0.68));

      const fromPose = anchors[seg] || anchors[0];
      const toPose = anchors[Math.min(anchors.length - 1, seg + 1)] || fromPose;

      const targetX = lerp(fromPose.x, toPose.x, k);
      let targetY = lerp(fromPose.y, toPose.y, k);
      const targetH = lerp(fromPose.h, toPose.h, k);
      const targetRoll = lerp(fromPose.roll, toPose.roll, k);
      const targetPitch = lerp(fromPose.pitch, toPose.pitch, k);

      if (tops.length >= 4 && scrollY > tops[3]) {
        targetY -= (scrollY - tops[3]) / Math.max(1, window.innerHeight);
      }

      // Opening rise animation once GLB arrives
      let introOffset = 0;
      if (!reducedMotion && modelLoadedAt > 0) {
        const elapsedSinceLoad = (now - modelLoadedAt) / 1000;
        if (elapsedSinceLoad < 0.95) {
          const riseT = clamp01(elapsedSinceLoad / 0.95);
          introOffset = (1 - easeOutCubic(riseT)) * 0.72;
        }
      }

      if (!poseInitialized || reducedMotion) {
        currentPose.x = targetX;
        currentPose.y = targetY;
        currentPose.h = targetH;
        currentPose.roll = targetRoll;
        currentPose.pitch = targetPitch;
        poseInitialized = true;
      } else {
        const damp = 1 - Math.exp(-dt * 8.5);
        currentPose.x = lerp(currentPose.x, targetX, damp);
        currentPose.y = lerp(currentPose.y, targetY, damp);
        currentPose.h = lerp(currentPose.h, targetH, damp);
        currentPose.roll = lerp(currentPose.roll, targetRoll, damp);
        currentPose.pitch = lerp(currentPose.pitch, targetPitch, damp);
      }

      const vHeight =
        2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
      const vWidth = vHeight * camera.aspect;

      placeGroup.position.set(
        (currentPose.x - 0.5) * vWidth,
        -((currentPose.y + introOffset) - 0.5) * vHeight,
        0,
      );
      const scale = (currentPose.h * vHeight) / modelHeight;
      placeGroup.scale.setScalar(scale);
      placeGroup.rotation.set(
        THREE.MathUtils.degToRad(currentPose.pitch),
        0,
        THREE.MathUtils.degToRad(currentPose.roll),
      );

      if (!reducedMotion) {
        if (!isDragging) {
          currentSpeed = lerp(currentSpeed, targetSpeed, 1 - Math.exp(-dt * 2.4));
          spinGroup.rotation.y += currentSpeed * dt;
        }
        if (Math.abs(nudgeRemaining) > 0.0005) {
          const step = nudgeRemaining * (1 - Math.exp(-dt * 7));
          spinGroup.rotation.y += step;
          nudgeRemaining -= step;
        }
        // Subtle weightless float on the shoe
        const t = now * 0.0018;
        modelHolder.position.y = Math.sin(t) * 0.045;
        orbitHalo.rotation.z += dt * 0.4;
      }

      renderer.render(scene, camera);
    }

    rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      if (spinControlRef) spinControlRef.current = null;
      shadowTex.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
  }, [onModelReady, onWebGLError, sectionIds, spinControlRef]);

  return <canvas aria-hidden="true" className="legends-3d-canvas" ref={canvasRef} />;
}
