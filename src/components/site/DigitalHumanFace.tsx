import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { ChevronDown, ChevronUp, Sliders } from "lucide-react";
import type { FaceCustomization, FaceState } from "./face-types";

interface DigitalHumanFaceProps {
  state: FaceState;
  speechAmplitude: number; // 0.0 to 1.0 strictly from real TTS / audio activity
  customization: FaceCustomization;
  onUpdateCustomization?: (next: FaceCustomization) => void;
  compact?: boolean;
  interactiveControls?: boolean;
}

interface JawVertexBinding {
  index: number;
  baseX: number;
  baseY: number;
  baseZ: number;
  jawWeight: number;
  smileWeight: number;
  browWeight: number;
}

// Anatomical procedural sculpting function transforming a subdivided sphere into human head proportions
function sculptHumanHeadVertex(nx: number, ny: number, nz: number): [number, number, number] {
  // Base cranial proportions (human head aspect ratio: width ~0.78, height ~1.12, depth ~0.92)
  let x = nx * 0.82;
  const y = ny * 1.12;
  let z = nz * 0.92;

  // Taper lower face toward jawline and chin
  if (y < 0.15) {
    const jawTaper = Math.max(0.46, 1.0 - Math.pow((0.15 - y) * 0.68, 1.25));
    x *= jawTaper;
    z *= Math.max(0.58, 1.0 - (0.15 - y) * 0.36);
  }

  // Sculpt neck transition at very bottom
  if (y < -0.78) {
    const neckBlend = Math.min(1, (-0.78 - y) * 2.8);
    x *= 1 - neckBlend * 0.32;
    z *= 1 - neckBlend * 0.25;
  }

  // Front facial features (z > 0.15)
  if (z > 0.1) {
    const frontFactor = Math.max(0, Math.min(1, (z - 0.1) / 0.82));

    // Flatten facial plane slightly compared to sphere
    z -= frontFactor * 0.08;

    // Supraorbital brow ridge (y around 0.28)
    const browBand = Math.exp(-Math.pow((y - 0.29) / 0.09, 2)) * Math.exp(-Math.pow(x / 0.52, 2));
    z += browBand * 0.085 * frontFactor;

    // Orbital eye sockets (indent around x = +-0.26, y = 0.18)
    const leftEyeDist = Math.hypot((x + 0.26) / 0.15, (y - 0.18) / 0.1);
    const rightEyeDist = Math.hypot((x - 0.26) / 0.15, (y - 0.18) / 0.1);
    const eyeSocket = Math.exp(-leftEyeDist * leftEyeDist) + Math.exp(-rightEyeDist * rightEyeDist);
    z -= eyeSocket * 0.135 * frontFactor;

    // Zygomatic cheekbones (x = +-0.42, y = 0.02)
    const cheek =
      (Math.exp(-Math.pow((x + 0.4) / 0.18, 2)) + Math.exp(-Math.pow((x - 0.4) / 0.18, 2))) *
      Math.exp(-Math.pow((y - 0.03) / 0.15, 2));
    z += cheek * 0.065 * frontFactor;
    x += Math.sign(x) * cheek * 0.035 * frontFactor;

    // Nasal bridge and nose tip (x near 0, y from 0.22 down to -0.14)
    if (y < 0.26 && y > -0.2) {
      const noseProfileY = Math.max(0, 1 - Math.abs((y - 0.01) / 0.23));
      const noseTipBoost = Math.exp(-Math.pow((y + 0.08) / 0.075, 2));
      const noseWidth = 0.085 + (0.22 - y) * 0.06;
      const noseCenter = Math.exp(-Math.pow(x / noseWidth, 2));
      z += noseCenter * (noseProfileY * 0.14 + noseTipBoost * 0.13) * frontFactor;
    }

    // Upper & lower lips contour (y around -0.28 and -0.35)
    const mouthWidthEnv = Math.exp(-Math.pow(x / 0.2, 2));
    const upperLip = Math.exp(-Math.pow((y + 0.27) / 0.038, 2)) * mouthWidthEnv;
    const lowerLip = Math.exp(-Math.pow((y + 0.35) / 0.042, 2)) * mouthWidthEnv;
    const lipPartCrease = Math.exp(-Math.pow((y + 0.31) / 0.018, 2)) * mouthWidthEnv;
    z += (upperLip * 0.075 + lowerLip * 0.07 - lipPartCrease * 0.055) * frontFactor;

    // Mental protuberance (chin projection around y = -0.56)
    const chin = Math.exp(-Math.pow((y + 0.56) / 0.11, 2)) * Math.exp(-Math.pow(x / 0.19, 2));
    z += chin * 0.08 * frontFactor;
  }

  // Cranial back volume
  if (z < -0.1 && y > 0) {
    z -= 0.06 * Math.exp(-Math.pow((y - 0.35) / 0.45, 2));
  }

  return [x, y, z];
}

