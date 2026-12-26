import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export type AvatarAppearance = {
  skinTone: string;
  hairColor: string;
  outfitColor: string;
  hairStyle: "short" | "curly" | "long";
  accessory: "none" | "glasses" | "cap" | "headphones";
};

type Props = { appearance: AvatarAppearance };

export default function CharacterPreview3D({ appearance }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
    camera.position.set(0, 1.55, 5.2);
    camera.lookAt(0, 1.15, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
      setUnavailable(false);
    } catch {
      setUnavailable(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight("#f5e8d3", "#4a574b", 2.0));
    const key = new THREE.DirectionalLight("#fff0d8", 2.1);
    key.position.set(-3, 5, 4);
    scene.add(key);
    const fill = new THREE.PointLight("#e6ad79", 8, 8);
    fill.position.set(2, 2, 2);
    scene.add(fill);

    const avatar = new THREE.Group();
    scene.add(avatar);
    const skin = new THREE.MeshStandardMaterial({ color: appearance.skinTone, roughness: 0.88 });
    const hair = new THREE.MeshStandardMaterial({ color: appearance.hairColor, roughness: 0.9 });
    const outfit = new THREE.MeshStandardMaterial({ color: appearance.outfitColor, roughness: 0.82 });
    const shoes = new THREE.MeshStandardMaterial({ color: "#382f2a", roughness: 0.9 });
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, position: [number, number, number]) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      mesh.castShadow = false;
      avatar.add(mesh);
      return mesh;
    };

    add(new THREE.CapsuleGeometry(0.28, 0.62, 4, 10), outfit, [0, 1.03, 0]);
    add(new THREE.SphereGeometry(0.235, 24, 18), skin, [0, 1.82, 0]);
    // Facial features: layered eyes, brows, nose, cheeks and a soft smile.
    const eyeWhite = new THREE.MeshStandardMaterial({ color: "#fff7e9", roughness: 0.45 });
    const iris = new THREE.MeshStandardMaterial({ color: "#594238", roughness: 0.35 });
    const dark = new THREE.MeshStandardMaterial({ color: "#292321", roughness: 0.4 });
    const blush = new THREE.MeshStandardMaterial({ color: "#d98779", transparent: true, opacity: 0.3, roughness: 1 });
    const brow = new THREE.MeshStandardMaterial({ color: appearance.hairColor, roughness: 0.9 });
    for (const x of [-0.078, 0.078]) {
      add(new THREE.SphereGeometry(0.031, 12, 8), eyeWhite, [x, 1.85, -0.213]);
      add(new THREE.SphereGeometry(0.016, 10, 8), iris, [x, 1.85, -0.239]);
      add(new THREE.SphereGeometry(0.008, 8, 6), dark, [x, 1.85, -0.251]);
      const eyebrow = add(new THREE.CapsuleGeometry(0.009, 0.052, 2, 6), brow, [x, 1.91, -0.213]);
      eyebrow.rotation.z = x < 0 ? -0.12 : 0.12;
      add(new THREE.SphereGeometry(0.034, 10, 8), blush, [x * 1.75, 1.775, -0.18]);
    }
    add(new THREE.SphereGeometry(0.025, 10, 8), skin, [0, 1.805, -0.226]);
    const smileCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.052, 1.765, -0.214),
      new THREE.Vector3(0, 1.735, -0.235),
      new THREE.Vector3(0.052, 1.765, -0.214),
    );
    add(new THREE.TubeGeometry(smileCurve, 10, 0.006, 5, false), dark, [0, 0, 0]);
    // Ears and neck make the head connect more naturally to the body.
    for (const x of [-0.225, 0.225]) add(new THREE.SphereGeometry(0.045, 10, 8), skin, [x, 1.81, 0]);
    add(new THREE.CylinderGeometry(0.075, 0.085, 0.13, 10), skin, [0, 1.56, 0]);
    add(new THREE.BoxGeometry(0.17, 0.62, 0.2), outfit, [-0.15, 0.34, 0]);
    add(new THREE.BoxGeometry(0.17, 0.62, 0.2), outfit, [0.15, 0.34, 0]);
    add(new THREE.BoxGeometry(0.2, 0.12, 0.28), shoes, [-0.15, 0.04, -0.04]);
    add(new THREE.BoxGeometry(0.2, 0.12, 0.28), shoes, [0.15, 0.04, -0.04]);
    add(new THREE.CapsuleGeometry(0.085, 0.45, 3, 8), outfit, [-0.36, 1.05, 0]);
    add(new THREE.CapsuleGeometry(0.085, 0.45, 3, 8), outfit, [0.36, 1.05, 0]);
    add(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: "#332c28" }), [-0.075, 1.84, -0.22]);
    add(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: "#332c28" }), [0.075, 1.84, -0.22]);

    add(new THREE.SphereGeometry(0.24, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.53), hair, [0, 1.9, 0]);
    if (appearance.accessory === "glasses") {
      const frame = new THREE.MeshStandardMaterial({ color: "#282d31", metalness: 0.55, roughness: 0.32 });
      for (const x of [-0.078, 0.078]) {
        const lens = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.009, 6, 18), frame);
        lens.position.set(x, 1.84, -0.222);
        avatar.add(lens);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.012, 0.012), frame);
      bridge.position.set(0, 1.84, -0.224);
      avatar.add(bridge);
    } else if (appearance.accessory === "cap") {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.245, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), outfit);
      cap.position.set(0, 1.99, 0);
      avatar.add(cap);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.025, 24), outfit);
      brim.rotation.x = Math.PI / 2;
      brim.position.set(0, 1.92, -0.12);
      avatar.add(brim);
    } else if (appearance.accessory === "headphones") {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.025, 8, 24, Math.PI), hair);
      band.rotation.z = Math.PI;
      band.position.set(0, 1.92, 0);
      avatar.add(band);
      for (const x of [-0.235, 0.235]) {
        const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.09, 3, 8), outfit);
        ear.position.set(x, 1.83, 0);
        avatar.add(ear);
      }
    }
    if (appearance.hairStyle === "long") {
      add(new THREE.CapsuleGeometry(0.12, 0.42, 4, 8), hair, [0, 1.55, 0.13]);
    } else if (appearance.hairStyle === "curly") {
      for (const [x, y, z] of [[-0.16, 2.0, 0], [-0.08, 2.07, 0.04], [0, 2.09, 0.02], [0.09, 2.06, 0.03], [0.17, 1.99, 0]] as [number, number, number][]) {
        add(new THREE.SphereGeometry(0.105, 12, 10), hair, [x, y, z]);
      }
    }

    const platform = new THREE.Mesh(
      new THREE.CylinderGeometry(0.8, 0.88, 0.12, 40),
      new THREE.MeshStandardMaterial({ color: "#8b795f", roughness: 0.9 }),
    );
    platform.position.y = -0.08;
    avatar.add(platform);

    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    resize();
    renderer.setAnimationLoop((time) => {
      avatar.rotation.y = Math.sin(time * 0.00035) * 0.18;
      renderer.render(scene, camera);
    });

    return () => {
      observer.disconnect();
      renderer.setAnimationLoop(null);
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          geometries.add(object.geometry);
          (Array.isArray(object.material) ? object.material : [object.material]).forEach((item) => materials.add(item));
        }
      });
      geometries.forEach((item) => item.dispose());
      materials.forEach((item) => item.dispose());
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
    };
  }, [appearance.skinTone, appearance.hairColor, appearance.outfitColor, appearance.hairStyle, appearance.accessory]);

  return (
    <div className="character-preview" ref={mountRef} aria-label="3D character preview">
      {unavailable && (
        <div className="character-preview-fallback" aria-hidden="true">
          <span className="preview-hair" style={{ background: appearance.hairColor }} />
          <span className="preview-head" style={{ background: appearance.skinTone }} />
          <span className="preview-body" style={{ background: appearance.outfitColor }} />
          <span className="preview-feet" />
        </div>
      )}
    </div>
  );
}
