import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export type AvatarAppearance = {
  skinTone: string;
  hairColor: string;
  outfitColor: string;
  hairStyle: "short" | "curly" | "long";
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
    add(new THREE.BoxGeometry(0.17, 0.62, 0.2), outfit, [-0.15, 0.34, 0]);
    add(new THREE.BoxGeometry(0.17, 0.62, 0.2), outfit, [0.15, 0.34, 0]);
    add(new THREE.BoxGeometry(0.2, 0.12, 0.28), shoes, [-0.15, 0.04, -0.04]);
    add(new THREE.BoxGeometry(0.2, 0.12, 0.28), shoes, [0.15, 0.04, -0.04]);
    add(new THREE.CapsuleGeometry(0.085, 0.45, 3, 8), outfit, [-0.36, 1.05, 0]);
    add(new THREE.CapsuleGeometry(0.085, 0.45, 3, 8), outfit, [0.36, 1.05, 0]);
    add(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: "#332c28" }), [-0.075, 1.84, -0.22]);
    add(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: "#332c28" }), [0.075, 1.84, -0.22]);

    add(new THREE.SphereGeometry(0.24, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.53), hair, [0, 1.9, 0]);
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
  }, [appearance.skinTone, appearance.hairColor, appearance.outfitColor, appearance.hairStyle]);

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
