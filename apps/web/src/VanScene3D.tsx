import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import "./VanScene3D.css";

type AvatarAppearance = { skinTone: string; hairColor: string; outfitColor: string; hairStyle: "short" | "curly" | "long"; accessory: "none" | "glasses" | "cap" | "headphones" };
type Person = { id: string; seatIndex?: number; name: string; color: string; avatar?: AvatarAppearance; isOwner: boolean; connected?: boolean };
type GestureName = "wave" | "laugh" | "nod" | "sleep" | "cheer" | "highfive";
type GestureEvent = { gesture: GestureName; startedAt: number };
type CabinAmbience = { lights: boolean; windowShades: boolean; ventilation: "off" | "low" | "high"; radio: "off" | "ambient" | "lofi" };
type JourneyEnvironment = { weather: "auto" | "clear" | "rain" | "fog"; timeOfDay: "auto" | "day" | "dusk" | "night" };
type Props = {
  participants: Person[];
  capacity: number;
  count: number;
  currentParticipantId: string;
  journeyStartedAt: number | null;
  gestures: Record<string, GestureEvent>;
  cabinInteractions: Record<string, boolean>;
  onCabinInteraction: (interactionId: string, active: boolean) => void;
  ambience: CabinAmbience;
  environment: JourneyEnvironment;
  restStopOpen: boolean;
  restStopOpenedAt: number | null;
  journeyPausedDurationMs: number;
};
type Seat = { x: number; z: number; yaw: number; side: "left" | "right" | "front" };
type PhotoMemory = { id: string; dataUrl: string; createdAt: number };
const BENCH_Z = [-1.65, 0, 1.65];
const SEATS: Seat[] = [
  ...BENCH_Z.map((z) => ({ x: -2.02, z, yaw: -Math.PI / 2, side: "left" as const })),
  ...BENCH_Z.map((z) => ({ x: 2.02, z, yaw: Math.PI / 2, side: "right" as const })),
  { x: 1.12, z: -3.28, yaw: 0, side: "front" },
];

