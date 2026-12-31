import { useEffect, useRef, useState } from "react";
import {
  isServerComponentKind,
  SERVER_COMPONENT_NAMES,
  serverComponentMaxLevel,
  type ServerComponentKind,
} from "@h4ck/shared";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import styles from "./ServerPartModel.module.css";

const loader = new GLTFLoader();
const modelCache = new Map<string, Promise<THREE.Group>>();

const SPIN_MS = 10_000;
const TILT_X = THREE.MathUtils.degToRad(-18);
const REST_Y = THREE.MathUtils.degToRad(-34);

export function parseServerPartLabel(
  name: string,
): { kind: ServerComponentKind; level: number } | null {
  const cleaned = name.replace(/\s+infected$/i, "").trim();
  const match = /^(.*) level (\d+)$/.exec(cleaned);
  if (!match) return null;
  const label = match[1];
  const level = Number(match[2]);
  for (const kind of Object.keys(
    SERVER_COMPONENT_NAMES,
  ) as ServerComponentKind[]) {
    if (SERVER_COMPONENT_NAMES[kind] === label) {
      if (level >= 1 && level <= serverComponentMaxLevel(kind)) {
        return { kind, level };
      }
    }
  }
  return null;
}

export function serverPartModelSrc(
  kind: ServerComponentKind,
  level: number,
): string {
  return `/server-parts/${kind.replaceAll("_", "-")}-level-${level}.glb`;
}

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

function createRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  return renderer;
}

function createStage(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  // Look down enough to show the tops of flat parts such as disks and boards.
  camera.position.set(0.15, 1.55, 2.35);
  camera.lookAt(0, 0, 0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  scene.environment = environment.texture;
  room.dispose();

  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.05);
  key.position.set(2.2, 3.1, 2.4);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xb9c7d6, 0.4);
  fill.position.set(-2.4, 1.2, 1.1);
  scene.add(fill);

  const dispose = () => {
    environment.dispose();
    pmrem.dispose();
  };
  return { scene, camera, dispose };
}

const snapshotCache = new Map<string, Promise<string>>();
let snapshotRenderer: THREE.WebGLRenderer | null = null;

function renderSnapshot(url: string): Promise<string> {
  const cached = snapshotCache.get(url);
  if (cached) return cached;
  const pending = loadModel(url).then((source) => {
    snapshotRenderer ??= createRenderer(document.createElement("canvas"));
    snapshotRenderer.setSize(256, 256, false);
    const { scene, camera, dispose } = createStage(snapshotRenderer);
    const pivot = fitModel(source);
    pivot.rotation.set(TILT_X, REST_Y, 0);
    scene.add(pivot);
    snapshotRenderer.render(scene, camera);
    // Read in the same task as the render, before the buffer is cleared.
    const image = snapshotRenderer.domElement.toDataURL("image/png");
    dispose();
    return image;
  });
  pending.catch(() => snapshotCache.delete(url));
  snapshotCache.set(url, pending);
  return pending;
}

/**
 * Still picture of a part, for long grids: browsers allow only a few live
 * WebGL canvases at once.
 */
export function useServerPartSnapshot(
  kind: ServerComponentKind,
  level: number,
): string | null {
  const [image, setImage] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setImage(null);
    void renderSnapshot(serverPartModelSrc(kind, level))
      .then((next) => {
        if (active) setImage(next);
      })
      .catch(() => {
        // Keep the empty tile if the approved model cannot load.
      });
    return () => {
      active = false;
    };
  }, [kind, level]);
  return image;
}

export function ServerPartModel({
  kind,
  level,
  size,
}: {
  kind: string;
  level: number;
  size: "store" | "row" | "detail";
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotate = size === "store" || size === "detail";

  useEffect(() => {
    if (!isServerComponentKind(kind)) return;
    const maxLevel = serverComponentMaxLevel(kind);
    if (!Number.isInteger(level) || level < 1 || level > maxLevel) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let frame = 0;
    let pivot: THREE.Group | null = null;

    const renderer = createRenderer(canvas);

    const { scene, camera, dispose } = createStage(renderer);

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
        pivot.rotation.x = TILT_X;
        if (rotate && !reducedMotion) {
          pivot.rotation.y = ((now % SPIN_MS) / SPIN_MS) * Math.PI * 2;
        } else {
          pivot.rotation.y = REST_Y;
        }
      }
      renderer.render(scene, camera);
      frame = window.requestAnimationFrame(tick);
    };

    void loadModel(serverPartModelSrc(kind, level))
      .then((source) => {
        if (disposed) return;
        pivot = fitModel(source);
        scene.add(pivot);
      })
      .catch(() => {
        // Keep the empty stage if the approved model cannot load.
      });

    frame = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      dispose();
      renderer.dispose();
    };
  }, [kind, level, rotate]);

  if (!isServerComponentKind(kind)) return null;
  const name = SERVER_COMPONENT_NAMES[kind];
  const sceneClass =
    size === "row"
      ? `${styles.scene} ${styles.sceneRow}`
      : size === "detail"
        ? `${styles.scene} ${styles.sceneDetail}`
        : `${styles.scene} ${styles.sceneStore}`;

  return (
    <div
      className={sceneClass}
      data-testid="server-part-model"
      data-part-kind={kind}
      data-part-level={String(level)}
      data-rotate={rotate ? "true" : "false"}
      role="img"
      aria-label={`${name} level ${level}`}
    >
      <canvas ref={canvasRef} className={styles.canvas} />
    </div>
  );
}
