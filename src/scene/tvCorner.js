import * as THREE from "three";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { shelfConsoles } from "../data/consoles.js";
import { createBackdrop } from "./backdrop.js";
import { createPlatform } from "./environment.js";

const METRE = 6.4;
const STAND = { width: 2.05, height: 0.56, depth: 0.48 };
const TV = { width: 1.42, height: 0.82, depth: 0.055, bezel: 0.016 };
const CONSOLE_DEPTH = 0.2685;
const CONSOLE_METRE = 7.76;

function box(width, height, depth, radius, material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(
    new RoundedBoxGeometry(
      width * METRE,
      height * METRE,
      depth * METRE,
      4,
      radius * METRE,
    ),
    material,
  );
  mesh.position.set(x * METRE, y * METRE, z * METRE);
  return mesh;
}

const SHELVES = { upper: 0.311, lower: 0.085 };
const SHELF_SCALE = 0.92;
const CONTACT = { margin: 0.045, right: 0.012, back: 0.018, strength: 0.62 };

let blur;
function blurred() {
  if (blur) return blur;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.shadowColor = "#000";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetX = 256;
  ctx.beginPath();
  ctx.roundRect(26 - 256, 26, 76, 76, 14);
  ctx.fill();
  blur = new THREE.CanvasTexture(canvas);
  return blur;
}

function contactShadow(object) {
  const bounds = new THREE.Box3().setFromObject(object);
  const size = bounds.getSize(new THREE.Vector3());
  const centre = bounds.getCenter(new THREE.Vector3());
  const margin = CONTACT.margin * METRE;
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(
      (size.x + margin * 2) * 1.12,
      (size.z + margin * 2) * 1.12,
    ),
    new THREE.MeshBasicMaterial({
      color: "#02202f",
      map: blurred(),
      transparent: true,
      opacity: CONTACT.strength,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(
    centre.x + CONTACT.right * METRE,
    object.position.y + 0.0015 * METRE,
    centre.z - CONTACT.back * METRE,
  );
  shadow.renderOrder = 1;
  return shadow;
}

async function loadShelfConsole(
  { id, shelf, x, standsUp },
  parent,
  environmentMap,
) {
  const gltf = await new GLTFLoader().loadAsync(
    `${import.meta.env.BASE_URL}models/consoles/${id}.glb`,
  );
  const object = new THREE.Group();
  gltf.scene.traverse((node) => {
    if (!node.isMesh) return;
    node.material.envMap = environmentMap;
    node.material.envMapIntensity = 0.95;
    if (node.material.transparent) {
      node.material.transparent = false;
      node.material.depthWrite = true;
      node.material.alphaTest = 0.5;
    }
  });
  gltf.scene.scale.setScalar(METRE * SHELF_SCALE);
  object.add(gltf.scene);
  object.position.set(x * METRE, SHELVES[shelf] * METRE, 0.045 * METRE);
  parent.add(contactShadow(object), object);
  return { id, object, standsUp };
}

function createStand(materials) {
  const stand = new THREE.Group();
  const board = 0.035;
  const foot = 0.05;
  const inner = STAND.width - board * 2;
  stand.add(
    box(
      STAND.width,
      board,
      STAND.depth,
      0.012,
      materials.white,
      0,
      STAND.height - board / 2,
    ),
    box(
      STAND.width,
      board,
      STAND.depth,
      0.012,
      materials.white,
      0,
      foot + board / 2,
    ),
    box(
      inner,
      0.012,
      STAND.depth - 0.05,
      0.004,
      materials.glass,
      0,
      (STAND.height + foot) / 2,
    ),
    box(
      inner,
      STAND.height - foot - board,
      0.012,
      0.004,
      materials.aqua,
      0,
      (STAND.height + foot) / 2,
      -STAND.depth / 2 + 0.02,
    ),
  );
  for (const side of [-1, 1]) {
    stand.add(
      box(
        board,
        STAND.height - foot,
        STAND.depth,
        0.012,
        materials.white,
        (side * (STAND.width - board)) / 2,
        (STAND.height + foot) / 2,
      ),
    );
    for (const front of [-1, 1]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.022 * METRE,
          0.014 * METRE,
          foot * METRE,
          24,
        ),
        materials.chrome,
      );
      leg.position.set(
        side * (STAND.width / 2 - 0.09) * METRE,
        (foot / 2) * METRE,
        front * (STAND.depth / 2 - 0.08) * METRE,
      );
      stand.add(leg);
    }
  }
  return stand;
}

