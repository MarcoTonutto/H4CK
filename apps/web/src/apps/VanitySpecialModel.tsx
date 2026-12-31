import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import styles from "./ServerPartModel.module.css";

const loader = new GLTFLoader();
const modelCache = new Map<string, Promise<THREE.Group>>();

function loadModel(url: string): Promise<THREE.Group> {
  const cached = modelCache.get(url);
  if (cached) return cached;
  const pending = new Promise<THREE.Group>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      (error) => reject(error),
    );
  });
  modelCache.set(url, pending);
  return pending;
}

function fitModel(source: THREE.Object3D): THREE.Group {
  const root = source.clone(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  root.position.sub(center);
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  root.scale.setScalar(1.35 / maxDim);
  const pivot = new THREE.Group();
  pivot.add(root);
  return pivot;
}

export function VanitySpecialModel({
  assetPath,
  previewPath,
  media,
  size,
}: {
  assetPath: string;
  previewPath: string;
  media: "3d" | "2d";
  size: "store" | "row" | "detail";
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotate = size === "store" || size === "detail";

  useEffect(() => {
    if (media !== "3d") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let disposed = false;
    let frame = 0;
    let pivot: THREE.Group | null = null;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
    });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
    camera.position.set(0.15, 1.55, 2.35);
    camera.lookAt(0, 0, 0);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const environment = pmrem.fromScene(room, 0.04);
    scene.environment = environment.texture;
    room.dispose();
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(2.2, 3.1, 2.4);
    scene.add(key);
    const resize = () => {
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const tick = (now: number) => {
      if (disposed) return;
      if (pivot) {
        pivot.rotation.x = THREE.MathUtils.degToRad(-18);
        pivot.rotation.y = rotate && !reducedMotion
          ? ((now % 10_000) / 10_000) * Math.PI * 2
          : THREE.MathUtils.degToRad(-34);
      }
      renderer.render(scene, camera);
      frame = window.requestAnimationFrame(tick);
    };
    void loadModel(assetPath)
      .then((sceneRoot) => {
        if (disposed) return;
        pivot = fitModel(sceneRoot);
        scene.add(pivot);
      })
      .catch(() => undefined);
    frame = window.requestAnimationFrame(tick);
    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.dispose();
      pmrem.dispose();
    };
  }, [assetPath, media, rotate]);

  if (media !== "3d") {
    return (
      <img
        src={previewPath}
        alt=""
        className={
          size === "detail" ? styles.sceneDetail : styles.sceneRow
        }
      />
    );
  }
  return (
    <canvas
      ref={canvasRef}
      className={
        size === "detail"
          ? `${styles.scene} ${styles.sceneDetail}`
          : size === "store"
            ? `${styles.scene} ${styles.sceneStore}`
            : `${styles.scene} ${styles.sceneRow}`
      }
    />
  );
}