// Reusable module-scope math objects for zero-GC animation loop
const _targetFaceColor = new THREE.Color();
const _targetEyeColor = new THREE.Color();
const _currentFaceColor = new THREE.Color("#E2E8F0");
const _currentEyeColor = new THREE.Color("#38BDF8");

const STATE_METADATA: Record<FaceState, { label: string; accentHex: string; description: string }> =
  {
    idle: {
      label: "Idle Presence",
      accentHex: "#E2E8F0",
      description: "Calm breathing equilibrium & natural ocular tracking",
    },
    listening: {
      label: "Listening",
      accentHex: "#38BDF8",
      description: "Microphone active — electric cyan acoustic focus",
    },
    thinking: {
      label: "Reasoning",
      accentHex: "#38BDF8",
      description: "Neural particle lattice active during inference",
    },
    speaking: {
      label: "Speaking",
      accentHex: "#E4E7EC",
      description: "Real-time jaw & lip kinematics synchronized to voice output",
    },
    happy: {
      label: "Composed Warmth",
      accentHex: "#38BDF8",
      description: "Elevated zygomatic contour & bright iris response",
    },
    serious: {
      label: "Focused Precision",
      accentHex: "#94A3B8",
      description: "Lowered supraorbital ridge & locked analytical gaze",
    },
    error: {
      label: "Diagnostic Alert",
      accentHex: "#F87171",
      description: "Restrained warning illumination — awaiting attention",
    },
    executing: {
      label: "Task Execution",
      accentHex: "#38BDF8",
      description: "Active multi-step workflow & collar ring rotation",
    },
    private: {
      label: "Private Mode",
      accentHex: "#A78BFA",
      description: "Stealth violet enclave — local session isolation",
    },
  };