export default function VanScene3D({ participants, capacity, count, currentParticipantId, journeyStartedAt, gestures, cabinInteractions, onCabinInteraction, ambience, environment, restStopOpen, restStopOpenedAt, journeyPausedDurationMs }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [looking, setLooking] = useState(false);
  const [photoReady, setPhotoReady] = useState(false);
  const [memories, setMemories] = useState<PhotoMemory[]>([]);
  const [memoriesOpen, setMemoriesOpen] = useState(false);
  const photoDbRef = useRef<IDBDatabase | null>(null);
  const [journeyPhase, setJourneyPhase] = useState("WAITING TO DEPART");
  const [interactionNotice, setInteractionNotice] = useState("");
  const interactionTimerRef = useRef<number | null>(null);
  const participantKey = JSON.stringify(participants.map(({ id, seatIndex, name, color, avatar, isOwner, connected }) => [id, seatIndex, name, color, avatar, isOwner, connected]));
  const resetRef = useRef<(() => void) | null>(null);
  const captureRef = useRef<(() => void) | null>(null);
  const zoomRef = useRef<((direction: -1 | 1) => void) | null>(null);
  const interactionActionsRef = useRef<Map<string, (active: boolean) => string>>(new Map());
  const journeyStartedAtRef = useRef<number | null>(journeyStartedAt);
  journeyStartedAtRef.current = journeyStartedAt;
  const gesturesRef = useRef(gestures);
  gesturesRef.current = gestures;
  const restStopOpenedAtRef = useRef(restStopOpenedAt);
  restStopOpenedAtRef.current = restStopOpenedAt;
  const journeyPausedDurationRef = useRef(journeyPausedDurationMs);
  journeyPausedDurationRef.current = journeyPausedDurationMs;
  const ambienceRef = useRef(ambience);
  ambienceRef.current = ambience;
  const environmentRef = useRef(environment);
  environmentRef.current = environment;
  const restStopOpenRef = useRef(restStopOpen);
  restStopOpenRef.current = restStopOpen;

  useEffect(() => {
    if (!("indexedDB" in window)) return;
    const request = window.indexedDB.open("vansantai7-memories", 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("photos")) database.createObjectStore("photos", { keyPath: "id" });
    };
    request.onsuccess = () => {
      const database = request.result;
      photoDbRef.current = database;
      const read = database.transaction("photos", "readonly").objectStore("photos").getAll();
      read.onsuccess = () => {
        const saved = (read.result as PhotoMemory[]).sort((a, b) => b.createdAt - a.createdAt);
        setMemories(saved.slice(0, 24));
      };
    };
    return () => {
      photoDbRef.current?.close();
      photoDbRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!journeyStartedAt) {
      setJourneyPhase("WAITING TO DEPART");
      return;
    }
    const updatePhase = () => {
      const now = Date.now();
      const pausedMs = journeyPausedDurationRef.current + (restStopOpenedAtRef.current === null ? 0 : now - restStopOpenedAtRef.current);
      const elapsed = Math.max(0, (now - journeyStartedAt - pausedMs) / 1000);
      const routeTime = elapsed % 240;
      const nextPhase = routeTime < 80 ? "MOONLIT FOREST ROAD"
        : routeTime < 150 ? "MOUNTAIN PASS"
        : routeTime < 175 ? "LAKESIDE REST STOP"
        : "RIVERSIDE ROAD";
      setJourneyPhase(current => current === nextPhase ? current : nextPhase);
    };
    updatePhase();
    const timer = window.setInterval(updatePhase, 1000);
    return () => window.clearInterval(timer);
  }, [journeyStartedAt, restStopOpen]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    setPhotoReady(false);

    const scene = new THREE.Scene();
    // Keep environment state objects stable: this code runs inside the render loop.
    const baseSkyColor = new THREE.Color("#182722");
    const duskSkyColor = new THREE.Color("#263b43");
    const daySkyColor = new THREE.Color("#9db8c2");
    const skyColor = baseSkyColor.clone();
    const environmentFog = new THREE.Fog("#182722", 24, 58);
    const forestWindowTint = new THREE.Color("#91b8a7");
    const mountainWindowTint = new THREE.Color("#9eb5bd");
    const riversideWindowTint = new THREE.Color("#83aaa8");
    scene.background = skyColor;
    scene.fog = environmentFog;
    const camera = new THREE.PerspectiveCamera(72, 1, 0.08, 100);
    const myIndex = participants.findIndex((person) => person.id === currentParticipantId);
    const myPerson = participants.find((person) => person.id === currentParticipantId);
    const mySeat = SEATS[myPerson?.seatIndex ?? Math.max(0, myIndex)] ?? SEATS[0]!;
    const myAppearance = myPerson?.avatar ?? { skinTone: "#d8b99a", hairColor: "#40342e", outfitColor: "#536b57", hairStyle: "short" as const };
    const homeYaw = mySeat.yaw;
    const homePitch = -0.035;
    const view = { yaw: homeYaw, pitch: homePitch, dragging: false, pointerX: 0, pointerY: 0 };
    // Place the eye point on the aisle-facing side of the seat, not inside its backrest.\n    // The front passenger seat faces -Z; side seats face the center aisle.\n    const cameraSeatOffset = mySeat.side === "front"\n      ? { x: 0, z: -0.62 }\n      : { x: mySeat.side === "left" ? 0.62 : -0.62, z: 0 };\n    camera.position.set(mySeat.x + cameraSeatOffset.x, 1.48, mySeat.z + cameraSeatOffset.z);
    camera.rotation.order = "YXZ";

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "low-power" });
      setWebglUnavailable(false);
    } catch {
      setWebglUnavailable(true);
      return;
    }
    // Keep the first-person scene comfortable on integrated GPUs: cap internal resolution
    // and use a smaller single-light shadow map instead of spending bandwidth on 1.35x pixels.
    const lowPowerDevice = (navigator.hardwareConcurrency || 4) <= 4 || ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 8;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPowerDevice ? 1 : 1.35));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    mount.appendChild(renderer.domElement);

    const material = (color: string, roughness = 0.82, metalness = 0) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness });

    // Small deterministic procedural surface maps add tactile detail without network assets.
    // Maps are shared by material families to keep texture memory predictable on integrated GPUs.
    const makeSurfaceMap = (kind: "wood" | "fabric" | "leather" | "metal", seed: number) => {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      const base = kind === "wood" ? "#8b6949" : kind === "fabric" ? "#687861" : kind === "leather" ? "#594333" : "#92958f";
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 256, 256);
      let state = seed >>> 0;
      const random = () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 4294967296;
      };
      if (kind === "wood") {
        for (let i = 0; i < 190; i += 1) {
          const y = random() * 256;
          ctx.strokeStyle = i % 5 === 0 ? "rgba(42,27,17,0.22)" : "rgba(235,198,145,0.10)";
          ctx.lineWidth = 0.35 + random() * 1.4;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.bezierCurveTo(70, y + (random() - 0.5) * 13, 180, y + (random() - 0.5) * 13, 256, y + (random() - 0.5) * 8);
          ctx.stroke();
        }
      } else if (kind === "fabric") {
        for (let i = 0; i < 256; i += 3) {
          ctx.strokeStyle = "rgba(235,229,207,0.10)";
          ctx.lineWidth = 0.7;
          ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
          ctx.strokeStyle = "rgba(24,36,29,0.13)";
          ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
        }
      } else if (kind === "leather") {
        for (let i = 0; i < 520; i += 1) {
          ctx.fillStyle = random() > 0.5 ? "rgba(235,205,170,0.08)" : "rgba(20,12,8,0.10)";
          ctx.beginPath(); ctx.arc(random() * 256, random() * 256, 0.35 + random() * 1.1, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        for (let i = 0; i < 90; i += 1) {
          const y = random() * 256;
          ctx.strokeStyle = "rgba(255,255,255,0.10)";
          ctx.lineWidth = 0.5 + random() * 1.2;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y + (random() - 0.5) * 3); ctx.stroke();
        }
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      return texture;
    };
    const woodMap = makeSurfaceMap("wood", 17);
    const fabricMap = makeSurfaceMap("fabric", 29);
    const leatherMap = makeSurfaceMap("leather", 41);
    const metalMap = makeSurfaceMap("metal", 53);
    const wood = material("#b18a61", 0.78);
    wood.map = woodMap;
    wood.bumpMap = woodMap;
    wood.bumpScale = 0.035;
    const woodLight = material("#d0ad7e", 0.66);
    woodLight.map = woodMap;
    woodLight.bumpMap = woodMap;
    woodLight.bumpScale = 0.018;
    const darkWood = material("#594333", 0.84);
    darkWood.map = woodMap;
    darkWood.bumpMap = woodMap;
    darkWood.bumpScale = 0.025;
    const sage = material("#71846a", 0.96);
    sage.map = fabricMap;
    sage.bumpMap = fabricMap;
    sage.bumpScale = 0.025;
    const sageLight = material("#87977b", 0.94);
    sageLight.map = fabricMap;
    sageLight.bumpMap = fabricMap;
    sageLight.bumpScale = 0.018;
    const brushedMetal = material("#9a9d96", 0.34, 0.78);
    brushedMetal.map = metalMap;
    brushedMetal.bumpMap = metalMap;
    brushedMetal.bumpScale = 0.012;
    const leather = material("#624b38", 0.58);
    leather.map = leatherMap;
    leather.bumpMap = leatherMap;
    leather.bumpScale = 0.012;
    const glass = new THREE.MeshPhysicalMaterial({
      color: "#a9c2bd", roughness: 0.12, metalness: 0.02, transparent: true, opacity: 0.19,
      transmission: 0.08, thickness: 0.08, clearcoat: 0.65, clearcoatRoughness: 0.12,
      side: THREE.DoubleSide, depthWrite: false,
    });
    const dark = material("#202d29", 0.72);
    // Reuse immutable box geometry for repeated cabin parts (drawers, trim, ribs and panels).
    // This reduces duplicate GPU buffers without merging meshes or changing their materials.
    const boxGeometryCache = new Map<string, THREE.BoxGeometry>();
    const addBox = (
      parent: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material,
      x: number, y: number, z: number, cast = true,
    ) => {
      const key = [w, h, d].map((value) => value.toFixed(4)).join(":");
      let geometry = boxGeometryCache.get(key);
      if (!geometry) {
        geometry = new THREE.BoxGeometry(w, h, d);
        boxGeometryCache.set(key, geometry);
      }
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = cast;
      mesh.receiveShadow = cast;
      parent.add(mesh);
      return mesh;
    };
    const addSphere = (parent: THREE.Object3D, radius: number, mat: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };

    scene.add(new THREE.HemisphereLight("#dbe8d8", "#44362b", 1.9));
    const cabinFill = new THREE.AmbientLight("#f3dfc5", 0.22);
    scene.add(cabinFill);
    const moon = new THREE.DirectionalLight("#bfd3d0", 1.45);
    moon.position.set(-7, 10, -9);
    moon.castShadow = true;
    moon.shadow.mapSize.set(lowPowerDevice ? 512 : 1024, lowPowerDevice ? 512 : 1024);
    moon.shadow.camera.near = 1;
    moon.shadow.camera.far = 28;
    moon.shadow.camera.left = -8;
    moon.shadow.camera.right = 8;
    moon.shadow.camera.top = 7;
    moon.shadow.camera.bottom = -5;
    moon.shadow.camera.updateProjectionMatrix();
    scene.add(moon);
    const cabinGlow = new THREE.PointLight("#ffc98c", ambienceRef.current.lights ? 24 : 4, 11);
    cabinGlow.position.set(0, 2.55, 0.2);
    scene.add(cabinGlow);
    // Cool window bounce separates the warm cabin from the moonlit world outside.
    const windowBounces = [-1, 1].map((side) => {
      const bounce = new THREE.PointLight("#91b8a7", 2.4, 7, 2);
      bounce.position.set(side * 2.45, 1.9, 0.15);
      scene.add(bounce);
      return bounce;
    });

    // Cabin floor, side walls, panoramic windows and ceiling frame.
    const cabin = new THREE.Group();
    scene.add(cabin);
    addBox(cabin, 5.8, 0.2, 9.2, wood, 0, -0.12, 0);
    addBox(cabin, 5.55, 0.06, 8.95, woodLight, 0, -0.02, 0, false);
    addBox(cabin, 0.16, 0.88, 9.0, wood, -2.88, 0.42, 0);
    addBox(cabin, 0.16, 0.88, 9.0, wood, 2.88, 0.42, 0);
    for (const x of [-2.87, 2.87]) {
      addBox(cabin, 0.055, 1.34, 7.25, glass, x, 1.78, 0.05, false);
      addBox(cabin, 0.13, 0.12, 9.05, woodLight, x, 2.55, 0);
      for (const z of [-3.72, -1.25, 1.25, 3.72]) addBox(cabin, 0.13, 1.62, 0.13, woodLight, x, 1.77, z);
      addBox(cabin, 0.14, 0.12, 9.05, woodLight, x, 1.08, 0);
    }
    addBox(cabin, 5.8, 0.16, 0.18, woodLight, 0, 2.82, -4.45);
    addBox(cabin, 5.8, 0.16, 0.18, woodLight, 0, 2.82, 4.45);
    for (const z of [-3, -1.5, 0, 1.5, 3]) addBox(cabin, 5.75, 0.11, 0.12, darkWood, 0, 2.88, z, false);
    // Continuous roof and rear bulkhead close the cabin so the camera never sees an open shell.
    addBox(cabin, 5.72, 0.16, 8.88, darkWood, 0, 3.02, 0, false);
    addBox(cabin, 5.48, 0.035, 8.62, material("#665744"), 0, 2.925, 0, false);
    addBox(cabin, 5.52, 0.92, 0.14, wood, 0, 0.48, 4.43);
    addBox(cabin, 5.34, 1.34, 0.07, glass, 0, 1.78, 4.43, false);
    for (const x of [-2.72, 0, 2.72]) addBox(cabin, 0.12, 1.62, 0.15, woodLight, x, 1.78, 4.43);
    addBox(cabin, 5.65, 0.13, 0.16, woodLight, 0, 2.55, 4.43);
    addBox(cabin, 5.65, 0.13, 0.16, woodLight, 0, 1.06, 4.43);

    // Front windshield and dashboard.
    addBox(cabin, 5.45, 1.8, 0.1, glass, 0, 1.75, -4.48, false);
    addBox(cabin, 5.75, 0.16, 0.18, woodLight, 0, 2.72, -4.38);
    addBox(cabin, 5.75, 0.2, 0.2, woodLight, 0, 0.86, -4.34);
    addBox(cabin, 5.55, 0.48, 0.58, dark, 0, 0.62, -3.96);
    addBox(cabin, 5.62, 0.08, 0.62, woodLight, 0, 0.89, -3.96);
    addBox(cabin, 0.82, 0.035, 0.035, material("#e9b77d", 0.3), 0, 1.02, -3.85, false);

    // Emissive ceiling fixtures retain the warm lamp appearance without three extra point lights.
    const ceilingLampMaterial = new THREE.MeshStandardMaterial({
      color: "#fff0d2", emissive: "#e6a76b", emissiveIntensity: 1.35, roughness: 0.24,
    });
    const trimGlow = new THREE.MeshStandardMaterial({ color: "#f1c28d", emissive: "#d68d54", emissiveIntensity: 0.48, roughness: 0.34 });
    for (const side of [-1, 1]) {
      const accent = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 7.8), trimGlow);
      accent.position.set(side * 2.72, 2.48, 0);
      accent.castShadow = false;
      cabin.add(accent);
    }
    for (const z of [-2.7, 0, 2.7]) addSphere(cabin, 0.09, ceilingLampMaterial, 0, 2.64, z);

    // Two opposing seat rows. Each passenger now has a distinct padded seat,
    // backrest and headrest while retaining the existing seven-seat coordinates.
    const pillowTrimForSeat = material("#b89b76", 0.9);
    const seatPiping = material("#c7ad87", 0.82);
    const seatBackMaterials = [sage, sageLight, sage];
    const makeBench = (x: number, side: "left" | "right") => {
      const bench = new THREE.Group();
      bench.position.set(x, 0, 0);
      cabin.add(bench);
      const outer = side === "left" ? -1 : 1;
      const aisle = -outer;
      addBox(bench, 0.94, 0.22, 5.7, darkWood, 0, 0.38, 0);
      addBox(bench, 0.88, 0.2, 5.55, sage, 0, 0.56, 0);

      BENCH_Z.forEach((z, index) => {
        const cushion = seatBackMaterials[index]!;
        // Seat base and raised front bolster create a separate, contoured seating position.
        addBox(bench, 0.84, 0.15, 1.43, cushion, 0, 0.7, z, false);
        addBox(bench, 0.82, 0.075, 0.16, sageLight, 0, 0.77, z - 0.64, false);
        addBox(bench, 0.025, 0.018, 1.34, pillowTrimForSeat, 0, 0.782, z, false);

        // Individual backrest pads replace the former continuous upholstered wall.
        addBox(bench, 0.18, 0.88, 1.36, cushion, outer * 0.34, 1.18, z + outer * 0.08);
        addBox(bench, 0.19, 0.055, 1.22, seatPiping, outer * 0.34, 1.62, z + outer * 0.08, false);
        // A padded headrest gives each passenger a clear, recognizable seat silhouette.
        addBox(bench, 0.24, 0.34, 0.62, sageLight, outer * 0.34, 1.82, z + outer * 0.08);
        addBox(bench, 0.25, 0.025, 0.54, seatPiping, outer * 0.34, 1.99, z + outer * 0.08, false);

        // Compact aisle-side armrests, one per seat, with low-poly support brackets.
        addBox(bench, 0.14, 0.13, 1.08, woodLight, aisle * 0.47, 0.91, z, false);
        addBox(bench, 0.09, 0.2, 0.1, darkWood, aisle * 0.47, 0.78, z - 0.38, false);
        addBox(bench, 0.09, 0.2, 0.1, darkWood, aisle * 0.47, 0.78, z + 0.38, false);
      });

      // Outer-side trim keeps the row visually integrated without merging the seat backs.
      addBox(bench, 0.12, 0.22, 5.5, woodLight, outer * 0.49, 0.78, 0, false);
      // A low center console edge separates the seats from the walking aisle.
      addBox(bench, 0.08, 0.1, 5.25, darkWood, aisle * 0.48, 0.61, 0, false);
    };
    makeBench(-2.12, "left");
    makeBench(2.12, "right");

    // Small lived-in details make the cabin feel shared rather than like an empty showroom.
    const interactionActions = new Map<string, (active: boolean) => string>();
    const interactionStates = new Map<string, boolean>();

    // Individual low-power emissive reading lamps are right-click interactables.
    const readingLampMaterial = new THREE.MeshStandardMaterial({
      color: "#e8c58d", emissive: "#d99a58", emissiveIntensity: 0.85, roughness: 0.4,
    });
    for (const side of [-1, 1]) {
      for (const z of [-1.65, 0, 1.65]) {
        const id = `light-${side}-${z}`;
        const lamp = new THREE.Group();
        lamp.position.set(side * 2.32, 2.68, z);
        lamp.userData.interactionId = id;
        lamp.userData.interactionLabel = "Reading light";
        cabin.add(lamp);
        const housing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.26), darkWood);
        lamp.add(housing);
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), readingLampMaterial);
        lens.position.y = -0.055;
        lamp.add(lens);
        interactionStates.set(id, false);
        interactionActions.set(id, (active) => {
          interactionStates.set(id, active);
          lens.material = active
            ? new THREE.MeshStandardMaterial({ color: "#fff0c9", emissive: "#ffca78", emissiveIntensity: 2.2 })
            : readingLampMaterial;
          return active ? "Reading light switched on." : "Reading light switched off.";
        });
      }
    }
    const pillowMat = material("#879078");
    const pillowTrim = material("#c5a77e");
    for (const side of [-1, 1]) {
      for (const z of [-2.35, 2.35]) {
        const pillow = addBox(cabin, 0.42, 0.16, 0.48, pillowMat, side * 2.48, 1.55, z, false);
        pillow.rotation.z = side * -0.12;
        addBox(cabin, 0.025, 0.17, 0.5, pillowTrim, side * 2.48, 1.55, z, false);
      }
      for (const z of [-0.95, 0.95]) {
        const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.055, 12), darkWood);
        holder.position.set(side * 2.56, 0.79, z);
        cabin.add(holder);
        const id = `cup-${side}-${z}`;
        const cupGroup = new THREE.Group();
        cupGroup.position.set(side * 2.56, 0.9, z);
        cupGroup.userData.interactionId = id;
        cupGroup.userData.interactionLabel = "Cup of tea";
        cabin.add(cupGroup);
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.17, 12), material("#d8c5a5", 0.45));
        cupGroup.add(cup);
        const tea = new THREE.Mesh(new THREE.CircleGeometry(0.055, 12), material("#70503a"));
        tea.rotation.x = -Math.PI / 2;
        tea.position.y = 0.088;
        cupGroup.add(tea);
        interactionStates.set(id, false);
        interactionActions.set(id, (active) => {
          interactionStates.set(id, active);
          tea.visible = !active;
          return active ? "You take a relaxing sip of tea." : "Your cup has been refilled.";
        });
      }
    }

    // A forward-facing passenger seat completes the seven-seat layout.
    const frontSeat = new THREE.Group();
    frontSeat.position.set(1.12, 0, -3.24);
    cabin.add(frontSeat);
    addBox(frontSeat, 0.94, 0.2, 0.95, darkWood, 0, 0.42, 0);
    addBox(frontSeat, 0.86, 0.18, 0.86, sageLight, 0, 0.58, 0.04);
    addBox(frontSeat, 0.82, 0.08, 0.14, sage, 0, 0.69, -0.34, false);
    addBox(frontSeat, 0.82, 0.018, 0.72, pillowTrimForSeat, 0, 0.682, 0.04, false);
    addBox(frontSeat, 0.86, 1.0, 0.2, sage, 0, 1.05, 0.38);
    addBox(frontSeat, 0.68, 0.28, 0.075, sageLight, 0, 1.04, 0.245, false);
    addBox(frontSeat, 0.62, 0.32, 0.22, sageLight, 0, 1.72, 0.43);
    addBox(frontSeat, 0.58, 0.025, 0.025, seatPiping, 0, 1.89, 0.31, false);
    addBox(frontSeat, 0.1, 0.64, 0.76, woodLight, -0.48, 0.84, 0);
    addBox(frontSeat, 0.1, 0.64, 0.76, woodLight, 0.48, 0.84, 0);
    // Padded armrest caps finish the front passenger seat without changing its anchor.
    addBox(frontSeat, 0.14, 0.12, 0.62, woodLight, -0.48, 1.2, 0.02, false);
    addBox(frontSeat, 0.14, 0.12, 0.62, woodLight, 0.48, 1.2, 0.02, false);

    // Furnished cabin details: luggage lockers, soft curtains, a woven runner and storage.
    // These are static low-poly meshes with shared materials; no textures or extra lights.
    const lockerBody = material("#72583f", 0.9);
    const lockerDoor = material("#a7835d", 0.78);
    const lockerHardware = material("#c6a879", 0.48, 0.32);
    for (const side of [-1, 1]) {
      for (const z of [-2.62, 2.62]) {
        addBox(cabin, 0.48, 0.42, 1.42, lockerBody, side * 2.54, 2.34, z, false);
        addBox(cabin, 0.5, 0.045, 1.46, woodLight, side * 2.54, 2.115, z, false);
        const id = `locker-${side}-${z}`;
        const door = new THREE.Group();
        door.position.set(side * 2.29, 2.34, z);
        door.userData.interactionId = id;
        door.userData.interactionLabel = "Overhead luggage locker";
        cabin.add(door);
        addBox(door, 0.035, 0.32, 1.29, lockerDoor, 0, 0, 0, false);
        addBox(door, 0.045, 0.045, 0.2, lockerHardware, -side * 0.035, -0.07, 0, false);
        interactionStates.set(id, false);
        interactionActions.set(id, (opened) => {
          interactionStates.set(id, opened);
          door.rotation.y = opened ? side * 0.82 : 0;
          return opened ? "You opened the luggage locker." : "You closed the luggage locker.";
        });
      }
    }

    const curtainFabric = material("#8a7660", 1);
    const curtainFold = material("#a18a6c", 1);
    for (const side of [-1, 1]) {
      for (const z of [-3.18, -0.72, 0.72, 3.18]) {
        const id = `curtain-${side}-${z}`;
        const curtain = new THREE.Group();
        curtain.position.set(side * 2.79, 1.78, z);
        curtain.userData.interactionId = id;
        curtain.userData.interactionLabel = "Window curtain";
        cabin.add(curtain);
        addBox(curtain, 0.045, 1.22, 0.3, curtainFabric, 0, 0, 0, false);
        addBox(curtain, 0.052, 0.9, 0.035, curtainFold, -side * 0.035, 0.04, -0.09, false);
        addBox(curtain, 0.07, 0.075, 0.34, lockerHardware, -side * 0.045, -0.3, 0, false);
        interactionStates.set(id, false);
        interactionActions.set(id, (opened) => {
          interactionStates.set(id, opened);
          curtain.scale.z = opened ? 0.14 : 1;
          return opened ? "You opened the curtain to enjoy the view." : "You closed the window curtain.";
        });
      }
    }

    interactionActionsRef.current = interactionActions;
    for (const [id, active] of Object.entries(cabinInteractions)) interactionActions.get(id)?.(active);

    const runnerMat = material("#6c5947", 1);
    const runnerBorder = material("#c2a47b", 0.95);
    const runnerPattern = material("#9d8060", 1);
    addBox(cabin, 1.18, 0.025, 6.35, runnerMat, 0, 0.012, 0.18, false);
    for (const x of [-0.54, 0.54]) addBox(cabin, 0.025, 0.012, 6.2, runnerBorder, x, 0.032, 0.18, false);
    for (const z of [-2.35, -1.2, 0, 1.2, 2.35]) {
      addBox(cabin, 0.94, 0.012, 0.035, runnerPattern, 0, 0.033, z, false);
    }

    const drawerFront = material("#9a7956", 0.86);
    for (const side of [-1, 1]) {
      for (const z of [-1.65, 0, 1.65]) {
        addBox(cabin, 0.72, 0.2, 1.28, darkWood, side * 2.12, 0.13, z, false);
        addBox(cabin, 0.035, 0.16, 1.16, drawerFront, side * 1.75, 0.13, z, false);
        addBox(cabin, 0.045, 0.035, 0.18, lockerHardware, side * 1.72, 0.14, z, false);
      }
    }

    const ceilingGlow = new THREE.MeshStandardMaterial({
      color: "#f1c98d", emissive: "#c98749", emissiveIntensity: 0.72, roughness: 0.48,
    });
    for (const side of [-1, 1]) {
      addBox(cabin, 0.035, 0.025, 7.55, ceilingGlow, side * 2.18, 2.88, 0, false);
    }
    const ceilingRibMat = material("#8e7352", 0.88);
    for (const z of [-3.6, -1.8, 0, 1.8, 3.6]) {
      addBox(cabin, 5.25, 0.045, 0.075, ceilingRibMat, 0, 2.86, z, false);
    }

    // Road and forest outside the windows. The scenery scrolls to simulate an auto journey.
    const exterior = new THREE.Group();
    scene.add(exterior);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(12, 70), material("#343d36"));
    road.rotation.x = -Math.PI / 2;
    // Keep road and lane markings below the cabin floor slab to prevent z-fighting or visible clipping.
    road.position.set(0, -0.27, -35);
    exterior.add(road);
    // Keep the ground outside the vehicle footprint. The former 64-unit-wide plane
    // extended underneath the cabin and overlapped route-specific water/terrain meshes.
    // Two side-only strips scroll with the roadside scenery and never cross the van floor.
    const terrainMat = material("#24372d");
    const terrainChunks: Array<{ mesh: THREE.Mesh; baseZ: number }> = [];
    for (const side of [-1, 1]) {
      for (const baseZ of [-36, -124]) {
        const terrain = new THREE.Mesh(new THREE.PlaneGeometry(26, 88), terrainMat);
        terrain.rotation.x = -Math.PI / 2;
        terrain.position.set(side * 19, -0.24, baseZ);
        terrain.receiveShadow = true;
        exterior.add(terrain);
        terrainChunks.push({ mesh: terrain, baseZ });
      }
    }
    const shoulderMat = material("#625b49");
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 70), shoulderMat);
      shoulder.rotation.x = -Math.PI / 2;
      shoulder.position.set(side * 4.45, -0.018, -35);
      exterior.add(shoulder);
      const verge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 70), material("#536247"));
      verge.position.set(side * 5.55, 0.015, -35);
      exterior.add(verge);
    }
    const roadEdgeMat = material("#b7a17e");
    for (const x of [-3.4, 3.4]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.025, 70), roadEdgeMat);
      edge.position.set(x, 0.01, -35);
      exterior.add(edge);
    }
    const roadMarks: THREE.Mesh[] = [];
    const markMat = material("#d8c9a5");
    for (let i = 0; i < 12; i++) {
      const mark = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.025, 1.5), markMat);
      mark.position.set(0, -0.235, -5 - i * 5);
      mark.userData.baseZ = mark.position.z;
      exterior.add(mark);
      roadMarks.push(mark);
    }
    const treeGroups: THREE.Group[] = [];
    const trunkMat = material("#554535");
    const pineMats = [material("#263d32"), material("#304a3a"), material("#3b5542")];
    for (let i = 0; i < 24; i++) {
      const z = -31 + (i % 12) * 3.3;
      for (const side of [-1, 1]) {
        const tree = new THREE.Group();
        tree.position.set(side * (5.1 + (i % 3) * 0.9), 0, z);
        tree.userData.baseZ = z;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 1.0, 6), trunkMat);
        trunk.position.y = 0.5;
        tree.add(trunk);
        for (let layer = 0; layer < 3; layer++) {
          const crown = new THREE.Mesh(new THREE.ConeGeometry(0.58 - layer * 0.1, 1.25, 6), pineMats[(i + layer) % pineMats.length]!);
          crown.position.y = 1.0 + layer * 0.58;
          tree.add(crown);
        }
        exterior.add(tree);
        treeGroups.push(tree);
      }
    }
    // Low-poly roadside wildflowers and grasses borrow the soft, natural palette of the visual references.
    // Instanced meshes keep the added detail inexpensive on integrated graphics.
    const scenicVegetationChunks: Array<{ group: THREE.Group; baseZ: number }> = [];
    const grassGeometry = new THREE.ConeGeometry(0.075, 0.38, 3);
    const grassMaterial = material("#82916a", 1);
    const flowerGeometry = new THREE.SphereGeometry(0.065, 5, 4);
    const flowerMaterial = material("#e0c99b", 0.95);
    const flowerPalette = ["#e4d5b3", "#d8a879", "#c4cda0"];
    const vegetationDummy = new THREE.Object3D();
    for (const side of [-1, 1]) {
      for (let chunk = 0; chunk < 2; chunk++) {
        const baseZ = chunk === 0 ? -42 : -84;
        const group = new THREE.Group();
        group.position.z = baseZ;
        const grasses = new THREE.InstancedMesh(grassGeometry, grassMaterial, 112);
        grasses.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        for (let i = 0; i < 112; i++) {
          const seed = ((i * 73 + chunk * 137 + (side > 0 ? 211 : 0)) % 997) / 997;
          const depth = ((i * 191 + chunk * 47 + (side > 0 ? 89 : 0)) % 991) / 991;
          vegetationDummy.position.set(side * (5.25 + seed * 2.25), 0.13, depth * 42);
          vegetationDummy.rotation.set(0, seed * Math.PI * 2, (seed - 0.5) * 0.28);
          const scale = 0.62 + ((i * 17) % 9) * 0.09;
          vegetationDummy.scale.set(scale, scale, scale);
          vegetationDummy.updateMatrix();
          grasses.setMatrixAt(i, vegetationDummy.matrix);
        }
        const flowers = new THREE.InstancedMesh(flowerGeometry, flowerMaterial, 28);
        flowers.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        for (let i = 0; i < 28; i++) {
          const seed = ((i * 137 + chunk * 61 + (side > 0 ? 313 : 0)) % 991) / 991;
          const depth = ((i * 83 + chunk * 173 + 29) % 983) / 983;
          vegetationDummy.position.set(side * (5.45 + seed * 2.0), 0.27 + (i % 3) * 0.035, depth * 42);
          vegetationDummy.rotation.set(0, seed * Math.PI * 2, 0);
          const scale = 0.72 + (i % 4) * 0.12;
          vegetationDummy.scale.set(scale, scale, scale);
          vegetationDummy.updateMatrix();
          flowers.setMatrixAt(i, vegetationDummy.matrix);
          flowers.setColorAt(i, new THREE.Color(flowerPalette[i % flowerPalette.length]!));
        }
        group.add(grasses, flowers);
        exterior.add(group);
        scenicVegetationChunks.push({ group, baseZ });
      }
    }

    // Soft rolling foothills add a readable middle distance between the road and the far ridgeline.
    const foothillGeometry = new THREE.IcosahedronGeometry(1, 1);
    const foothillMats = [material("#465846"), material("#52634d"), material("#657058")];
    const foothillGroups: THREE.Mesh[] = [];
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const hill = new THREE.Mesh(foothillGeometry, foothillMats[i % foothillMats.length]!);
      const baseZ = -60 + Math.floor(i / 2) * 12;
      hill.position.set(side * (11.5 + (i % 3) * 2.2), -0.45, baseZ);
      hill.scale.set(4.2 + (i % 3) * 1.1, 1.45 + (i % 4) * 0.38, 5.8 + (i % 2) * 1.2);
      hill.userData.baseZ = baseZ;
      hill.receiveShadow = true;
      exterior.add(hill);
      foothillGroups.push(hill);
    }

    // Layered roadside details create parallax and make forward travel easier to read.
    const roadsideProps: THREE.Group[] = [];
    const reflectorMat = new THREE.MeshStandardMaterial({ color: "#e6c18b", emissive: "#8b5d2f", emissiveIntensity: 0.28, roughness: 0.55 });
    const shrubMats = [material("#344a38"), material("#405640"), material("#526448")];
    const stoneMats = [material("#56584d"), material("#696858")];
    for (let i = 0; i < 16; i++) {
      for (const side of [-1, 1]) {
        const prop = new THREE.Group();
        const x = side * (4.55 + (i % 4) * 0.72);
        const z = -43 + i * 3.65;
        prop.position.set(x, 0, z);
        prop.userData.baseZ = z;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.9, 6), woodLight);
        post.position.set(0, 0.45, 0);
        prop.add(post);
        const reflector = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.16, 0.045), reflectorMat);
        reflector.position.set(0, 0.69, side * -0.025);
        prop.add(reflector);
        const shrub = new THREE.Mesh(new THREE.IcosahedronGeometry(0.48 + (i % 3) * 0.12, 1), shrubMats[i % shrubMats.length]!);
        shrub.position.set(side * 0.72, 0.43, -0.55);
        shrub.scale.set(1.25, 0.72, 1.1);
        prop.add(shrub);
        const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32 + (i % 2) * 0.12, 0), stoneMats[i % stoneMats.length]!);
        stone.position.set(-side * 0.58, 0.22, 0.65);
        stone.scale.set(1.35, 0.72, 1);
        prop.add(stone);
        exterior.add(prop);
        roadsideProps.push(prop);
      }
    }

    // Repeating roadside reflectors make forward motion readable from the side-facing benches.
    // Continuous timber guardrails add a convincing roadside scale cue from the side benches.
    const guardrailGroups: THREE.Group[] = [];
    const guardrailWood = material("#75634d");
    const guardrailHighlight = material("#b99a70", 0.62);
    for (let i = 0; i < 13; i++) {
      for (const side of [-1, 1]) {
        const rail = new THREE.Group();
        const z = -49 + i * 5.5;
        rail.position.set(0, 0, z);
        rail.userData.baseZ = z;
        const x = side * 4.28;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.16, 5.18), guardrailWood);
        beam.position.set(x, 0.58, 0);
        rail.add(beam);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.035, 5.12), guardrailHighlight);
        cap.position.set(x, 0.68, 0);
        rail.add(cap);
        for (const postZ of [-2.25, 0, 2.25]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.82, 0.16), guardrailWood);
          post.position.set(x, 0.38, postZ);
          rail.add(post);
        }
        for (const reflectorZ of [-1.55, 1.55]) {
          const reflector = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.13, 0.18), reflectorMat);
          reflector.position.set(x - side * 0.085, 0.63, reflectorZ);
          rail.add(reflector);
        }
        exterior.add(rail);
        guardrailGroups.push(rail);
      }
    }

    // Sparse amber roadside lanterns provide depth without adding expensive dynamic lights.
    const lanternGroups: THREE.Group[] = [];
    const lanternMetal = material("#403d32", 0.68, 0.18);
    const lanternGlass = new THREE.MeshStandardMaterial({
      color: "#f5d6a0", emissive: "#d88c45", emissiveIntensity: 1.35, roughness: 0.42,
    });
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const lantern = new THREE.Group();
      const z = -45 + i * 10.5;
      lantern.position.set(side * (6.2 + (i % 3) * 0.35), 0, z);
      lantern.userData.baseZ = z;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, 2.55, 7), lanternMetal);
      pole.position.y = 1.275;
      lantern.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.07, 0.07), lanternMetal);
      arm.position.set(-side * 0.3, 2.45, 0);
      lantern.add(arm);
      const shade = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.34), lanternMetal);
      shade.position.set(-side * 0.62, 2.37, 0);
      lantern.add(shade);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 6), lanternGlass);
      glow.position.set(-side * 0.62, 2.22, 0);
      lantern.add(glow);
      exterior.add(lantern);
      lanternGroups.push(lantern);
    }

    // Mixed broadleaf silhouettes break up the repeating pine pattern at the forest edge.
    const broadleafGroups: THREE.Group[] = [];
    const broadleafTrunk = material("#594738");
    const broadleafMats = [material("#354b3b"), material("#405742"), material("#526449")];
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tree = new THREE.Group();
      const x = side * (8.6 + (i % 4) * 1.15);
      const z = -42 + i * 7.1;
      tree.position.set(x, 0, z);
      tree.userData.baseZ = z;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.19, 2.15, 6), broadleafTrunk);
      trunk.position.y = 1.05;
      tree.add(trunk);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25 + (i % 3) * 0.18, 1), broadleafMats[i % broadleafMats.length]!);
      crown.position.y = 2.45;
      crown.scale.set(1.08, 0.9 + (i % 2) * 0.16, 0.92);
      tree.add(crown);
      const crown2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.82, 1), broadleafMats[(i + 1) % broadleafMats.length]!);
      crown2.position.set(-side * 0.55, 2.75, 0.28);
      tree.add(crown2);
      exterior.add(tree);
      broadleafGroups.push(tree);
    }

    const passingMarkers: THREE.Group[] = [];
    for (let i = 0; i < 22; i++) {
      for (const side of [-1, 1]) {
        const marker = new THREE.Group();
        const z = -48 + i * 2.5;
        marker.position.set(side * 4.15, 0, z);
        marker.userData.baseZ = z;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.72, 0.075), woodLight);
        post.position.y = 0.36;
        marker.add(post);
        const reflector = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, 0.035), reflectorMat);
        reflector.position.set(0, 0.57, -side * 0.045);
        marker.add(reflector);
        exterior.add(marker);
        passingMarkers.push(marker);
      }
    }

    // Distant ridgelines stay almost still while nearby details pass faster.
    const distantRidge = new THREE.Group();
    exterior.add(distantRidge);
    const ridgeMats = [material("#293c35"), material("#35483d"), material("#405244")];
    const distantRidgeMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < 7; i++) {
      const ridge = new THREE.Mesh(new THREE.ConeGeometry(5.8 + (i % 3) * 1.2, 7 + (i % 2) * 2, 5), ridgeMats[i % ridgeMats.length]!);
      ridge.position.set(-22 + i * 7.2, 4.2, -39 - (i % 2) * 3);
      ridge.rotation.z = (i % 2 ? 1 : -1) * 0.08;
      ridge.userData.baseZ = ridge.position.z;
      distantRidge.add(ridge);
      distantRidgeMeshes.push(ridge);
    }

    // Soft, low-poly cloud banks add a second depth layer to the night sky.
    const cloudGroups: THREE.Group[] = [];
    const cloudMat = new THREE.MeshStandardMaterial({ color: "#8fa39a", roughness: 1, transparent: true, opacity: 0.16, depthWrite: false });
    for (let i = 0; i < 6; i++) {
      const cloud = new THREE.Group();
      const side = i % 2 === 0 ? -1 : 1;
      // Half sit beyond the windshield; half align with the side-window sightlines.
      const forwardLayer = i < 3;
      const baseX = forwardLayer ? -8 + i * 8 : side * 14;
      const baseZ = forwardLayer ? -31 - (i % 3) * 5 : -5 + (i % 3) * 5;
      cloud.position.set(baseX, 7.2 + (i % 3) * 1.1, baseZ);
      cloud.userData.baseX = baseX;
      cloud.userData.phase = i * 1.37;
      for (let puff = 0; puff < 3; puff++) {
        const volume = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), cloudMat);
        volume.position.set((puff - 1) * 0.72, (puff % 2) * 0.18, 0);
        volume.scale.set(1.25, 0.36 + (puff % 2) * 0.08, 0.52);
        cloud.add(volume);
      }
      exterior.add(cloud);
      cloudGroups.push(cloud);
    }

    const moonDisc = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 16), material("#f1dfbb", 0.4));
    moonDisc.position.set(8, 8, -30);
    exterior.add(moonDisc);
    const starMaterial = new THREE.MeshBasicMaterial({ color: "#eadbbd" });
    for (let i = 0; i < 38; i++) {
      const star = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), starMaterial);
      star.position.set(-24 + (i * 13 % 48), 5 + (i * 7 % 15), -27 - (i % 6) * 4);
      exterior.add(star);
    }

    // A few softly glowing fireflies drift beside the road; keep the count low for integrated GPUs.
    const fireflies: THREE.Mesh[] = [];
    const fireflyMaterial = new THREE.MeshBasicMaterial({ color: "#f3d99b", transparent: true, opacity: 0.82 });
    for (let i = 0; i < 18; i++) {
      const firefly = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), fireflyMaterial);
      const side = i % 2 === 0 ? -1 : 1;
      const baseX = side * (4.35 + (i % 3) * 0.48);
      const baseY = 0.7 + (i % 5) * 0.38;
      const baseZ = -28 + (i * 7 % 35);
      firefly.position.set(baseX, baseY, baseZ);
      firefly.userData.baseX = baseX;
      firefly.userData.baseY = baseY;
      firefly.userData.baseZ = baseZ;
      exterior.add(firefly);
      fireflies.push(firefly);
    }

    // Shared scenic pause: a quiet lakeside rest area appears on both sides of the van.
    const restStop = new THREE.Group();
    restStop.visible = false;
    exterior.add(restStop);
    const lakeMat = new THREE.MeshPhysicalMaterial({ color: "#385b55", roughness: 0.2, metalness: 0.08, transparent: true, opacity: 0.86 });
    const tentMat = material("#9d8060");
    const tentTrim = material("#d1b68d");
    const lanternMat = new THREE.MeshBasicMaterial({ color: "#ffc98b" });
    const lakeRipples: Array<{ mesh: THREE.Mesh; material: THREE.MeshBasicMaterial; phase: number }> = [];
    for (const side of [-1, 1]) {
      const lake = new THREE.Mesh(new THREE.PlaneGeometry(18, 24), lakeMat);
      lake.rotation.x = -Math.PI / 2;
      lake.position.set(side * 13, -0.035, -24);
      restStop.add(lake);
      for (let rippleIndex = 0; rippleIndex < 2; rippleIndex++) {
        const rippleMaterial = new THREE.MeshBasicMaterial({ color: "#9bbcb0", transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
        const ripple = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.47, 28), rippleMaterial);
        ripple.rotation.x = -Math.PI / 2;
        ripple.position.set(side * (11.4 + rippleIndex * 2.2), -0.012, -21 + rippleIndex * 4.2);
        restStop.add(ripple);
        lakeRipples.push({ mesh: ripple, material: rippleMaterial, phase: rippleIndex * 0.5 + (side > 0 ? 0.5 : 0) });
      }
      const shore = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 9), material("#8b795e"));
      shore.position.set(side * 7.2, 0.0, -19);
      restStop.add(shore);
      // Rounded shoreline stones and reed clusters make the stop feel hand-placed, not tiled.
      const shoreStoneMats = [material("#777866"), material("#92866d"), material("#626e60")];
      for (let stoneIndex = 0; stoneIndex < 5; stoneIndex++) {
        const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34 + (stoneIndex % 3) * 0.12, 0), shoreStoneMats[stoneIndex % shoreStoneMats.length]!);
        stone.position.set(side * (8.8 + (stoneIndex % 2) * 0.55), 0.16, -22 + stoneIndex * 1.8);
        stone.scale.set(1.35, 0.72, 0.92);
        restStop.add(stone);
      }
      const reedMat = material("#89906b");
      for (let reedIndex = 0; reedIndex < 4; reedIndex++) {
        const reed = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.72 + (reedIndex % 2) * 0.2, 4), reedMat);
        reed.position.set(side * (9.1 + (reedIndex % 2) * 0.25), 0.36, -17.5 + reedIndex * 1.1);
        reed.rotation.z = (reedIndex - 1.5) * 0.09;
        restStop.add(reed);
      }

      const tent = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.75, 3), tentMat);
      tent.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
      tent.position.set(side * 7.1, 0.86, -19.5);
      restStop.add(tent);
      addBox(restStop, 1.8, 0.08, 1.8, tentTrim, side * 7.1, 0.08, -19.5, false);

      addBox(restStop, 1.55, 0.12, 0.38, darkWood, side * 5.7, 0.48, -14.4, false);
      addBox(restStop, 0.12, 0.42, 0.12, woodLight, side * 5.15, 0.22, -14.4, false);
      addBox(restStop, 0.12, 0.42, 0.12, woodLight, side * 6.25, 0.22, -14.4, false);

      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), lanternMat);
      lantern.position.set(side * 6.6, 1.7, -15.8);
      restStop.add(lantern);
      // Lantern and campfire use emissive/basic materials; avoid per-prop point lights.
      const fire = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.7, 6), new THREE.MeshBasicMaterial({ color: "#d87b45" }));
      fire.position.set(side * 6.2, 0.36, -16.3);
      restStop.add(fire);
    }

    // A second biome: layered mountain silhouettes and a timber lookout bridge.
    const mountainPass = new THREE.Group();
    mountainPass.visible = false;
    exterior.add(mountainPass);
    const mountainMats = [material("#263b35"), material("#34483d"), material("#465849")];
    for (let i = 0; i < 9; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      // Keep the full mountain silhouette outside the van body and side-window frame.
      // Previously, the nearest peak's radius reached into the cabin footprint (|x| < 3).
      const x = side * (9.2 + (i % 3) * 1.7);
      const z = -34 + i * 5.2;
      const peak = new THREE.Mesh(
        new THREE.ConeGeometry(3.2 + (i % 3) * 0.3, 8 + (i % 4) * 1.7, 5),
        mountainMats[i % mountainMats.length]!,
      );
      peak.position.set(x, 3.6, z);
      peak.rotation.z = side * -0.08;
      mountainPass.add(peak);
      const snow = new THREE.Mesh(
        new THREE.ConeGeometry(1.05 + (i % 2) * 0.25, 2.0, 5),
        material("#aeb9a8"),
      );
      snow.position.set(x, 7.1 + (i % 4) * 0.85, z);
      mountainPass.add(snow);
    }
    const lookout = new THREE.Group();
    // Place the lookout beside the road rather than spanning across the vehicle cabin.
    lookout.position.set(8.5, 0, -25);
    mountainPass.add(lookout);
    addBox(lookout, 7, 0.22, 0.5, darkWood, 0, 1.3, 0, false);
    for (const x of [-3.2, -1.6, 0, 1.6, 3.2]) {
      addBox(lookout, 0.16, 1.3, 0.16, woodLight, x, 0.68, 0, false);
    }
    for (const y of [0.8, 1.28]) addBox(lookout, 7, 0.12, 0.12, woodLight, 0, y, 0, false);

    // A river bend with a small arched footbridge adds a distinct third moving landscape.
    const riverside = new THREE.Group();
    riverside.visible = false;
    exterior.add(riverside);
    const riverMat = new THREE.MeshPhysicalMaterial({ color: "#345c5a", roughness: 0.16, metalness: 0.12 });
    // Two bankside water strips leave the road and cabin footprint clear.
    const riverbankMat = material("#68735b");
    for (const side of [-1, 1]) {
      const river = new THREE.Mesh(new THREE.PlaneGeometry(12, 58), riverMat);
      river.rotation.x = -Math.PI / 2;
      river.position.set(side * 10.2, -0.08, -27);
      riverside.add(river);
      const bank = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.18, 62), riverbankMat);
      bank.position.set(side * 13.2, 0.02, -28);
      riverside.add(bank);
    }
    const bridge = new THREE.Group();
    // Keep the footbridge on the riverbank, outside the road and vehicle footprint.
    bridge.position.set(8.5, 0, -19);
    riverside.add(bridge);
    addBox(bridge, 7.5, 0.18, 1.15, woodLight, 0, 0.72, 0, false);
    for (const side of [-1, 1]) {
      for (let x = -3.2; x <= 3.21; x += 1.6) addBox(bridge, 0.13, 0.9, 0.13, darkWood, x, 1.12, side * 0.5, false);
      addBox(bridge, 7.5, 0.12, 0.12, woodLight, 0, 1.52, side * 0.5, false);
    }

    // Rain is a deterministic route event shared by every client; points stay outside the cabin.
    const rainPositions = new Float32Array(180 * 3);
    for (let i = 0; i < 180; i++) {
      // Seeded positions keep the weather layout visually consistent across clients.
      rainPositions[i * 3] = -18 + ((i * 37) % 360) / 10;
      rainPositions[i * 3 + 1] = ((i * 19) % 140) / 10;
      rainPositions[i * 3 + 2] = -45 + ((i * 23) % 420) / 10;
    }
    const rainGeometry = new THREE.BufferGeometry();
    rainGeometry.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
    const rainMaterial = new THREE.PointsMaterial({ color: "#b9c9c5", size: 0.055, transparent: true, opacity: 0.0, depthWrite: false });
    const rain = new THREE.Points(rainGeometry, rainMaterial);
    exterior.add(rain);

    // Lightweight stylized seated avatars. The local avatar is represented from first-person.
    const createNameTag = (name: string, color: string) => {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 128;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "rgba(28, 42, 34, 0.9)";
      ctx.beginPath();
      ctx.roundRect(8, 8, 496, 112, 28);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.font = "600 42px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f5ead5";
      ctx.fillText(name.slice(0, 22), 256, 66, 450);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
      sprite.scale.set(1.0, 0.25, 1);
      return sprite;
    };
    const avatarGroups: Array<{ id: string; group: THREE.Group; wavingArm: THREE.Group; headPivot: THREE.Group; eyes: THREE.Mesh[]; brows: THREE.Mesh[]; mouth: THREE.Mesh; mouthOpen: THREE.Mesh; torso: THREE.Mesh }> = [];
    participants.forEach((person, index) => {
      const seat = SEATS[person.seatIndex ?? index];
      if (!seat || person.id === currentParticipantId) return;
      const avatar = new THREE.Group();
      avatar.position.set(seat.x, 0, seat.z);
      avatar.rotation.y = seat.yaw;
      const appearance = person.avatar ?? { skinTone: "#d8b99a", hairColor: "#40342e", outfitColor: person.color, hairStyle: "short" as const, accessory: "none" as const };
      const skin = material(appearance.skinTone);
      const outfit = material(appearance.outfitColor);
      const hair = material(appearance.hairColor);
      if (person.connected === false) {
        for (const layer of [skin, outfit, hair]) {
          layer.transparent = true;
          layer.opacity = 0.42;
        }
      }
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.48, 4, 8), outfit);
      torso.position.set(0, 1.18, 0);
      avatar.add(torso);
      // Small garment details keep the low-poly style readable at cabin distance.
      const trim = material("#e6d4b8", 0.88);
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.42, 0.012), trim);
      seam.position.set(0, 1.18, -0.235);
      avatar.add(seam);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.12, 0.018), outfit);
      pocket.position.set(0.12, 1.25, -0.235);
      avatar.add(pocket);
      const collar = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.12, 4), trim);
      collar.rotation.x = Math.PI;
      collar.position.set(0, 1.48, -0.16);
      avatar.add(collar);
      const wavingArm = new THREE.Group();
      wavingArm.position.set(0.29, 1.42, 0);
      const wavingSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.42, 3, 8), outfit);
      wavingSleeve.position.y = -0.23;
      wavingArm.add(wavingSleeve);
      avatar.add(wavingArm);
      const restingArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.42, 3, 8), outfit);
      restingArm.position.set(-0.29, 1.19, 0);
      avatar.add(restingArm);
      // A pivot lets the passenger glance around naturally without moving their seat.
      const headPivot = new THREE.Group();
      headPivot.position.set(0, 1.82, 0);
      avatar.add(headPivot);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 14), skin);
      headPivot.add(head);
      const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.225, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), hair);
      hairCap.position.set(0, 0.06, 0);
      headPivot.add(hairCap);
      if (appearance.hairStyle === "long") {
        const backHair = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.42, 4, 8), hair);
        backHair.position.set(0, -0.27, 0.13);
        headPivot.add(backHair);
      } else if (appearance.hairStyle === "curly") {
        for (const [x, y, z] of [[-0.16, 0.18, 0], [-0.08, 0.25, 0.04], [0, 0.27, 0.02], [0.09, 0.24, 0.03], [0.17, 0.17, 0]] as [number, number, number][]) {
          const curl = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), hair);
          curl.position.set(x, y, z);
          headPivot.add(curl);
        }
      }
      if (appearance.accessory === "glasses") {
        const frame = material("#252a2e", 0.3, 0.55);
        for (const x of [-0.07, 0.07]) {
          const lens = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.008, 6, 16), frame);
          lens.position.set(x, 0.02, -0.207);
          headPivot.add(lens);
        }
        const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.01, 0.01), frame);
        bridge.position.set(0, 0.02, -0.21);
        headPivot.add(bridge);
      } else if (appearance.accessory === "cap") {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), outfit);
        cap.position.set(0, 0.17, 0);
        headPivot.add(cap);
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.025, 20), outfit);
        brim.rotation.x = Math.PI / 2;
        brim.position.set(0, 0.1, -0.12);
        headPivot.add(brim);
      } else if (appearance.accessory === "headphones") {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.022, 8, 20, Math.PI), hair);
        band.rotation.z = Math.PI;
        band.position.set(0, 0.1, 0);
        headPivot.add(band);
        for (const x of [-0.22, 0.22]) {
          const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.08, 3, 8), outfit);
          ear.position.set(x, 0, 0);
          headPivot.add(ear);
        }
      }
      const eyeWhite = material("#fff7e9", 0.45);
      const irisMat = material("#594238", 0.35);
      const eyeMat = material("#292321", 0.4);
      const browMat = material(appearance.hairColor, 0.9);
      const cheekMat = new THREE.MeshStandardMaterial({ color: "#d98779", transparent: true, opacity: 0.3, roughness: 1 });
      const eyes: THREE.Mesh[] = [];
      const brows: THREE.Mesh[] = [];
      for (const offset of [-0.07, 0.07]) {
        const white = new THREE.Mesh(new THREE.SphereGeometry(0.027, 10, 8), eyeWhite);
        white.position.set(offset, 0.02, -0.202);
        headPivot.add(white);
        const iris = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), irisMat);
        iris.position.set(offset, 0.02, -0.225);
        headPivot.add(iris);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.007, 6, 5), eyeMat);
        pupil.position.set(offset, 0.02, -0.237);
        headPivot.add(pupil);
        eyes.push(white);
        const eyebrow = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.045, 2, 5), browMat);
        eyebrow.position.set(offset, 0.078, -0.204);
        eyebrow.rotation.z = offset < 0 ? -0.12 : 0.12;
        headPivot.add(eyebrow);
        brows.push(eyebrow);
        const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), cheekMat);
        cheek.position.set(offset * 1.8, -0.045, -0.184);
        headPivot.add(cheek);
      }
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 6), skin);
      nose.position.set(0, -0.015, -0.214);
      headPivot.add(nose);
      const smileCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-0.047, -0.07, -0.203),
        new THREE.Vector3(0, -0.095, -0.222),
        new THREE.Vector3(0.047, -0.07, -0.203),
      );
      const mouth = new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 8, 0.005, 5, false), eyeMat);
      headPivot.add(mouth);
      const mouthOpen = new THREE.Mesh(new THREE.SphereGeometry(0.027, 8, 6), eyeMat);
      mouthOpen.position.set(0, -0.082, -0.207);
      mouthOpen.scale.set(0.85, 0.15, 0.35);
      headPivot.add(mouthOpen);
      for (const x of [-0.22, 0.22]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), skin);
        ear.position.set(x, 0, 0);
        headPivot.add(ear);
      }
      const legMat = material(person.color);
      for (const offset of [-0.15, 0.15]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.68), legMat);
        leg.position.set(offset, 0.75, -0.34);
        avatar.add(leg);
      }
      const tag = createNameTag(person.connected === false ? `${person.name} · reconnecting` : person.name, appearance.outfitColor);
      if (tag) {
        tag.position.set(0, 2.28, 0);
        avatar.add(tag);
      }
      avatarGroups.push({ id: person.id, group: avatar, wavingArm, headPivot, eyes, brows, mouth, mouthOpen, torso });
      scene.add(avatar);
    });

    // First-person legs and hands provide a sense of sitting in the assigned seat.
    const selfBody = new THREE.Group();
    selfBody.position.set(mySeat.x, 0, mySeat.z);
    selfBody.rotation.y = mySeat.yaw;
    scene.add(selfBody);
    const selfCloth = material(myAppearance.outfitColor);
    const selfShoes = material("#352f29");
    let selfWaveHand: THREE.Mesh | null = null;
    for (const offset of [-0.17, 0.17]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.17, 0.78), selfCloth);
      leg.position.set(offset, 0.42, -0.36);
      selfBody.add(leg);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.24), selfShoes);
      shoe.position.set(offset, 0.34, -0.78);
      selfBody.add(shoe);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), material(myAppearance.skinTone));
      hand.position.set(offset * 1.9, 0.7, 0.12);
      selfBody.add(hand);
      if (offset > 0) selfWaveHand = hand;
    }

    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    const resetView = () => {
      view.yaw = homeYaw;
      view.pitch = homePitch;
      camera.fov = 72;
      camera.updateProjectionMatrix();
      camera.rotation.set(view.pitch, view.yaw, 0, "YXZ");
    };
    resetRef.current = resetView;
    zoomRef.current = (direction) => {
      camera.fov = THREE.MathUtils.clamp(camera.fov + direction * 6, 42, 84);
      camera.updateProjectionMatrix();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      view.dragging = true;
      view.pointerX = event.clientX;
      view.pointerY = event.clientY;
      mount.focus();
      mount.setPointerCapture(event.pointerId);
      setLooking(true);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!view.dragging) return;
      const dx = event.clientX - view.pointerX;
      const dy = event.clientY - view.pointerY;
      view.pointerX = event.clientX;
      view.pointerY = event.clientY;
      const yawLimit = mySeat.side === "front" ? 1.28 : 1.34;
      view.yaw = THREE.MathUtils.clamp(view.yaw - dx * 0.0042, homeYaw - yawLimit, homeYaw + yawLimit);
      view.pitch = THREE.MathUtils.clamp(view.pitch - dy * 0.0034, -0.58, 0.62);
      camera.rotation.set(view.pitch, view.yaw, 0, "YXZ");
    };
    const onPointerUp = () => {
      view.dragging = false;
      setLooking(false);
    };
    const interactionRaycaster = new THREE.Raycaster();
    const interactionPointer = new THREE.Vector2();
    const onContextMenu = (event: MouseEvent) => {
      event.preventDefault();
      const bounds = renderer.domElement.getBoundingClientRect();
      interactionPointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
      interactionPointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
      interactionRaycaster.setFromCamera(interactionPointer, camera);
      // Raycast the visible scene so solid cabin objects correctly occlude targets behind them.
      const hit = interactionRaycaster.intersectObjects(scene.children, true)[0];
      if (!hit) return;
      let target: THREE.Object3D | null = hit.object;
      while (target && !target.userData.interactionId) target = target.parent;
      const id = target?.userData.interactionId as string | undefined;
      const action = id ? interactionActions.get(id) : undefined;
      if (!id || !action) return;
      const active = !interactionStates.get(id);
      setInteractionNotice(action(active));
      onCabinInteraction(id, active);
      if (interactionTimerRef.current !== null) window.clearTimeout(interactionTimerRef.current);
      interactionTimerRef.current = window.setTimeout(() => setInteractionNotice(""), 2400);
    };
    const capturePhoto = () => {
      // Capture only on demand. Rendering to the default framebuffer and encoding
      // synchronously keeps the download inside the user's click activation, while
      // avoiding preserveDrawingBuffer overhead during normal gameplay.
      try {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
        const dataUrl = renderer.domElement.toDataURL("image/png");
        const memory: PhotoMemory = { id: crypto.randomUUID(), dataUrl, createdAt: Date.now() };
        setMemories(current => [memory, ...current].slice(0, 24));
        const database = photoDbRef.current;
        if (database) {
          const transaction = database.transaction("photos", "readwrite");
          transaction.objectStore("photos").put(memory);
          transaction.oncomplete = () => {
            const read = database.transaction("photos", "readonly").objectStore("photos").getAll();
            read.onsuccess = () => {
              const all = (read.result as PhotoMemory[]).sort((a, b) => b.createdAt - a.createdAt);
              const stale = all.slice(24);
              if (stale.length) {
                const cleanup = database.transaction("photos", "readwrite").objectStore("photos");
                stale.forEach(photo => cleanup.delete(photo.id));
              }
            };
          };
        }
        const link = document.createElement("a");
        link.href = dataUrl;
        link.download = `vansantai7-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
        link.style.display = "none";
        document.body.appendChild(link);
        link.click();
        link.remove();
        setInteractionNotice("Photo saved to your device.");
      } catch (error) {
        console.error("VanSantai7 photo capture failed", error);
        setInteractionNotice("Photo capture failed. Please try again.");
      }
      if (interactionTimerRef.current !== null) window.clearTimeout(interactionTimerRef.current);
      interactionTimerRef.current = window.setTimeout(() => setInteractionNotice(""), 2400);
    };
    captureRef.current = capturePhoto;
    setPhotoReady(true);
    const onKeyDown = (event: KeyboardEvent) => {
      const step = 0.075;
      const yawLimit = mySeat.side === "front" ? 1.28 : 1.34;
      if (event.key === "ArrowLeft") view.yaw = THREE.MathUtils.clamp(view.yaw + step, homeYaw - yawLimit, homeYaw + yawLimit);
      else if (event.key === "ArrowRight") view.yaw = THREE.MathUtils.clamp(view.yaw - step, homeYaw - yawLimit, homeYaw + yawLimit);
      else if (event.key === "ArrowUp") view.pitch = THREE.MathUtils.clamp(view.pitch + step, -0.58, 0.62);
      else if (event.key === "ArrowDown") view.pitch = THREE.MathUtils.clamp(view.pitch - step, -0.58, 0.62);
      else return;
      event.preventDefault();
      camera.rotation.set(view.pitch, view.yaw, 0, "YXZ");
    };

    mount.addEventListener("pointerdown", onPointerDown);
    mount.addEventListener("pointermove", onPointerMove);
    mount.addEventListener("pointerup", onPointerUp);
    mount.addEventListener("pointercancel", onPointerUp);
    mount.addEventListener("contextmenu", onContextMenu);
    mount.addEventListener("keydown", onKeyDown);
    mount.tabIndex = 0;
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    resize();
    camera.rotation.set(view.pitch, view.yaw, 0, "YXZ");

    // A 45 FPS ceiling reduces CPU/GPU churn on integrated graphics while keeping look input smooth.
    let lastRenderedAt = 0;
    const targetFrameInterval = 1000 / 45;
    renderer.setAnimationLoop((time) => {
      if (lastRenderedAt !== 0 && time - lastRenderedAt < targetFrameInterval) return;
      lastRenderedAt = time;
      const startedAt = journeyStartedAtRef.current;
      if (startedAt) {
        // All clients derive route phase and scenery offset from the same server timestamp.
        const now = Date.now();
        const pausedMs = journeyPausedDurationRef.current + (restStopOpenedAtRef.current === null ? 0 : now - restStopOpenedAtRef.current);
        const elapsed = Math.max(0, (now - startedAt - pausedMs) / 1000);
        const routeTime = elapsed % 240;
        const routeCycle = Math.floor(elapsed / 240);
        const forestTime = Math.max(0, Math.min(routeTime, 80));
        const mountainTime = Math.max(0, Math.min(routeTime - 80, 70));
        const riversideTime = Math.max(0, Math.min(routeTime - 175, 65));
        const totalDrivingTime = routeCycle * 215 + forestTime + mountainTime + riversideTime;
        const driving = !(routeTime >= 150 && routeTime < 175) && !restStopOpenRef.current;
        restStop.visible = !driving || restStopOpenRef.current;
        mountainPass.visible = routeTime >= 80 && routeTime < 150;
        riverside.visible = routeTime >= 175;
        // The scenery moves in the opposite direction to the van. Different speeds create
        // strong near-field parallax, so motion remains visible from every seat orientation.
        for (const { mesh, baseZ } of terrainChunks) {
          mesh.position.z = ((baseZ + totalDrivingTime * 1.15 + 124) % 176 + 176) % 176 - 124;
        }
        for (const tree of treeGroups) {
          const baseZ = Number(tree.userData.baseZ ?? tree.position.z);
          tree.position.z = ((baseZ + totalDrivingTime * 5.2 + 31) % 39 + 39) % 39 - 31;
        }
        for (const { group, baseZ } of scenicVegetationChunks) {
          group.position.z = ((baseZ + totalDrivingTime * 4.2 + 84) % 84 + 84) % 84 - 84;
        }
        for (const hill of foothillGroups) {
          const baseZ = Number(hill.userData.baseZ ?? hill.position.z);
          hill.position.z = ((baseZ + totalDrivingTime * 0.92 + 72) % 72 + 72) % 72 - 72;
        }
        for (const ridge of distantRidgeMeshes) {
          const baseZ = Number(ridge.userData.baseZ ?? ridge.position.z);
          ridge.position.z = ((baseZ + totalDrivingTime * 0.72 + 44) % 54 + 54) % 54 - 44;
        }
        for (const rail of guardrailGroups) {
          const baseZ = Number(rail.userData.baseZ ?? rail.position.z);
          rail.position.z = ((baseZ + totalDrivingTime * 9.5 + 50) % 55 + 55) % 55 - 50;
        }
        for (const lantern of lanternGroups) {
          const baseZ = Number(lantern.userData.baseZ ?? lantern.position.z);
          lantern.position.z = ((baseZ + totalDrivingTime * 8.2 + 55) % 60 + 60) % 60 - 55;
        }
        for (const tree of broadleafGroups) {
          const baseZ = Number(tree.userData.baseZ ?? tree.position.z);
          tree.position.z = ((baseZ + totalDrivingTime * 3.1 + 48) % 56 + 56) % 56 - 48;
        }
        for (const marker of passingMarkers) {
          const baseZ = Number(marker.userData.baseZ ?? marker.position.z);
          marker.position.z = ((baseZ + totalDrivingTime * 9.5 + 50) % 55 + 55) % 55 - 50;
        }
        for (const mark of roadMarks) {
          const baseZ = Number(mark.userData.baseZ ?? mark.position.z);
          mark.position.z = ((baseZ + totalDrivingTime * 14 + 63) % 60 + 60) % 60 - 63;
        }
        for (const prop of roadsideProps) {
          const baseZ = Number(prop.userData.baseZ ?? prop.position.z);
          prop.position.z = ((baseZ + totalDrivingTime * 8.2 + 55) % 60 + 60) % 60 - 55;
        }
        // Distant cloud drift is intentionally slower than roadside parallax.
        cloudGroups.forEach((cloud) => {
          const phase = totalDrivingTime * 0.003 + Number(cloud.userData.phase ?? 0);
          cloud.position.x = Number(cloud.userData.baseX ?? cloud.position.x) + Math.sin(phase) * 0.38;
        });
        const outsideTint = routeTime >= 80 && routeTime < 150
          ? mountainWindowTint
          : routeTime >= 175 ? riversideWindowTint : forestWindowTint;
        windowBounces.forEach((bounce, index) => {
          bounce.color.lerp(outsideTint, 0.06);
          bounce.intensity = 1.9 + Math.sin(elapsed * 0.32 + index) * 0.18;
        });
        lakeRipples.forEach(({ mesh, material: rippleMaterial, phase }) => {
          const pulse = (time * 0.00012 + phase) % 1;
          const scale = 0.72 + pulse * 1.35;
          mesh.scale.setScalar(scale);
          rippleMaterial.opacity = (1 - pulse) * 0.14;
        });
        // A restrained suspension sway makes the cabin feel like one moving vehicle.
        const roadMotion = Math.min(1, Math.max(0, (driving ? 1 : 0)));
        cabin.rotation.z = Math.sin(elapsed * 1.15) * 0.0035 * roadMotion;
        cabin.rotation.x = Math.cos(elapsed * 0.82) * 0.0022 * roadMotion;
        selfBody.rotation.z = Math.sin(elapsed * 1.15 + 0.5) * 0.002 * roadMotion;
        mountainPass.position.z = ((-totalDrivingTime * 1.35) % 48 + 48) % 48;
        riverside.position.z = ((-totalDrivingTime * 1.7) % 58 + 58) % 58;
        // Rain sweeps through the mountain pass and fades before the riverside opens up.
        const automaticRain = routeTime >= 112 && routeTime < 154
          ? Math.min(1, (routeTime - 112) / 8, (154 - routeTime) / 8) : 0;
        const weather = environmentRef.current.weather;
        const rainStrength = weather === "rain" ? 0.72 : weather === "fog" ? 0.08 : weather === "clear" ? 0 : automaticRain;
        rainMaterial.opacity = rainStrength * 0.58;
        // Rain particles are static outside the short weather event; avoid uploading the
        // particle buffer every frame when it is invisible.
        if (rainStrength > 0.01) {
          const positions = rainGeometry.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < positions.count; i++) {
            let y = positions.getY(i) - 0.24;
            let z = positions.getZ(i) + 0.035;
            if (y < 0) {
              y = 12 + (i % 7) * 0.25;
              z = -45 + (i * 13 % 42);
            }
            positions.setY(i, y);
            positions.setZ(i, z);
          }
          positions.needsUpdate = true;
        }
        const configuredTime = environmentRef.current.timeOfDay;
        const timeOfDay = configuredTime === "auto" ? (routeTime >= 175 ? "dusk" : routeTime >= 80 ? "day" : "night") : configuredTime;
        const dusk = timeOfDay === "day" ? 0 : timeOfDay === "dusk" ? 0.52 : 1;
        skyColor.copy(daySkyColor).lerp(baseSkyColor, dusk).lerp(duskSkyColor, timeOfDay === "dusk" ? 0.35 : 0);
        moon.intensity = timeOfDay === "day" ? 0.55 : timeOfDay === "dusk" ? 1.05 : 1.45;
        environmentFog.near = weather === "fog" ? 8 : rainStrength > 0.1 ? 17 : 24;
        environmentFog.far = weather === "fog" ? 28 : rainStrength > 0.1 ? 48 : 58;
        cabinGlow.intensity = ambienceRef.current.lights ? 24 : 4;
        glass.opacity = ambienceRef.current.windowShades ? 0.34 : 0.16;
        windowBounces.forEach((bounce) => { bounce.intensity *= ambienceRef.current.ventilation === "high" ? 1.12 : ambienceRef.current.ventilation === "off" ? 0.82 : 1; });
        // Small suspension movement is tied to the shared journey clock (not local frame rate).
        camera.position.x = mySeat.x + (driving ? Math.sin(elapsed * 1.25) * 0.026 : 0);
        camera.position.y = 1.48 + (driving ? Math.sin(elapsed * 2.1) * 0.014 : 0);
        camera.position.z = mySeat.z + (driving ? Math.cos(elapsed * 1.05) * 0.022 : 0);
      } else {
        restStop.visible = restStopOpenRef.current;
        mountainPass.visible = false;
        riverside.visible = false;
        rainMaterial.opacity = 0;
        windowBounces.forEach((bounce) => { bounce.intensity = 1.2; });
        camera.position.set(mySeat.x, 1.48, mySeat.z);
        cabin.rotation.set(0, 0, 0);
        selfBody.rotation.z = 0;
      }
      fireflies.forEach((firefly, index) => {
        const phase = time * 0.0007 + index * 1.7;
        firefly.position.x = Number(firefly.userData.baseX) + Math.sin(phase) * 0.18;
        firefly.position.y = Number(firefly.userData.baseY) + Math.sin(phase * 1.3) * 0.22;
        firefly.position.z = Number(firefly.userData.baseZ) + Math.cos(phase * 0.7) * 0.16;
        firefly.scale.setScalar(0.72 + (Math.sin(phase * 1.8) + 1) * 0.22);
      });
      const now = Date.now();
      const activeJourneyStart = journeyStartedAtRef.current;
      const pausedMs = journeyPausedDurationRef.current + (restStopOpenedAtRef.current === null ? 0 : now - restStopOpenedAtRef.current);
      const avatarRouteTime = activeJourneyStart === null ? 0 : Math.max(0, (now - activeJourneyStart - pausedMs) / 1000) % 240;
      const avatarRouteDriving = activeJourneyStart !== null && !(avatarRouteTime >= 150 && avatarRouteTime < 175);
      avatarGroups.forEach(({ id, group, wavingArm, headPivot, eyes, brows, mouth, mouthOpen, torso }, index) => {
        const idlePhase = time * 0.001 + index * 1.7;
        group.position.y = Math.sin(idlePhase * 1.2) * 0.012;
        const routeDriving = avatarRouteDriving;
        group.rotation.z = routeDriving ? Math.sin(idlePhase * 1.15) * 0.002 : 0;
        torso.scale.y = 1 + Math.sin(idlePhase * 1.6) * 0.012;
        headPivot.rotation.y = Math.sin(idlePhase * 0.55) * 0.1;
        headPivot.rotation.x = Math.sin(idlePhase * 0.8) * 0.018;
        const blinkPhase = (time * 0.001 + index * 1.93) % 4.8;
        const blinkScale = blinkPhase < 0.14 ? 0.08 : 1;
        eyes.forEach(eye => { eye.scale.y = blinkScale; });
        const gesture = gesturesRef.current[id];
        const elapsed = gesture ? now - gesture.startedAt : Number.POSITIVE_INFINITY;
        const activeGesture = elapsed >= 0 && elapsed < 2100 ? gesture?.gesture : undefined;
        const smiling = activeGesture === "laugh" || activeGesture === "cheer" || activeGesture === "highfive";
        mouth.visible = !smiling;
        mouthOpen.visible = smiling;
        mouthOpen.scale.y = activeGesture === "cheer" ? 0.95 : 0.62;
        brows.forEach((brow, browIndex) => {
          brow.rotation.z = (browIndex === 0 ? -1 : 1) * (activeGesture === "nod" ? 0.28 : activeGesture === "laugh" ? -0.08 : 0.12);
        });
        wavingArm.rotation.z = activeGesture === "wave" || activeGesture === "cheer" || activeGesture === "highfive"
          ? Math.PI + Math.sin(elapsed * 0.018) * (activeGesture === "wave" ? 0.28 : 0.12)
          : activeGesture === "laugh" ? -0.42 : activeGesture === "sleep" ? 0.22 : 0;
        headPivot.rotation.x += activeGesture === "nod" ? Math.sin(elapsed * 0.025) * 0.28
          : activeGesture === "laugh" ? Math.sin(elapsed * 0.02) * 0.12 : activeGesture === "sleep" ? 0.22 : 0;
      });
      const selfGesture = gesturesRef.current[currentParticipantId];
      const selfElapsed = selfGesture ? now - selfGesture.startedAt : Number.POSITIVE_INFINITY;
      if (selfWaveHand) {
        const waving = ["wave", "cheer", "highfive"].includes(selfGesture?.gesture ?? "") && selfElapsed >= 0 && selfElapsed < 2100;
        selfWaveHand.position.y = waving ? 1.25 + Math.sin(selfElapsed * 0.018) * 0.1 : 0.7;
        selfWaveHand.position.z = waving ? -0.12 : 0.12;
      }
      renderer.render(scene, camera);
    });

    return () => {
      observer.disconnect();
      renderer.setAnimationLoop(null);
      mount.removeEventListener("pointerdown", onPointerDown);
      mount.removeEventListener("pointermove", onPointerMove);
      mount.removeEventListener("pointerup", onPointerUp);
      mount.removeEventListener("pointercancel", onPointerUp);
      mount.removeEventListener("contextmenu", onContextMenu);
      mount.removeEventListener("keydown", onKeyDown);
      if (interactionTimerRef.current !== null) window.clearTimeout(interactionTimerRef.current);
      interactionTimerRef.current = null;
      resetRef.current = null;
      captureRef.current = null;
      zoomRef.current = null;
      setPhotoReady(false);
      interactionActionsRef.current.clear();
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture>();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
          if ("geometry" in object && object.geometry instanceof THREE.BufferGeometry) geometries.add(object.geometry);
          const list = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
          list.forEach((mat) => {
            materials.add(mat);
            Object.values(mat).forEach((value) => {
              if (value instanceof THREE.Texture) textures.add(value);
            });
          });
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      textures.forEach((texture) => texture.dispose());
      materials.forEach((mat) => mat.dispose());
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
    };
  }, [participantKey, capacity, currentParticipantId]);

  useEffect(() => {
    for (const [interactionId, active] of Object.entries(cabinInteractions)) {
      interactionActionsRef.current.get(interactionId)?.(active);
    }
  }, [cabinInteractions]);

  return (
    <section className="van3d-shell" aria-label="First-person van journey">
      <div className="van3d-viewport" ref={mountRef} aria-label="Drag to look around the van cabin" role="application">
        {webglUnavailable && (
          <div className="van3d-fallback">
            <strong>3D view is unavailable on this device.</strong>
            <span>You can still chat and share videos with your group.</span>
          </div>
        )}
        <div className="van3d-vignette" aria-hidden="true" />
        <div className="van3d-hud">
          <span className={`van3d-live ${journeyPhase === "LAKESIDE REST STOP" ? "resting" : ""}`}><i /> {journeyPhase}</span>
          <span>{count}/{capacity} TRAVELERS</span>
        </div>
        <div className="van3d-look-hint">{looking ? "LOOKING AROUND" : "DRAG TO LOOK · RIGHT-CLICK OBJECTS"}</div>
        <button className="van3d-memories-button" type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => setMemoriesOpen(open => !open)} aria-expanded={memoriesOpen}>
          ▤ MEMORIES <span>{memories.length}</span>
        </button>
        {memoriesOpen && <aside className="van3d-memories-panel" aria-label="Saved trip memories">
          <div className="van3d-memories-heading"><strong>Trip memories</strong><button type="button" onClick={() => setMemoriesOpen(false)} aria-label="Close memories">×</button></div>
          {memories.length ? <div className="van3d-memories-grid">{memories.map(photo => <a key={photo.id} href={photo.dataUrl} download={`vansantai7-memory-${new Date(photo.createdAt).toISOString().replace(/[:.]/g, "-")}.png`} title={new Date(photo.createdAt).toLocaleString()}><img src={photo.dataUrl} alt="Saved VanSantai7 trip memory"/><time>{new Date(photo.createdAt).toLocaleDateString()}</time></a>)}</div> : <p>No photos yet. Capture a moment to start your album.</p>}
          <small>Saved privately in this browser · up to 24 photos</small>
        </aside>}
        <button
          className="van3d-photo-button"
          type="button"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => captureRef.current?.()}
          disabled={webglUnavailable || !photoReady}
          aria-label="Take a photo of the current van view"
        >
          <span aria-hidden="true">▣</span> TAKE PHOTO
        </button>
        {interactionNotice && <div className="van3d-interaction-notice" role="status">{interactionNotice}</div>}
        <div className="van3d-camera-controls" aria-label="Camera zoom controls">
          <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => zoomRef.current?.(-1)} aria-label="Zoom in" disabled={!photoReady}>+</button>
          <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => zoomRef.current?.(1)} aria-label="Zoom out" disabled={!photoReady}>−</button>
          <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => resetRef.current?.()} aria-label="Reset first-person view">↺</button>
        </div>
      </div>
      <div className="van3d-caption">
        <span>✦ A LITTLE SPACE TO BE TOGETHER</span>
        <span>FIRST-PERSON JOURNEY</span>
      </div>
    </section>
  );
}
