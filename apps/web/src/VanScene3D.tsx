import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import "./VanScene3D.css";

type Person = { id: string; name: string; color: string; isOwner: boolean };
type Props = { participants: Person[]; capacity: number; count: number };

export default function VanScene3D({ participants, capacity, count }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  // Socket room updates also replace the participants array when only chat changes.
  // Rebuild the expensive WebGL scene only when seat occupants actually change.
  const participantKey = JSON.stringify(participants.map(({ id, name, color, isOwner }) => [id, name, color, isOwner]));
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#172723");
    scene.fog = new THREE.Fog("#172723", 10, 24);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
    camera.position.set(0, 3.7, 9.5);
    camera.lookAt(0, 1.35, -0.4);
    cameraRef.current = camera;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "low-power" });
      setWebglUnavailable(false);
    } catch {
      setWebglUnavailable(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.25, -0.5);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.minDistance = 6;
    controls.maxDistance = 13;
    controls.minPolarAngle = 0.68;
    controls.maxPolarAngle = 1.43;
    controls.minAzimuthAngle = -0.85;
    controls.maxAzimuthAngle = 0.85;
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight("#d9e2cf", "#453628", 2.0));
    const moonLight = new THREE.DirectionalLight("#c6d9d0", 2.2);
    moonLight.position.set(-4, 7, -5);
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.set(1024, 1024);
    scene.add(moonLight);
    const warm = new THREE.PointLight("#ffc98b", 35, 9);
    warm.position.set(0, 3.1, 1.3);
    scene.add(warm);

    const mat = (color: string, roughness = 0.82) => new THREE.MeshStandardMaterial({ color, roughness });
    const wood = mat("#9b7957"), woodLight = mat("#c2a47a"), green = mat("#405b49");
    const cream = mat("#e4d5b7"), dark = mat("#263a32"), glass = new THREE.MeshStandardMaterial({ color: "#314b50", roughness: 0.25, metalness: 0.12 });
    const addBox = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, cast = true) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z); mesh.castShadow = cast; mesh.receiveShadow = true; scene.add(mesh); return mesh;
    };
    const addSphere = (radius: number, material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 14), material);
      mesh.position.set(x, y, z); mesh.castShadow = true; scene.add(mesh); return mesh;
    };

    // Cabin shell: open roof and front keep the interior visible while preserving real depth.
    addBox(6.1, 0.22, 7.4, wood, 0, 0, -0.1);
    addBox(6.1, 0.13, 7.4, woodLight, 0, -0.17, -0.1, false);
    addBox(0.18, 2.9, 7.2, wood, -3.02, 1.5, -0.1);
    addBox(0.18, 2.9, 7.2, wood, 3.02, 1.5, -0.1);
    addBox(6.1, 0.2, 0.2, woodLight, 0, 2.95, -3.72);
    addBox(6.1, 0.15, 0.2, woodLight, 0, 2.92, 3.5);
    addBox(6.1, 0.16, 0.18, woodLight, 0, 2.65, -3.68);

    // Rear panoramic window and quiet mountain silhouettes outside.
    addBox(4.85, 1.55, 0.1, glass, 0, 1.95, -3.58, false);
    addBox(5.05, 0.12, 0.16, cream, 0, 2.78, -3.48);
    addBox(5.05, 0.12, 0.16, cream, 0, 1.12, -3.48);
    addBox(0.12, 1.65, 0.16, cream, -2.52, 1.95, -3.48);
    addBox(0.12, 1.65, 0.16, cream, 2.52, 1.95, -3.48);
    const mountainMat = mat("#40594b");
    for (let i = 0; i < 8; i++) {
      const mountain = new THREE.Mesh(new THREE.ConeGeometry(0.9 + (i % 3) * 0.28, 1.8 + (i % 2) * 0.8, 5), mountainMat);
      mountain.position.set(-3.1 + i * 0.9, 1.0, -4.05);
      mountain.scale.z = 0.22; scene.add(mountain);
    }
    addSphere(0.28, mat("#f1ddb5", 0.5), 1.45, 2.48, -4.0);
    const starMat = new THREE.MeshBasicMaterial({ color: "#e6d6b5" });
    for (let i = 0; i < 18; i++) {
      const star = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), starMat);
      star.position.set(-2.2 + (i * 0.53) % 4.4, 1.45 + (i % 4) * 0.28, -4.02);
      scene.add(star);
    }

    // Warm cabin lamps.
    for (const x of [-2.45, 2.45]) {
      addSphere(0.09, mat("#f5c98e", 0.35), x, 2.45, -2.8);
      const lamp = new THREE.PointLight("#f3bf7d", 18, 4);
      lamp.position.set(x, 2.35, -2.55); scene.add(lamp);
    }

    // Woven rug and aisle.
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 4.8), mat("#596c56"));
    rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.125, -0.15); scene.add(rug);
    for (let i = 0; i < 9; i++) addBox(3.8, 0.012, 0.018, mat("#829071"), 0, 0.14, -2.25 + i * 0.52, false);

    const addNameTag = (name: string, x: number, y: number, z: number) => {
      const canvas = document.createElement("canvas");
      canvas.width = 512; canvas.height = 128;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.fillStyle = "rgba(24, 37, 31, 0.88)";
      context.beginPath();
      context.roundRect(8, 8, 496, 112, 28);
      context.fill();
      context.strokeStyle = "rgba(232, 213, 183, 0.72)";
      context.lineWidth = 4;
      context.stroke();
      context.font = "600 42px Arial, sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillStyle = "#f1e4cd";
      const label = name.length > 18 ? name.slice(0, 17) + "…" : name;
      context.fillText(label, 256, 65, 450);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
      sprite.position.set(x, y, z);
      sprite.scale.set(1.12, 0.28, 1);
      scene.add(sprite);
    };

    // Seven real seat assemblies, with live participant colours and initials.
    const seatPositions = [
      [-1.95, -1.95], [-0.65, -1.95], [0.65, -1.95], [1.95, -1.95],
      [-1.3, 0.35], [0, 0.35], [1.3, 0.35]
    ];
    const seatCount = Math.min(7, Math.max(capacity, participants.length));
    for (let i = 0; i < seatCount; i++) {
      const [x, z] = seatPositions[i];
      const person = participants[i];
      const upholstery = mat(person?.color ?? "#61715e");
      addBox(0.94, 0.22, 0.92, woodLight, x, 0.42, z);
      addBox(0.86, 0.18, 0.82, upholstery, x, 0.61, z + 0.03);
      addBox(0.86, 1.05, 0.2, green, x, 1.12, z - 0.34);
      addBox(0.74, 0.83, 0.08, upholstery, x, 1.16, z - 0.22);
      addBox(0.13, 0.7, 0.72, woodLight, x - 0.5, 0.86, z + 0.02);
      addBox(0.13, 0.7, 0.72, woodLight, x + 0.5, 0.86, z + 0.02);
      if (person) {
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.38, 4, 8), mat(person.color));
        body.position.set(x, 1.25, z + 0.02); body.castShadow = true; scene.add(body);
        addSphere(0.19, mat("#d5b99a"), x, 1.72, z - 0.02);
        addNameTag(person.name, x, 2.12, z - 0.02);
      } else {
        const cushion = addSphere(0.13, mat("#d4c4a5"), x, 1.48, z - 0.02);
        cushion.scale.set(1, 0.35, 0.35);
      }
    }

    // Small front console, dashboard and a softly glowing emblem.
    addBox(1.8, 0.55, 0.65, dark, 0, 0.55, 3.0);
    addBox(1.9, 0.09, 0.7, woodLight, 0, 0.85, 2.98);
    addSphere(0.12, mat("#e3b47d", 0.4), 0, 1.0, 2.95);

    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height; camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount); resize();
    renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

    return () => {
      observer.disconnect(); renderer.setAnimationLoop(null); controls.dispose();
      scene.traverse(object => {
        if (object instanceof THREE.Mesh) object.geometry.dispose();
        if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach(material => {
            if ("map" in material && material.map instanceof THREE.Texture) material.map.dispose();
            material.dispose();
          });
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
      controlsRef.current = null; cameraRef.current = null;
    };
  }, [participantKey, capacity]);

  function zoom(factor: number) {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const direction = camera.position.clone().sub(controls.target);
    camera.position.copy(controls.target).add(direction.multiplyScalar(factor));
    controls.update();
  }
  function resetView() {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    camera.position.set(0, 3.7, 9.5);
    controls.target.set(0, 1.25, -0.5);
    controls.update();
  }

  return <section className="van3d-shell" aria-label="Interactive three-dimensional van interior">
    <div className="van3d-topline"><span><i /> NIGHT DRIVE · VAN INTERIOR</span><span>DRAG TO LOOK AROUND</span></div>
    <div className="van3d-viewport" ref={mountRef} role="img" aria-label="Three-dimensional van cabin with seats, warm lamps and a moonlit mountain view.">{webglUnavailable && <div className="van3d-fallback">This device cannot display the 3D cabin. You can still chat and share videos with your group.</div>}</div>
    <div className="van3d-controls">
      <button type="button" aria-label="Zoom out" onClick={() => zoom(1.12)}>−</button>
      <button type="button" aria-label="Reset view" onClick={resetView}>↺</button>
      <button type="button" aria-label="Zoom in" onClick={() => zoom(0.89)}>＋</button>
    </div>
    <div className="van3d-caption"><span>{count}/{capacity} SEATS FILLED</span><span>✦ A LITTLE SPACE TO BE TOGETHER</span></div>
  </section>;
}