export const DigitalHumanFace: React.FC<DigitalHumanFaceProps> = ({
  state,
  speechAmplitude,
  customization,
  onUpdateCustomization,
  compact = false,
  interactiveControls = true,
}) => {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const [webglFallback, setWebglFallback] = useState<string | null>(null);
  const [hudCollapsed, setHudCollapsed] = useState<boolean>(true);

  // Store reactive props in refs so React updates never tear down WebGL context
  const stateRef = useRef<FaceState>(state);
  const amplitudeRef = useRef<number>(speechAmplitude);
  const customRef = useRef<FaceCustomization>(customization);
  const pointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    amplitudeRef.current = speechAmplitude;
  }, [speechAmplitude]);

  useEffect(() => {
    customRef.current = customization;
  }, [customization]);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    setWebglFallback(null);

    // 1. Acquire a real WebGL context on the target canvas BEFORE instantiating THREE.WebGLRenderer.
    // Reusing the validated context avoids double-allocation failures and suppresses Three.js
    // console error spam when drivers lack WebGL support (e.g. headless/EGL failures).
    const renderCanvas = document.createElement("canvas");
    const attrPresets: WebGLContextAttributes[] = [
      { alpha: true, antialias: true, powerPreference: "high-performance" },
      { alpha: true, antialias: false, powerPreference: "default" },
      { alpha: true, antialias: false, failIfMajorPerformanceCaveat: false },
    ];

    let gl: WebGL2RenderingContext | WebGLRenderingContext | null = null;
    for (const attrs of attrPresets) {
      try {
        gl =
          (renderCanvas.getContext("webgl2", attrs) as WebGL2RenderingContext | null) ||
          (renderCanvas.getContext("webgl", attrs) as WebGLRenderingContext | null) ||
          (renderCanvas.getContext("experimental-webgl", attrs) as WebGLRenderingContext | null);
        if (gl && !gl.isContextLost()) {
          break;
        }
        gl = null;
      } catch {
        gl = null;
      }
    }

    if (!gl) {
      setWebglFallback(
        "Hardware WebGL acceleration unavailable — rendering precision 2D vector presence.",
      );
      return;
    }

    let isSoftwareGl = false;
    try {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) ?? "");
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      isSoftwareGl = false;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: renderCanvas,
        context: gl,
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: isSoftwareGl ? "default" : "high-performance",
      });
    } catch {
      setWebglFallback("Unable to initialize WebGLRenderer — fallback mode active.");
      return;
    }

    const width = container.clientWidth || 600;
    const height = container.clientHeight || 520;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);

    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFallback("WebGL context suspended by display driver — fallback active.");
    };
    const onContextRestored = () => {
      setWebglFallback(null);
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);

    // 2. Scene, Camera, Studio Environment & Balanced 3-Point Lighting
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x060709, 0.14);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 50);
    camera.position.set(0, 0.05, 4.1);
    camera.lookAt(0, 0.02, 0);

    let envTarget: THREE.WebGLRenderTarget | null = null;
    try {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
      pmremGenerator.dispose();
    } catch {
      envTarget = null;
    }

    const hemiLight = new THREE.HemisphereLight(0xe2e8f0, 0x0f172a, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xf8fafc, 1.85);
    keyLight.position.set(2.2, 2.6, 3.4);
    scene.add(keyLight);

    const cyanRimLight = new THREE.DirectionalLight(0x38bdf8, 1.45);
    cyanRimLight.position.set(-2.6, 1.2, -2.2);
    scene.add(cyanRimLight);

    const underFillLight = new THREE.PointLight(0x38bdf8, 0.9, 6);
    underFillLight.position.set(0, -1.6, 1.8);
    scene.add(underFillLight);

    // 3. Composite Multi-Part Procedural Human Head Group
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const headGroup = new THREE.Group();
    rootGroup.add(headGroup);

    // Part A: Sculpted Human Head Geometry (Subdivided Icosahedron deformed to human anatomy)
    const detailLevel =
      customRef.current.particleDensity === "low"
        ? 3
        : customRef.current.particleDensity === "high"
          ? 5
          : 4;
    const headGeo = new THREE.IcosahedronGeometry(1.0, detailLevel);
    const posAttr = headGeo.getAttribute("position");
    const jawBindings: JawVertexBinding[] = [];

    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      const len = Math.hypot(vx, vy, vz) || 1;
      const [sx, sy, sz] = sculptHumanHeadVertex(vx / len, vy / len, vz / len);
      posAttr.setXYZ(i, sx, sy, sz);

      // Compute articulable weights for lower lip/jaw, smile corners, and brow ridge
      const frontMask = sz > 0.15 ? Math.min(1, (sz - 0.15) * 1.8) : 0;
      const jawWeight =
        sy < -0.305 && sy > -0.78
          ? frontMask * Math.exp(-Math.pow(sx / 0.34, 2)) * Math.min(1, (-0.305 - sy) * 4.2 + 0.35)
          : 0;
      const smileWeight =
        frontMask *
        Math.exp(-Math.pow((Math.abs(sx) - 0.19) / 0.08, 2)) *
        Math.exp(-Math.pow((sy + 0.29) / 0.08, 2));
      const browWeight =
        frontMask * Math.exp(-Math.pow((sy - 0.28) / 0.07, 2)) * Math.exp(-Math.pow(sx / 0.42, 2));

      if (jawWeight > 0.01 || smileWeight > 0.01 || browWeight > 0.01) {
        jawBindings.push({
          index: i,
          baseX: sx,
          baseY: sy,
          baseZ: sz,
          jawWeight,
          smileWeight,
          browWeight,
        });
      }
    }
    headGeo.computeVertexNormals();

    // Inner obsidian-titanium sculpted core
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0x0d1017,
      metalness: 0.88,
      roughness: 0.24,
      clearcoat: 0.7,
      clearcoatRoughness: 0.2,
    });
    const coreMesh = new THREE.Mesh(headGeo, coreMat);
    coreMesh.scale.setScalar(0.982);
    headGroup.add(coreMesh);

    // Part B: Connected Neural Wireframe Lattice overlay
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      wireframe: true,
      transparent: true,
      opacity: customRef.current.wireframeOpacity,
      depthWrite: false,
    });
    const wireMesh = new THREE.Mesh(headGeo, wireMat);
    wireMesh.scale.setScalar(1.002);
    headGroup.add(wireMesh);

    // Part C: Facial Surface Vertex Particle Nodes
    const surfacePointsMat = new THREE.PointsMaterial({
      color: 0xe2e8f0,
      size: isSoftwareGl ? 0.022 : 0.019,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.88,
    });
    const surfacePoints = new THREE.Points(headGeo, surfacePointsMat);
    surfacePoints.scale.setScalar(1.008);
    headGroup.add(surfacePoints);

    // Part D: Articulated Left & Right Human Eyes + Eyelid Shields
    function createArticulatedEye(side: -1 | 1) {
      const eyeSocketGroup = new THREE.Group();
      eyeSocketGroup.position.set(side * 0.255, 0.178, 0.655);

      const scleraGeo = new THREE.SphereGeometry(0.082, 20, 16);
      const scleraMat = new THREE.MeshPhysicalMaterial({
        color: 0x1e2430,
        metalness: 0.65,
        roughness: 0.15,
        clearcoat: 1.0,
      });
      const sclera = new THREE.Mesh(scleraGeo, scleraMat);
      eyeSocketGroup.add(sclera);

      const irisGeo = new THREE.RingGeometry(0.018, 0.044, 24);
      const irisMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
      });
      const iris = new THREE.Mesh(irisGeo, irisMat);
      iris.position.z = 0.078;
      eyeSocketGroup.add(iris);

      const pupilGeo = new THREE.CircleGeometry(0.017, 16);
      const pupilMat = new THREE.MeshBasicMaterial({ color: 0x030407 });
      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.z = 0.08;
      eyeSocketGroup.add(pupil);

      // Upper eyelid shutter for smooth realistic blinking
      const eyelidGeo = new THREE.SphereGeometry(0.087, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
      const eyelidMat = new THREE.MeshStandardMaterial({
        color: 0x0b0e14,
        metalness: 0.85,
        roughness: 0.3,
      });
      const eyelid = new THREE.Mesh(eyelidGeo, eyelidMat);
      eyelid.rotation.x = -Math.PI * 0.48;
      eyeSocketGroup.add(eyelid);

      return { eyeSocketGroup, irisMat, eyelid };
    }

    const leftEye = createArticulatedEye(-1);
    const rightEye = createArticulatedEye(1);
    headGroup.add(leftEye.eyeSocketGroup);
    headGroup.add(rightEye.eyeSocketGroup);

    // Part E: Sculpted Cervical Collar & Architectural Neck Base Rings
    const collarGroup = new THREE.Group();
    collarGroup.position.set(0, -1.04, -0.05);
    rootGroup.add(collarGroup);

    const neckPoints = [
      new THREE.Vector2(0.32, 0.24),
      new THREE.Vector2(0.29, 0.04),
      new THREE.Vector2(0.38, -0.14),
      new THREE.Vector2(0.56, -0.26),
    ];
    const neckGeo = new THREE.LatheGeometry(neckPoints, 28);
    const neckMat = new THREE.MeshStandardMaterial({
      color: 0x131720,
      metalness: 0.92,
      roughness: 0.38,
      wireframe: false,
    });
    const neckMesh = new THREE.Mesh(neckGeo, neckMat);
    collarGroup.add(neckMesh);

    const outerRingGeo = new THREE.TorusGeometry(0.64, 0.014, 12, 56);
    const outerRingMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.45,
      metalness: 0.8,
      roughness: 0.2,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = Math.PI * 0.47;
    outerRing.position.y = -0.18;
    collarGroup.add(outerRing);

    const innerRingGeo = new THREE.TorusGeometry(0.48, 0.01, 10, 48);
    const innerRingMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.95,
      roughness: 0.15,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = Math.PI * 0.47;
    innerRing.position.y = -0.08;
    collarGroup.add(innerRing);

    // Part F: Orbital Synaptic Halo Particles (active during reasoning / execution)
    const haloCount = isSoftwareGl ? 90 : 180;
    const haloGeo = new THREE.BufferGeometry();
    const haloPositions = new Float32Array(haloCount * 3);
    for (let i = 0; i < haloCount; i++) {
      const angle = (i / haloCount) * Math.PI * 2;
      const radius = 1.18 + (i % 7) * 0.08;
      const ySpread = ((i % 13) / 13 - 0.5) * 1.65;
      haloPositions[i * 3] = Math.cos(angle) * radius;
      haloPositions[i * 3 + 1] = ySpread;
      haloPositions[i * 3 + 2] = Math.sin(angle) * radius * 0.72;
    }
    haloGeo.setAttribute("position", new THREE.BufferAttribute(haloPositions, 3));
    const haloMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.022,
      transparent: true,
      opacity: 0.35,
      sizeAttenuation: true,
    });
    const haloPoints = new THREE.Points(haloGeo, haloMat);
    rootGroup.add(haloPoints);

    // Grounding radial contact shadow plane
    const shadowPlaneGeo = new THREE.CircleGeometry(0.95, 32);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      color: 0x020305,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.35;
    rootGroup.add(shadowPlane);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer tracking for subtle natural head/eye responsiveness
    const handlePointerMove = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
      pointerRef.current.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerRef.current.y = THREE.MathUtils.clamp(ny, -1, 1);
    };
    window.addEventListener("pointermove", handlePointerMove, { passive: true });

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(120, Math.floor(entry.contentRect.width));
      const h = Math.max(120, Math.floor(entry.contentRect.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Animation & Kinematics Loop (with visibility pause, reduced-motion, and software-WebGL fenceSync)
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    const motionMedia =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let reducedMotion = Boolean(motionMedia?.matches);
    const handleMotionChange = (ev: MediaQueryListEvent) => {
      reducedMotion = ev.matches;
    };
    motionMedia?.addEventListener?.("change", handleMotionChange);

    let pageHidden = typeof document !== "undefined" ? document.hidden : false;

    let smoothedJaw = 0;
    let smoothedSmile = 0;
    let smoothedBrow = 0;
    let smoothedScale = customRef.current.faceScale;
    let nextBlinkTime = 2.4;
    let blinkProgress = 0;
    let saccadeX = 0;
    let saccadeY = 0;
    let nextSaccadeTime = 1.8;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === "function") {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 6);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function scheduleNextFrame() {
      if (disposed || pageHidden) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    function tick() {
      if (disposed || pageHidden) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();

      const activeState = stateRef.current;
      const cfg = customRef.current;
      const intensity = reducedMotion ? 0 : cfg.animationIntensity;

      // Determine state-driven color & expression targets
      _targetFaceColor.set(cfg.faceColor);
      _targetEyeColor.set(cfg.eyeColor);

      if (activeState === "listening") {
        _targetFaceColor.set("#38BDF8");
        _targetEyeColor.set("#38BDF8");
      } else if (activeState === "thinking" || activeState === "executing") {
        _targetEyeColor.set("#38BDF8");
      } else if (activeState === "private") {
        _targetFaceColor.set("#A78BFA");
        _targetEyeColor.set("#A78BFA");
      } else if (activeState === "error") {
        _targetFaceColor.set("#F87171");
        _targetEyeColor.set("#F87171");
      }

      _currentFaceColor.lerp(_targetFaceColor, 1 - Math.exp(-5 * dt));
      _currentEyeColor.lerp(_targetEyeColor, 1 - Math.exp(-6 * dt));

      surfacePointsMat.color.copy(_currentFaceColor);
      wireMat.color.copy(_currentFaceColor);
      wireMat.opacity = cfg.wireframeOpacity;
      leftEye.irisMat.color.copy(_currentEyeColor);
      rightEye.irisMat.color.copy(_currentEyeColor);
      outerRingMat.color.copy(_currentEyeColor);
      outerRingMat.emissive.copy(_currentEyeColor);
      haloMat.color.copy(_currentEyeColor);
      haloPoints.visible = cfg.visualEffects;

      // Scale damping
      smoothedScale = THREE.MathUtils.damp(smoothedScale, cfg.faceScale, 5, dt);
      rootGroup.scale.setScalar(smoothedScale);

      // Subtle breathing & natural head posture
      const breathY = Math.sin(elapsed * 1.45) * 0.022 * intensity;
      rootGroup.position.y = breathY;

      let targetHeadYaw = pointerRef.current.x * 0.16 * intensity;
      let targetHeadPitch = -pointerRef.current.y * 0.11 * intensity;

      if (activeState === "thinking") {
        targetHeadYaw += 0.12 * Math.sin(elapsed * 0.9);
        targetHeadPitch -= 0.06;
      } else if (activeState === "listening") {
        targetHeadPitch += 0.04; // subtle attentive nod forward
      } else if (activeState === "error") {
        targetHeadYaw = Math.sin(elapsed * 9) * 0.025 * Math.exp(-(elapsed % 3));
      }

      headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, targetHeadYaw, 4.5, dt);
      headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, targetHeadPitch, 4.5, dt);
      headGroup.rotation.z = THREE.MathUtils.damp(
        headGroup.rotation.z,
        Math.sin(elapsed * 0.7) * 0.02 * intensity,
        3,
        dt,
      );

      // Natural eye micro-saccades & blinking
      if (elapsed > nextSaccadeTime) {
        saccadeX = (Math.random() - 0.5) * 0.08;
        saccadeY = (Math.random() - 0.5) * 0.05;
        nextSaccadeTime = elapsed + 1.4 + Math.random() * 2.5;
      }

      const eyeYaw = pointerRef.current.x * 0.22 + saccadeX;
      const eyePitch = -pointerRef.current.y * 0.16 + saccadeY;
      leftEye.eyeSocketGroup.rotation.y = THREE.MathUtils.damp(
        leftEye.eyeSocketGroup.rotation.y,
        eyeYaw,
        10,
        dt,
      );
      leftEye.eyeSocketGroup.rotation.x = THREE.MathUtils.damp(
        leftEye.eyeSocketGroup.rotation.x,
        eyePitch,
        10,
        dt,
      );
      rightEye.eyeSocketGroup.rotation.y = leftEye.eyeSocketGroup.rotation.y;
      rightEye.eyeSocketGroup.rotation.x = leftEye.eyeSocketGroup.rotation.x;

      if (elapsed > nextBlinkTime) {
        blinkProgress += dt * 11;
        if (blinkProgress >= Math.PI) {
          blinkProgress = 0;
          nextBlinkTime = elapsed + 2.8 + Math.random() * 3.6;
        }
      }
      const lidClose = Math.sin(blinkProgress);
      const lidAngle = THREE.MathUtils.lerp(-Math.PI * 0.48, 0.06, lidClose);
      leftEye.eyelid.rotation.x = lidAngle;
      rightEye.eyelid.rotation.x = lidAngle;

      // Real Speech-Synchronized Mouth & Expression Deformation (zero random jaw motion when silent!)
      const targetJaw =
        activeState === "speaking" ? THREE.MathUtils.clamp(amplitudeRef.current, 0, 1) * 0.145 : 0;
      const targetSmile = activeState === "happy" ? 1.0 : activeState === "listening" ? 0.25 : 0;
      const targetBrow =
        activeState === "serious" || activeState === "executing"
          ? -1.0
          : activeState === "thinking"
            ? 0.45
            : 0;

      smoothedJaw = THREE.MathUtils.damp(smoothedJaw, targetJaw, 22, dt);
      smoothedSmile = THREE.MathUtils.damp(smoothedSmile, targetSmile, 6, dt);
      smoothedBrow = THREE.MathUtils.damp(smoothedBrow, targetBrow, 6, dt);

      if (
        Math.abs(smoothedJaw) > 0.0005 ||
        Math.abs(smoothedSmile) > 0.001 ||
        Math.abs(smoothedBrow) > 0.001
      ) {
        for (const b of jawBindings) {
          const nx = b.baseX + Math.sign(b.baseX) * b.smileWeight * smoothedSmile * 0.022;
          const ny =
            b.baseY -
            b.jawWeight * smoothedJaw +
            b.smileWeight * smoothedSmile * 0.032 +
            b.browWeight * smoothedBrow * 0.028;
          const nz = b.baseZ - b.jawWeight * smoothedJaw * 0.24;
          posAttr.setXYZ(b.index, nx, ny, nz);
        }
        posAttr.needsUpdate = true;
      }

      // Collar & Synaptic Halo Motion
      const haloSpeed = activeState === "thinking" || activeState === "executing" ? 0.65 : 0.14;
      haloPoints.rotation.y += dt * haloSpeed * intensity;
      haloMat.opacity = activeState === "thinking" || activeState === "executing" ? 0.68 : 0.26;
      outerRing.rotation.z +=
        dt * (activeState === "executing" ? 0.9 : 0.2) * (reducedMotion ? 0 : 1);
      innerRing.rotation.z -= dt * 0.15 * (reducedMotion ? 0 : 1);

      renderer.render(scene, camera);
      scheduleNextFrame();
    }

    const handleVisibilityChange = () => {
      pageHidden = document.hidden;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (!pageHidden && !disposed) {
        clock.getDelta();
        tick();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    if (!pageHidden) {
      tick();
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      motionMedia?.removeEventListener?.("change", handleMotionChange);
      window.removeEventListener("pointermove", handlePointerMove);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);

      headGeo.dispose();
      coreMat.dispose();
      wireMat.dispose();
      surfacePointsMat.dispose();
      neckGeo.dispose();
      neckMat.dispose();
      outerRingGeo.dispose();
      outerRingMat.dispose();
      innerRingGeo.dispose();
      innerRingMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      envTarget?.dispose();
      renderer.dispose();
    };
  }, [customization.particleDensity]);

  const meta = STATE_METADATA[state];

  return (
    <div
      className={`relative w-full h-full overflow-hidden select-none ${
        state === "private" ? "bg-[#0B0714]" : "bg-[#060709]"
      }`}
    >
      {/* Subtle Radial Atmospheric Lighting */}
      <div
        className="pointer-events-none absolute inset-0 opacity-35 transition-opacity duration-500"
        style={{
          background: `radial-gradient(circle at 50% 44%, ${meta.accentHex}1F 0%, transparent 64%)`,
        }}
      />

      {/* Top-Left Minimal State Spec Overlay (Zero Pulsating Dots) */}
      <div className="pointer-events-none absolute top-4 left-5 z-10 flex flex-col gap-0.5">
        <div className="flex items-center gap-2 text-xs font-mono tracking-wider text-[#E4E7EC]">
          <span>{meta.label}</span>
          <span className="text-[#94A3B8]">·</span>
          <span className="text-[#94A3B8] tabular-nums">
            {state === "speaking"
              ? `Voice Sync ${Math.round(speechAmplitude * 100)}%`
              : `${customization.particleDensity} mesh`}
          </span>
        </div>
        {!compact && <p className="text-xs text-[#94A3B8] max-w-xs">{meta.description}</p>}
      </div>

      {/* Isolated 3D WebGL Mount Container */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {/* Graceful Hardware Acceleration Fallback (Rule #14) */}
      {webglFallback && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#060709]">
          <svg
            width="160"
            height="190"
            viewBox="0 0 160 190"
            fill="none"
            className="mb-4 opacity-90"
            aria-label="ONYX 2D Vector Presence Fallback"
          >
            <ellipse
              cx="80"
              cy="86"
              rx="52"
              ry="66"
              stroke={meta.accentHex}
              strokeWidth="1.4"
              strokeDasharray="4 4"
            />
            <ellipse
              cx="80"
              cy="86"
              rx="42"
              ry="56"
              stroke="#E2E8F0"
              strokeOpacity="0.45"
              strokeWidth="1"
            />
            <circle cx="62" cy="74" r="6" stroke={meta.accentHex} strokeWidth="1.6" />
            <circle cx="98" cy="74" r="6" stroke={meta.accentHex} strokeWidth="1.6" />
            <path
              d="M80 76 L80 100 L74 104"
              stroke="#E2E8F0"
              strokeOpacity="0.6"
              strokeWidth="1.2"
            />
            <line
              x1="64"
              y1="120"
              x2="96"
              y2="120"
              stroke={meta.accentHex}
              strokeWidth={2 + speechAmplitude * 6}
              strokeLinecap="round"
            />
          </svg>
          <p className="text-xs text-[#94A3B8] max-w-xs">{webglFallback}</p>
        </div>
      )}

      {/* Collapsible Bottom Dock for Real-Time Face Customization (No backdrop-blur over WebGL) */}
      {interactiveControls && !compact && onUpdateCustomization && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(92%,520px)]">
          <div className="flex justify-center mb-1">
            <button
              type="button"
              onClick={() => setHudCollapsed((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#0F1014] border border-[#262A33] text-xs text-[#E2E8F0] hover:border-[#38BDF8]/60 transition-colors whitespace-nowrap shrink-0"
            >
              <Sliders className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>{hudCollapsed ? "Customize Face" : "Hide Face Controls"}</span>
              {hudCollapsed ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {!hudCollapsed && (
            <div className="p-3.5 rounded-lg bg-[#0F1014] border border-[#262A33] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-[#94A3B8] mb-1">Mesh Finish</label>
                <div className="flex items-center gap-1.5">
                  {["#E2E8F0", "#38BDF8", "#A78BFA", "#94A3B8"].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onUpdateCustomization({ ...customization, faceColor: hex })}
                      aria-label={`Set mesh color ${hex}`}
                      className={`w-5 h-5 rounded border ${
                        customization.faceColor === hex
                          ? "border-white scale-110"
                          : "border-[#262A33]"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[#94A3B8] mb-1">Iris Hue</label>
                <div className="flex items-center gap-1.5">
                  {["#38BDF8", "#E4E7EC", "#A78BFA", "#34D399"].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => onUpdateCustomization({ ...customization, eyeColor: hex })}
                      aria-label={`Set iris color ${hex}`}
                      className={`w-5 h-5 rounded border ${
                        customization.eyeColor === hex
                          ? "border-white scale-110"
                          : "border-[#262A33]"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[#94A3B8] mb-1">
                  Scale ({customization.faceScale.toFixed(2)}x)
                </label>
                <input
                  type="range"
                  min={0.85}
                  max={1.2}
                  step={0.05}
                  value={customization.faceScale}
                  onChange={(e) =>
                    onUpdateCustomization({
                      ...customization,
                      faceScale: Number(e.target.value),
                    })
                  }
                  className="w-full accent-[#38BDF8]"
                />
              </div>

              <div>
                <label className="block text-[#94A3B8] mb-1">Particle Density</label>
                <select
                  value={customization.particleDensity}
                  onChange={(e) =>
                    onUpdateCustomization({
                      ...customization,
                      particleDensity: e.target.value as FaceCustomization["particleDensity"],
                    })
                  }
                  className="w-full bg-[#171A20] border border-[#262A33] rounded px-2 py-1 text-[#E2E8F0]"
                >
                  <option value="low">Low (iGPU Saver)</option>
                  <option value="balanced">Balanced</option>
                  <option value="high">High Detail</option>
                </select>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