function createTelevision(materials, screenTexture) {
  const tv = new THREE.Group();
  const lift = 0.07;
  const middle = lift + TV.height / 2;
  tv.add(box(TV.width, TV.height, TV.depth, 0.012, materials.black, 0, middle));
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(
      (TV.width - TV.bezel * 2) * METRE,
      (TV.height - TV.bezel * 2.6) * METRE,
    ),
    new THREE.MeshBasicMaterial({ map: screenTexture }),
  );
  screen.name = "tv-screen";
  screen.position.set(
    0,
    (middle + TV.bezel * 0.3) * METRE,
    (TV.depth / 2 + 0.001) * METRE,
  );
  tv.add(screen);
  const lamp = new THREE.Mesh(
    new THREE.CircleGeometry(0.004 * METRE, 16),
    new THREE.MeshBasicMaterial({ color: "#58d8ff" }),
  );
  lamp.position.set(
    0,
    (lift + TV.bezel * 0.55) * METRE,
    (TV.depth / 2 + 0.002) * METRE,
  );
  tv.add(lamp);
  tv.add(
    box(
      0.09,
      lift + 0.05,
      0.025,
      0.008,
      materials.chrome,
      0,
      (lift + 0.05) / 2,
      -0.015,
    ),
    box(0.4, 0.014, 0.2, 0.006, materials.chrome, 0, 0.007, 0),
  );
  return tv;
}

const POWER_LIGHT = { x: -0.3195, y: 0.1054, z: 1.047, radius: 0.019 };

function createConsole(environmentMap) {
  const unit = new THREE.Group();
  const light = new THREE.Mesh(
    new THREE.CircleGeometry(POWER_LIGHT.radius, 24),
    new THREE.MeshBasicMaterial({ color: "#4dff7a" }),
  );
  light.position.set(POWER_LIGHT.x, POWER_LIGHT.y, POWER_LIGHT.z);
  unit.add(light);
  const base = `${import.meta.env.BASE_URL}models/wiiu/`;
  const texture = new THREE.TextureLoader().load(`${base}wii_u_console.webp`);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.24,
    metalness: 0.05,
    envMap: environmentMap,
    envMapIntensity: 0.9,
  });
  const ready = new OBJLoader()
    .loadAsync(`${base}wiiu_console.obj`)
    .then((model) => {
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const centre = bounds.getCenter(new THREE.Vector3());
      const scale = (CONSOLE_DEPTH * CONSOLE_METRE) / size.z;
      model.traverse((node) => node.isMesh && (node.material = material));
      model.scale.setScalar(scale);
      model.position.set(
        -centre.x * scale,
        -bounds.min.y * scale,
        -centre.z * scale,
      );
      unit.add(model);
      unit.parent?.add(contactShadow(unit.clone()));
      return { id: "wiiu", object: unit };
    });
  return { unit, ready };
}

const CABLE_RADIUS = 0.0055;
const CABLE_RISE = STAND.height - 0.46;
const CABLES = [
  [
    [0.781, 0.488, -0.131],
    [0.806, 0.482, -0.182],
    [0.765, 0.467, -0.216],
    [0.66, 0.467, -0.19],
    [0.6, 0.467, -0.1],
    [0.545, 0.478, -0.115],
    [0.455, 0.56, -0.13],
    [0.345, 0.665, -0.115],
    [0.31, 0.69, -0.085],
    [0.31, 0.69, -0.062],
  ],
  [
    [0.844, 0.478, -0.1],
    [0.876, 0.47, -0.165],
    [0.87, 0.468, -0.232],
    [0.862, 0.435, -0.268],
    [0.85, 0.2, -0.272],
    [0.85, -0.08, -0.272],
  ],
  [
    [-0.55, 0.62, -0.062],
    [-0.552, 0.56, -0.115],
    [-0.6, 0.468, -0.18],
    [-0.618, 0.462, -0.246],
    [-0.628, 0.4, -0.272],
    [-0.63, -0.08, -0.272],
  ],
];
const HDMI_PLUGS = [
  { at: [0.784, 0.488, -0.137], turn: -0.45 },
  { at: [0.31, 0.69, -0.068], turn: 0 },
];

