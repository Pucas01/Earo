import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { worldOf } from "./boneMath.js";

export const HAND_SCALE = 0.84;
const PER_METRE = 11.1 / 1.7157;
const LIGHT = new THREE.Vector3(-0.45, 0.5, 0.75).normalize();

const DISSOLVE = `
  void dissolve(float solid) {
    if (solid < 1.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= solid) discard;
  }
`;

const toonVertex = `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  void main() {
    vUv = uv;
    #include <beginnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>
    vNormalWorld = inverseTransformDirection(transformedNormal, viewMatrix);
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
  }
`;

const toonFragment = `
  uniform sampler2D lit, shaded, shape;
  uniform vec3 light;
  uniform float solid;
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  ${DISSOLVE}
  void main() {
    dissolve(solid);
    vec3 n = normalize(vNormalWorld) * (gl_FrontFacing ? 1.0 : -1.0);
    float edge = 0.04 - (texture2D(shape, vUv).g - 0.5) * 0.25;
    float amount = smoothstep(edge - 0.03, edge + 0.03, dot(n, light));
    gl_FragColor = vec4(mix(texture2D(shaded, vUv).rgb, texture2D(lit, vUv).rgb, amount), 1.0);
    #include <colorspace_fragment>
  }
`;

const outlineVertex = `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>
  attribute vec3 hullNormal;
  attribute float _outline;
  uniform float width;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    #include <begin_vertex>
    #include <morphtarget_vertex>
    transformed += hullNormal * width * _outline;
    #include <skinbase_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
  }
`;

const outlineFragment = `
  uniform sampler2D lit;
  uniform float solid;
  varying vec2 vUv;
  ${DISSOLVE}
  void main() {
    dissolve(solid);
    gl_FragColor = vec4(texture2D(lit, vUv).rgb * 0.22, 1.0);
    #include <colorspace_fragment>
  }
`;

function addHullNormals(geometry) {
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const sums = new Map();
  const keys = [];
  for (let i = 0; i < position.count; i++) {
    const key = `${position.getX(i).toFixed(5)},${position.getY(i).toFixed(5)},${position.getZ(i).toFixed(5)}`;
    keys.push(key);
    if (!sums.has(key)) sums.set(key, new THREE.Vector3());
    sums.get(key).add(new THREE.Vector3().fromBufferAttribute(normal, i));
  }
  const hull = new Float32Array(position.count * 3);
  keys.forEach((key, i) =>
    sums
      .get(key)
      .clone()
      .normalize()
      .toArray(hull, i * 3),
  );
  geometry.setAttribute("hullNormal", new THREE.BufferAttribute(hull, 3));
}

export async function loadToonModel(base, name) {
  const textures = new THREE.TextureLoader();
  const load = async (kind, colorSpace) => {
    const texture = await textures.loadAsync(
      `${base}${name}/${name}_${kind}.webp`,
    );
    texture.flipY = false;
    texture.colorSpace = colorSpace;
    texture.anisotropy = 4;
    return texture;
  };
  const [gltf, lit, shaded, shape] = await Promise.all([
    new GLTFLoader().loadAsync(`${base}${name}/${name}.glb`),
    load("lit", THREE.SRGBColorSpace),
    load("shaded", THREE.SRGBColorSpace),
    load("shape", THREE.NoColorSpace),
  ]);

  const solid = { value: 1 };
  const toon = new THREE.ShaderMaterial({
    vertexShader: toonVertex,
    fragmentShader: toonFragment,
    side: THREE.DoubleSide,
    uniforms: {
      lit: { value: lit },
      shaded: { value: shaded },
      shape: { value: shape },
      light: { value: LIGHT },
      solid,
    },
  });
  const outline = new THREE.ShaderMaterial({
    vertexShader: outlineVertex,
    fragmentShader: outlineFragment,
    side: THREE.BackSide,
    uniforms: { lit: { value: lit }, width: { value: 0.0022 }, solid },
  });

  const meshes = [];
  gltf.scene.traverse((node) => node.isSkinnedMesh && meshes.push(node));
  const faces = [];
  const bounds = new THREE.Box3();
  for (const mesh of meshes) {
    mesh.material = toon;
    mesh.frustumCulled = false;
    addHullNormals(mesh.geometry);
    const hull = new THREE.SkinnedMesh(mesh.geometry, outline);
    hull.bind(mesh.skeleton, mesh.bindMatrix);
    hull.frustumCulled = false;
    hull.position.copy(mesh.position);
    hull.quaternion.copy(mesh.quaternion);
    hull.scale.copy(mesh.scale);
    if (mesh.morphTargetInfluences) {
      hull.morphTargetInfluences = mesh.morphTargetInfluences;
      faces.push(mesh);
    }
    mesh.parent.add(hull);
    mesh.geometry.computeBoundingBox();
    bounds.union(mesh.geometry.boundingBox);
  }

  const root = new THREE.Group();
  const body = new THREE.Group();
  body.add(gltf.scene);
  const scale = PER_METRE;
  body.scale.setScalar(scale);
  body.position.y = -bounds.min.y * scale;
  root.add(body);
  root.updateMatrixWorld(true);

  const bone = (wanted) => {
    const found = gltf.scene.getObjectByName(wanted);
    if (!found) throw new Error(`Missing bone: ${wanted}`);
    return found;
  };

  for (const side of ["Left", "Right"]) {
    for (const finger of ["Thumb", "Index", "Middle", "Ring", "Pinky"]) {
      const end = bone(`${side}Hand${finger}3`);
      const tip = new THREE.Object3D();
      tip.name = `${side}${finger}Tip`;
      tip.position.copy(
        end.worldToLocal(
          worldOf(end)
            .multiplyScalar(2)
            .sub(worldOf(bone(`${side}Hand${finger}2`))),
        ),
      );
      end.add(tip);
      end.updateWorldMatrix(false, true);
    }
  }

  return { root, body, scene: gltf.scene, scale, faces, bone, solid };
}
