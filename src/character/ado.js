import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createPlatform } from "../scene/environment.js";
import { turn, vec } from "./boneMath.js";

const PER_METRE = 11.1 / 1.7157;
const PLUSH = { height: 3.1, x: -4.4, z: 1.5, turn: 0.28 };
const BASE_DROP = 9.9 * 0.0087;
const { degToRad: deg } = THREE.MathUtils;

const vertex = `
  #include <common>
  #include <skinning_pars_vertex>
  varying vec3 vNormalWorld, vView, vColour;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    #ifdef USE_COLOR
      vColour = color.rgb;
    #else
      vColour = vec3(1.0);
    #endif
    #include <beginnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    vec4 world = modelMatrix * vec4(transformed, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * objectNormal);
    vView = cameraPosition - world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragment = `
  uniform sampler2D map;
  uniform float painted, stand;
  varying vec3 vNormalWorld, vView, vColour;
  varying vec2 vUv;
  void main() {
    vec3 base = painted > 0.5 ? texture2D(map, vUv).rgb : vColour;
    base = mix(base, vec3(0.34, 0.56, 0.74), stand);
    vec3 v = normalize(vView);
    vec3 n = normalize(vNormalWorld) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 key = normalize(vec3(-0.42, 0.62, 0.66));
    float soft = clamp(dot(n, key) * 0.55 + 0.45, 0.0, 1.0);
    vec3 sky = mix(vec3(0.5, 0.62, 0.62), vec3(0.72, 0.86, 1.05), n.y * 0.5 + 0.5);
    vec3 col = base * (sky * 0.78 + vec3(0.95, 0.92, 0.86) * soft * soft);
    col += (1.0 - base) * vec3(0.012, 0.024, 0.062);
    col += vec3(0.55, 0.72, 1.0) * pow(max(dot(reflect(-key, n), v), 0.0), 16.0) * 0.22;
    col += vec3(0.45, 0.75, 1.0) * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.4;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const SWAY = [
  ...["L", "C", "R"].flatMap((tag, k) =>
    [0, 1, 2, 3].map((i) => ({
      name: `HairBack${tag}${i}`,
      amount: 0.5 + i * 0.55,
      speed: 1.1,
      phase: k * 1.4 - i * 0.7,
    })),
  ),
  ...["L", "R"].flatMap((tag, k) =>
    [0, 1].map((i) => ({
      name: `HairFront${tag}${i}`,
      amount: 0.5 + i * 0.7,
      speed: 1.35,
      phase: k * 2.1 - i * 0.8,
    })),
  ),
  ...["L", "C", "R"].flatMap((tag, k) =>
    [0, 1, 2, 3].map((i) => ({
      name: `Coat${tag}${i}`,
      amount: 0.3 + i * 0.5,
      speed: 0.9,
      phase: k * 1.8 - i * 0.6,
    })),
  ),
];

function repaint(model) {
  model.traverse((node) => {
    if (!node.isMesh) return;
    const { map } = node.material;
    node.frustumCulled = false;
    node.material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      side: THREE.DoubleSide,
      vertexColors: Boolean(node.geometry.attributes.color),
      uniforms: {
        map: { value: map },
        painted: { value: map ? 1 : 0 },
        stand: { value: node.name.startsWith("Platform") ? 1 : 0 },
      },
    });
  });
}

function createPlush(model) {
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const centre = bounds.getCenter(new THREE.Vector3());
  const scale = PLUSH.height / size.y;
  model.scale.multiplyScalar(scale);
  model.position.set(
    -centre.x * scale,
    -bounds.min.y * scale,
    -centre.z * scale,
  );
  const body = new THREE.Group();
  body.add(model);
  const stand = new THREE.Group();
  stand.position.set(PLUSH.x, 0, PLUSH.z);
  stand.rotation.y = PLUSH.turn;
  stand.add(body);
  const update = (t) => {
    const hop = Math.abs(Math.sin(t * 2.1));
    body.position.y = hop * 0.22;
    body.scale.set(
      1 + (1 - hop) * 0.025,
      1 - (1 - hop) * 0.045,
      1 + (1 - hop) * 0.025,
    );
    body.rotation.z = Math.sin(t * 1.05) * 0.05;
  };
  return { stand, update };
}

export async function loadAdo(base) {
  const loader = new GLTFLoader();
  const [gltf, abo] = await Promise.all([
    loader.loadAsync(`${base}models/ado/ado.glb`),
    loader.loadAsync(`${base}models/ado/abo.glb`),
  ]);
  repaint(gltf.scene);
  repaint(abo.scene);

  const root = new THREE.Group();
  const figure = new THREE.Group();
  gltf.scene.scale.setScalar(PER_METRE);
  gltf.scene.position.y = BASE_DROP * PER_METRE;
  figure.add(gltf.scene);
  const plush = createPlush(abo.scene);
  root.add(createPlatform(13.8, 11, 6.4, 0), figure, plush.stand);

  const bone = (name) => {
    const found = gltf.scene.getObjectByName(name);
    if (!found) throw new Error(`Missing bone: ${name}`);
    return found;
  };
  const moving = SWAY.map((one) => {
    const found = bone(one.name);
    return { bone: found, rest: found.quaternion.clone() };
  });
  const sway = SWAY.map((one) => ({ ...one, bone: bone(one.name) }));

  function update(t, spin) {
    figure.rotation.y = spin;
    plush.update(t);
    for (const one of moving) one.bone.quaternion.copy(one.rest);
    root.updateMatrixWorld(true);
    const facing = figure.getWorldQuaternion(new THREE.Quaternion());
    const side = vec(1, 0, 0).applyQuaternion(facing);
    const front = vec(0, 0, 1).applyQuaternion(facing);
    for (const { bone: strand, amount, speed, phase } of sway) {
      turn(strand, front, deg(amount) * Math.sin(t * speed + phase));
      turn(
        strand,
        side,
        deg(amount * 0.6) * Math.sin(t * speed * 0.7 + phase + 1.3),
      );
    }
  }

  const plushBox = new THREE.Box3(
    new THREE.Vector3(-1.5, 0, -1.2),
    new THREE.Vector3(1.5, PLUSH.height + 0.3, 1.2),
  );

  return { root, update, plush: { object: plush.stand, box: plushBox } };
}
