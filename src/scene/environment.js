import * as THREE from "three";
import { createCity, HILLS } from "./city.js";

const HORIZON = new THREE.Color("#d4f3ff");
const SUN_DIR = new THREE.Vector3(-0.45, 0.42, -0.79).normalize();

const GRASS = [
  ["#3c9a1e", "#c4ee3c"],
  ["#2f8a24", "#a9e23a"],
  ["#3b9440", "#b4e66a"],
];

function createSky(time) {
  const material = new THREE.ShaderMaterial({
    userData: { stratus: "sky" },
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      time,
      zenith: { value: new THREE.Color("#0a52b8") },
      mid: { value: new THREE.Color("#55b4f2") },
      horizon: { value: HORIZON },
      sunDir: { value: SUN_DIR },
    },
  });
  return new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), material);
}

function createHill(x, z, width, height, depth, base, crest) {
  const material = new THREE.ShaderMaterial({
    userData: { stratus: "hill" },
    uniforms: {
      base: { value: new THREE.Color(base) },
      crest: { value: new THREE.Color(crest) },
      haze: { value: HORIZON },
      sunDir: { value: SUN_DIR },
    },
  });
  const hill = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2),
    material,
  );
  hill.scale.set(width, height, depth);
  hill.position.set(x, -0.6, z);
  return hill;
}

function createWater(time) {
  const material = new THREE.ShaderMaterial({
    userData: { stratus: "water" },
    uniforms: {
      time,
      deep: { value: new THREE.Color("#0b86ad") },
      haze: { value: HORIZON },
    },
  });
  const water = new THREE.Mesh(new THREE.CircleGeometry(390, 64), material);
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.35;
  return water;
}

export function createPlatform(
  radius = 3.7,
  shadowWidth = 4,
  shadowDepth = 2.6,
  shadowZ = -0.5,
  across = radius,
) {
  const squash = across / radius;
  const group = new THREE.Group();

  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 0.22, 72),
    new THREE.MeshBasicMaterial({
      color: "#d9fbff",
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  glass.position.y = -0.13;
  glass.scale.z = squash;

  const outline = new THREE.CatmullRomCurve3(
    Array.from(
      { length: 96 },
      (_, i) =>
        new THREE.Vector3(
          Math.cos((i / 96) * Math.PI * 2) * radius,
          0,
          Math.sin((i / 96) * Math.PI * 2) * across,
        ),
    ),
    true,
  );
  const rim = new THREE.Mesh(
    new THREE.TubeGeometry(outline, 192, 0.07, 12, true),
    new THREE.MeshBasicMaterial({ color: "#ffffff" }),
  );
  rim.position.y = -0.02;

  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  gradient.addColorStop(0, "rgba(3, 44, 68, 0.55)");
  gradient.addColorStop(1, "rgba(3, 44, 68, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(shadowWidth, shadowDepth),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.005, shadowZ);

  const catcher = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 72),
    new THREE.ShadowMaterial({
      color: "#032c44",
      opacity: 0.34,
      depthWrite: false,
    }),
  );
  catcher.rotation.x = -Math.PI / 2;
  catcher.scale.y = squash;
  catcher.position.y = 0.008;
  catcher.receiveShadow = true;

  group.add(glass, rim, shadow, catcher);
  return group;
}

const BUBBLES = [
  [-10, 8.5, -4, 1.15],
  [12.4, 2.4, 2, 0.38],
  [-13, 3.2, -12, 0.8],
  [7.4, 10.4, -6, 0.75],
  [6.1, 3.6, 1, 0.3],
  [11.5, 6.2, -10, 1.35],
  [-4.8, 12.2, -9, 0.5],
  [3.9, 13.1, -14, 0.65],
  [-17, 11, -18, 1.6],
  [15, 12.5, -20, 0.9],
];
const BY_THE_SHELF = BUBBLES.map(([x, y, z, r]) => [
  34 + x,
  y,
  Math.min(z, -6),
  r,
]);
const BY_THE_BOARD = [
  [-19.5, 15.5, -10, 1.2],
  [-16, 7, -6, 0.55],
  [-21, 3.2, -12, 0.85],
  [-15, 19.6, -12, 0.7],
  [-6, 20.2, -9, 0.42],
  [3.5, 21, -14, 0.95],
  [11, 19.4, -8, 0.55],
  [14.5, 16.5, -14, 1.2],
  [15, 9.5, -5, 0.38],
  [17, 4.8, -11, 0.75],
].map(([x, y, z, r]) => [-42.2 + x, y, z, r]);

function outOfHome([x, , z, r]) {
  const half = (28 - z) * 0.443;
  return x - r - 1 > 0.25 + half * 0.74 || x + r + 1 < 0.25 - half * 1.26;
}

const BY_HER = [
  [-94, 11, -8, 0.7],
  [-74.5, 13, -10, 0.55],
  [-91.5, 4.2, -5, 0.35],
  [-72, 6.4, -12, 0.85],
  [-88, 15.4, -14, 0.65],
  [-79, 16.2, -9, 0.34],
];

const elsewhere = [
  ...BY_THE_SHELF.filter(outOfHome),
  ...BY_THE_BOARD,
  ...BY_HER,
];

function createBubbles() {
  const material = new THREE.ShaderMaterial({
    userData: { stratus: "bubble" },
    transparent: true,
    depthWrite: false,
    uniforms: { sunDir: { value: SUN_DIR } },
  });
  const geometry = new THREE.SphereGeometry(1, 32, 20);
  const group = new THREE.Group();
  const bubbles = [...BUBBLES, ...elsewhere].map(([x, y, z, r], i) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.setScalar(r);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return { mesh, x, y, phase: i * 1.7 };
  });
  const update = (t) => {
    for (const b of bubbles) {
      b.mesh.position.y = b.y + Math.sin(t * 0.35 + b.phase) * 0.55;
      b.mesh.position.x = b.x + Math.sin(t * 0.21 + b.phase * 2) * 0.3;
    }
  };
  update(0);
  return { group, update };
}

export function createEnvironment(scene) {
  const time = { value: 0 };
  const bubbles = createBubbles();
  const platform = createPlatform();
  const city = createCity(HORIZON);
  scene.add(
    createSky(time),
    createWater(time),
    ...HILLS.map((hill, i) => createHill(...hill, ...GRASS[i])),
    city,
    platform,
    bubbles.group,
  );
  return {
    platform,
    update(t) {
      time.value = t;
      bubbles.update(t);
    },
  };
}