function createCables(materials) {
  const cables = new THREE.Group();
  for (const path of CABLES) {
    const raised = path.map(([x, y, z]) =>
      new THREE.Vector3(x, y > 0 ? y + CABLE_RISE : y, z).multiplyScalar(METRE),
    );
    const curve = new THREE.CatmullRomCurve3(raised, false, "centripetal");
    cables.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(curve, 90, CABLE_RADIUS * METRE, 10),
        materials.rubber,
      ),
    );
  }
  for (const { at, turn } of HDMI_PLUGS) {
    const plug = box(
      0.026,
      0.015,
      0.022,
      0.003,
      materials.rubber,
      at[0],
      at[1] + CABLE_RISE,
      at[2],
    );
    const collar = box(
      0.019,
      0.01,
      0.008,
      0.0015,
      materials.chrome,
      0,
      0,
      0.013,
    );
    plug.rotation.y = turn;
    plug.add(collar);
    cables.add(plug);
  }
  return cables;
}

export function createTvCorner(environmentMap) {
  const surface = (options) =>
    new THREE.MeshStandardMaterial({ envMap: environmentMap, ...options });
  const materials = {
    white: surface({
      color: "#e6f2f8",
      roughness: 0.16,
      metalness: 0.08,
      envMapIntensity: 0.85,
    }),
    black: surface({
      color: "#0b0d10",
      roughness: 0.18,
      metalness: 0.2,
      envMapIntensity: 0.75,
    }),
    rubber: surface({
      color: "#16191f",
      roughness: 0.42,
      metalness: 0.1,
      envMapIntensity: 0.7,
    }),
    chrome: surface({ color: "#d9e6ee", roughness: 0.12, metalness: 1 }),
    aqua: surface({ color: "#3fb9e4", roughness: 0.22, metalness: 0.1 }),
    glass: surface({
      color: "#c8f4ff",
      roughness: 0.05,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
  };
  const screenTexture = new THREE.TextureLoader().load(
    `${import.meta.env.BASE_URL}images/tairu-home.webp`,
  );
  screenTexture.colorSpace = THREE.SRGBColorSpace;

  const corner = new THREE.Group();
  const furniture = new THREE.Group();
  const television = createTelevision(materials, screenTexture);
  television.position.set(-0.19 * METRE, STAND.height * METRE, -0.03 * METRE);
  const { unit: wiiu, ready: wiiuReady } = createConsole(environmentMap);
  wiiu.position.set(0.73 * METRE, STAND.height * METRE, 0.02 * METRE);
  wiiu.rotation.y = -0.45;
  furniture.add(
    createStand(materials),
    television,
    wiiu,
    createCables(materials),
  );
  corner.add(createPlatform(7.2, 14.4, 4.6, 0), furniture);
  const models = [
    wiiuReady,
    ...shelfConsoles.map((entry) =>
      loadShelfConsole(entry, furniture, environmentMap),
    ),
  ];
  const backdrop = createBackdrop(
    (STAND.width - 0.07) * METRE,
    (STAND.height - 0.085) * METRE,
  );
  backdrop.mesh.position.set(
    0,
    ((STAND.height + 0.05 - 0.035) / 2 + 0.0075) * METRE,
    (-STAND.depth / 2 + 0.027) * METRE,
  );
  furniture.add(backdrop.mesh);
  return {
    corner,
    furniture,
    models,
    glow: backdrop.glow,
    update: backdrop.update,
    metre: METRE,
  };
}
