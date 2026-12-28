import * as THREE from "three";
import createEngine from "./engine/engine.js";
import { change, settings } from "../settings.js";

const PROGRAM = {
  basic: 0,
  window: 0,
  standard: 1,
  toon: 2,
  outline: 3,
  sky: 4,
  hill: 5,
  city: 6,
  seat: 7,
  bubble: 8,
  water: 9,
  catcher: 10,
  backdrop: 11,
  painted: 12,
  depth: 13,
  stage: 14,
  pvToon: 15,
  pvWater: 16,
};
const CULL = { none: 0, front: 1, back: 2 };
const USAGE = { storage: 0, vertex: 1, index: 2 };
const SAMPLER = {
  [THREE.ClampToEdgeWrapping]: 0,
  [THREE.RepeatWrapping]: 1,
  [THREE.MirroredRepeatWrapping]: 2,
};
const STRIDE = [3, 3, 2, 4, 4, 4, 2];
const COLOR_SLOT = 5;
const DRAW_WORDS = 17;
const MAX_DRAWS = 4096;
const MAX_SKINNED_BONES = 8192;
const FRAME_FLOATS = 92;
const OBJECT_FLOATS = 56;
const MAX_BONES = 512;
const SHADOW_SIZE = 2048;
const PASS = { shadow: 0, reflection: 1, main: 2 };
const REFLECTION_MAP = 0xffffffff;
const CLEAR = [0xd4 / 255, 0xf3 / 255, 0xff / 255];

const ENVIRONMENT = { url: "data/room.f16.z", size: 256, levels: 6 };

const BACKEND_NAMES = { webgpu: "WebGPU", webgl: "WebGL 2" };
const WEBGPU_FAILED = "earo-webgpu-failed";

let canvases = 0;
let webGpu;

async function probeWebGpu() {
  try {
    if (sessionStorage.getItem(WEBGPU_FAILED)) return false;
    const adapter = await navigator.gpu?.requestAdapter();
    const device = await adapter?.requestDevice();
    device?.destroy();
    return Boolean(device);
  } catch {
    return false;
  }
}

export function webGpuAvailable() {
  return (webGpu ??= probeWebGpu());
}

export function chooseBackend(backend) {
  if (backend === "webgpu") sessionStorage.removeItem(WEBGPU_FAILED);
  change({ renderer: backend });
  location.reload();
}

async function startEngine(canvas, backend) {
  try {
    const engine = await createEngine();
    const ready = await engine.ccall(
      "sr_init",
      "number",
      ["string", "number", "number", "number"],
      [
        `#${canvas.id}`,
        canvas.clientWidth || 1,
        canvas.clientHeight || 1,
        +(backend === "webgl"),
      ],
      { async: true },
    );
    return ready ? engine : null;
  } catch (error) {
    console.warn(`${BACKEND_NAMES[backend]} failed to start`, error);
    return null;
  }
}

export async function createStratusRenderer(canvas) {
  canvas.id ||= `stratus-${canvases++}`;
  const order =
    settings.renderer === "webgl" ? ["webgl", "webgpu"] : ["webgpu", "webgl"];
  for (const backend of order) {
    if (backend === "webgpu" && !(await webGpuAvailable())) continue;
    const engine = await startEngine(canvas, backend);
    if (engine) {
      const renderer = new StratusRenderer(engine, canvas);
      renderer.backend = backend;
      await renderer.loadEnvironment();
      return renderer;
    }
    if (backend === "webgpu") {
      sessionStorage.setItem(WEBGPU_FAILED, "1");
      location.reload();
      return new Promise(() => {});
    }
  }
  throw new Error("Stratus could not start WebGPU or WebGL 2");
}

class StratusRenderer {
  constructor(engine, canvas) {
    this.engine = engine;
    this.canvas = canvas;
    this.shadowMap = {};
    this.ratio = 1;
    this.width = 1;
    this.height = 1;
    this.frameAt = engine._malloc(FRAME_FLOATS * 4);
    this.objectsAt = engine._malloc(MAX_DRAWS * OBJECT_FLOATS * 4);
    this.drawsAt = engine._malloc(MAX_DRAWS * DRAW_WORDS * 4);
    this.bonesAt = engine._malloc(MAX_SKINNED_BONES * 64);
    this.drawWords = new Uint32Array(DRAW_WORDS);
    this.frame = new Float32Array(FRAME_FLOATS);
    this.object = new Float32Array(OBJECT_FLOATS);
    this.reflections = new THREE.Texture();
    this.attributes = new WeakMap();
    this.textures = new WeakMap();
    this.morphs = new WeakMap();
    this.skins = new Map();
    this.records = new WeakMap();
    this.reflected = { id: REFLECTION_MAP, sampler: 0 };
    this.totals = { draws: 0, objects: 0, triangles: 0, passes: 0 };
    this.boneCount = 1;
    this.skipped = new Set();
    this.zero = { id: 0, count: 0 };
    this.white = this.createTexture(
      new Uint8Array([255, 255, 255, 255]),
      1,
      1,
      false,
      false,
    );
    this.matrix = new THREE.Matrix4();
    this.bone = new THREE.Matrix4();
    this.normalMatrix = new THREE.Matrix3();
    this.viewProjection = new THREE.Matrix4();
    this.position = new THREE.Vector3();
    this.frustum = new THREE.Frustum();
    this.mirror = new THREE.PerspectiveCamera();
  }

  setPixelRatio(ratio) {
    this.ratio = ratio;
  }

  setSize(width, height) {
    this.width = width;
    this.height = height;
  }

  setAnimationLoop(callback) {
    const step = (now) => {
      if (this.stopped) return;
      requestAnimationFrame(step);
      callback(now);
    };
    requestAnimationFrame(step);
  }

  dispose() {
    this.stopped = true;
    this.engine._sr_destroy();
  }

  compileAsync() {
    return Promise.resolve();
  }

  initTexture() {}

  async loadEnvironment() {
    const { url, size, levels } = ENVIRONMENT;
    const response = await fetch(import.meta.env.BASE_URL + url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    const data = new Uint16Array(await new Response(stream).arrayBuffer());
    this.withBytes(data, (at, bytes) =>
      this.engine._sr_environment(at, bytes, size, levels),
    );
  }

  withBytes(array, call) {
    const bytes = new Uint8Array(
      array.buffer,
      array.byteOffset,
      array.byteLength,
    );
    const at = this.engine._malloc(bytes.length);
    this.engine.HEAPU8.set(bytes, at);
    const result = call(at, bytes.length);
    this.engine._free(at);
    return result;
  }

  createBuffer(array, usage) {
    return this.withBytes(array, (at, bytes) =>
      this.engine._sr_buffer(at, bytes, usage),
    );
  }

  createTexture(pixels, width, height, srgb, mipmaps) {
    return this.withBytes(pixels, (at) =>
      this.engine._sr_texture(at, width, height, srgb ? 1 : 0, mipmaps ? 1 : 0),
    );
  }

  zeros(count) {
    if (count > this.zero.count) {
      const size = 2 ** Math.ceil(Math.log2(count));
      this.zero = {
        id: this.createBuffer(new Float32Array(size * 4), USAGE.vertex),
        count: size,
      };
    }
    return this.zero.id;
  }

  vertices(geometry, attribute, size, fill = 0) {
    let entry = this.attributes.get(attribute);
    const version = attribute.data?.version ?? attribute.version;
    if (entry && entry.version === version) return entry.id;
    const data = new Float32Array(attribute.count * size).fill(fill);
    const read = ["getX", "getY", "getZ", "getW"];
    for (let i = 0; i < attribute.count; i++)
      for (let c = 0; c < Math.min(size, attribute.itemSize); c++)
        data[i * size + c] = attribute[read[c]](i);
    if (entry) {
      this.withBytes(data, (at, bytes) =>
        this.engine._sr_update_buffer(entry.id, at, bytes),
      );
      entry.version = version;
    } else {
      entry = { id: this.createBuffer(data, USAGE.vertex), version };
      this.attributes.set(attribute, entry);
      this.freeWith(geometry, attribute, entry);
    }
    return entry.id;
  }

  indices(geometry) {
    const attribute = geometry.index;
    let entry = this.attributes.get(attribute);
    if (!entry) {
      entry = {
        id: this.createBuffer(Uint32Array.from(attribute.array), USAGE.index),
      };
      this.attributes.set(attribute, entry);
      this.freeWith(geometry, attribute, entry);
    }
    return entry.id;
  }

  freeWith(geometry, key, entry) {
    const free = () => {
      geometry.removeEventListener("dispose", free);
      this.engine._sr_destroy_buffer(entry.id);
      this.attributes.delete(key);
    };
    geometry.addEventListener("dispose", free);
  }

  morphed(mesh) {
    const geometry = mesh.geometry;
    const influences = mesh.morphTargetInfluences;
    const targets = geometry.morphAttributes.position;
    let entry = this.morphs.get(influences);
    if (!entry) this.morphs.set(influences, (entry = new Map()));
    let found = entry.get(geometry);
    const key = influences.join();
    if (found?.key === key) return found.id;
    const base = geometry.attributes.position;
    const data = new Float32Array(base.count * 3);
    for (let i = 0; i < base.count; i++)
      data.set([base.getX(i), base.getY(i), base.getZ(i)], i * 3);
    targets.forEach((target, t) => {
      const weight = influences[t];
      if (!weight) return;
      const relative = geometry.morphTargetsRelative;
      for (let i = 0; i < base.count; i++) {
        data[i * 3] +=
          weight * (target.getX(i) - (relative ? 0 : base.getX(i)));
        data[i * 3 + 1] +=
          weight * (target.getY(i) - (relative ? 0 : base.getY(i)));
        data[i * 3 + 2] +=
          weight * (target.getZ(i) - (relative ? 0 : base.getZ(i)));
      }
    });
    if (found) {
      this.withBytes(data, (at, bytes) =>
        this.engine._sr_update_buffer(found.id, at, bytes),
      );
      found.key = key;
    } else {
      found = { id: this.createBuffer(data, USAGE.vertex), key };
      entry.set(geometry, found);
    }
    return found.id;
  }

  texture(map) {
    const fallback = { id: this.white, sampler: 0 };
    const image = map?.image;
    if (!image) return fallback;
    const width = image.videoWidth ?? image.width;
    const height = image.videoHeight ?? image.height;
    if (!width || !height || image.complete === false) return fallback;
    let entry = this.textures.get(map);
    if (entry && entry.version === map.version) return entry;
    let pixels = image.data;
    if (!pixels) {
      const surface = new OffscreenCanvas(width, height);
      const context = surface.getContext("2d", { willReadFrequently: true });
      if (map.flipY) {
        context.translate(0, height);
        context.scale(1, -1);
      }
      context.drawImage(image, 0, 0, width, height);
      pixels = context.getImageData(0, 0, width, height).data;
    }
    if (entry) this.engine._sr_destroy_texture(entry.id);
    else this.freeTexture(map);
    entry = {
      id: this.createTexture(
        pixels,
        width,
        height,
        map.colorSpace === THREE.SRGBColorSpace,
        true,
      ),
      sampler: SAMPLER[map.wrapS] ?? 0,
      version: map.version,
    };
    this.textures.set(map, entry);
    return entry;
  }

  freeTexture(map) {
    const free = () => {
      map.removeEventListener("dispose", free);
      this.engine._sr_destroy_texture(this.textures.get(map).id);
      this.textures.delete(map);
    };
    map.addEventListener("dispose", free);
  }

  programOf(material) {
    const tagged = material.userData.stratus;
    if (tagged) return PROGRAM[tagged];
    if (material.isShadowMaterial) return PROGRAM.catcher;
    if (material.isMeshBasicMaterial) return PROGRAM.basic;
    if (
      material.isMeshStandardMaterial ||
      material.isMeshPhongMaterial ||
      material.isMeshLambertMaterial
    )
      return PROGRAM.standard;
    if (!this.skipped.has(material.type)) {
      this.skipped.add(material.type);
      console.warn(`Stratus renderer does not draw ${material.type} yet`);
    }
    return undefined;
  }

  lights(scene) {
    const ambient = new THREE.Color(0, 0, 0);
    const ground = new THREE.Color(0, 0, 0);
    const directions = [];
    const scratch = new THREE.Color();
    let sun;
    scene.traverseVisible((light) => {
      if (!light.isLight) return;
      const strength = light.intensity / Math.PI;
      scratch.copy(light.color).multiplyScalar(strength);
      if (light.isHemisphereLight) {
        ambient.add(scratch);
        ground.add(scratch.copy(light.groundColor).multiplyScalar(strength));
      } else if (light.isAmbientLight) {
        ambient.add(scratch);
        ground.add(scratch);
      } else if (light.isDirectionalLight) {
        if (light.castShadow) sun = light;
        if (strength <= 0 || directions.length === 2) return;
        const toward = new THREE.Vector3()
          .setFromMatrixPosition(light.matrixWorld)
          .sub(this.position.setFromMatrixPosition(light.target.matrixWorld))
          .normalize();
        directions.push({ toward, color: scratch.clone() });
      }
    });
    this.frame.set([ambient.r, ambient.g, ambient.b, 0], 20);
    this.frame.set([ground.r, ground.g, ground.b, 0], 24);
    directions.forEach(({ toward, color }, i) => {
      const [direction, shade] = i ? [76, 80] : [28, 32];
      this.frame.set([toward.x, toward.y, toward.z, 0], direction);
      this.frame.set([color.r, color.g, color.b, 0], shade);
    });
    const fog = scene.fog;
    if (fog) {
      const color = fog.color.getRGB({}, THREE.SRGBColorSpace);
      this.frame.set([color.r, color.g, color.b, 0], 84);
      this.frame.set([fog.near, fog.far, 1, 0], 88);
    }
    return sun;
  }

  collect(scene, camera) {
    const opaque = [];
    const transparent = [];
    scene.traverseVisible((mesh) => {
      if (!mesh.isMesh || !mesh.geometry.attributes.position) return;
      const list = [mesh.material].flat();
      const depth = this.position
        .setFromMatrixPosition(mesh.matrixWorld)
        .distanceToSquared(camera.position);
      list.forEach((material, index) => {
        if (!material.visible || material.colorWrite === false) return;
        const program = this.programOf(material);
        if (program === undefined) return;
        const group = Array.isArray(mesh.material)
          ? mesh.geometry.groups.filter((g) => g.materialIndex === index)
          : [null];
        for (const part of group) {
          const draw = this.prepare(
            mesh,
            material,
            index,
            program,
            part,
            depth,
          );
          if (draw.count)
            (material.transparent ? transparent : opaque).push(draw);
        }
      });
    });
    opaque.sort(
      (a, b) => a.order - b.order || a.last - b.last || a.key - b.key,
    );
    transparent.sort((a, b) => a.order - b.order || b.depth - a.depth);
    return opaque.concat(transparent);
  }

  record(mesh, slot) {
    let slots = this.records.get(mesh);
    if (!slots) this.records.set(mesh, (slots = new Map()));
    let draw = slots.get(slot);
    if (!draw) {
      draw = {
        mesh,
        buffers: new Array(STRIDE.length),
        textures: new Array(3),
        world: new Float64Array(16),
        matrices: new Float32Array(32),
        mirrored: false,
        fresh: true,
      };
      slots.set(slot, draw);
    }
    return draw;
  }

  place(draw) {
    const matrix = draw.mesh.matrixWorld;
    const next = matrix.elements;
    let same = !draw.fresh;
    for (let i = 0; same && i < 16; i++) same = draw.world[i] === next[i];
    if (same) return;
    draw.fresh = false;
    draw.world.set(next);
    draw.mirrored = matrix.determinant() < 0;
    const n = this.normalMatrix.getNormalMatrix(matrix).elements;
    draw.matrices.set(next, 0);
    draw.matrices.set(
      [n[0], n[1], n[2], 0, n[3], n[4], n[5], 0, n[6], n[7], n[8], 0],
      16,
    );
  }

  prepare(mesh, material, slot, program, part, depth) {
    const geometry = mesh.geometry;
    const data = geometry.attributes;
    const count = data.position.count;
    const draw = this.record(mesh, part ? `${slot}:${part.start}` : slot);
    const { buffers, textures } = draw;
    const color = program === PROGRAM.outline ? data.hullNormal : data.color;
    buffers[0] = this.attribute(geometry, data.position, 0, count);
    buffers[1] = this.attribute(geometry, data.normal, 1, count);
    buffers[2] = this.attribute(geometry, data.uv, 2, count);
    buffers[3] = this.attribute(geometry, data.skinIndex, 3, count);
    buffers[4] = this.attribute(geometry, data.skinWeight, 4, count);
    buffers[5] = this.attribute(geometry, color, 5, count);
    buffers[6] = this.attribute(geometry, data._outline ?? data.uv1, 6, count);
    if (geometry.morphAttributes.position && mesh.morphTargetInfluences)
      buffers[0] = this.morphed(mesh);

    const uniforms = material.uniforms;
    let first = material.map;
    let second = null;
    let third = null;
    if (program === PROGRAM.standard) {
      second = material.emissiveMap;
      third = material.roughnessMap ?? material.metalnessMap;
    } else if (program === PROGRAM.toon) {
      first = uniforms.lit.value;
      second = uniforms.shaded.value;
      third = uniforms.shape.value;
    } else if (program === PROGRAM.outline) {
      first = uniforms.lit.value;
    } else if (program === PROGRAM.stage) {
      second = material.userData.lightMap;
    } else if (program === PROGRAM.pvToon) {
      second = material.userData.ramp;
    } else if (program === PROGRAM.pvWater) {
      first = material.userData.bump;
      second = material.userData.environment;
    } else if (uniforms) {
      first = uniforms.map?.value;
    }
    textures[0] =
      program === PROGRAM.water ? this.reflected : this.texture(first);
    textures[1] = this.texture(second);
    textures[2] = this.texture(third);

    const total = geometry.index ? geometry.index.count : count;
    const start = part ? part.start : geometry.drawRange.start;
    const wanted = part ? part.count : geometry.drawRange.count;
    this.place(draw);
    draw.material = material;
    draw.program = program;
    draw.depth = depth;
    draw.order = mesh.renderOrder;
    draw.last = program === PROGRAM.sky ? 1 : 0;
    draw.boneBase = mesh.isSkinnedMesh ? this.skin(mesh) + 1 : 0;
    draw.key = program * 1e9 + buffers[0] * 1e4 + textures[0].id;
    draw.index = geometry.index ? this.indices(geometry) : 0;
    draw.first = start;
    draw.count = Math.max(0, Math.min(wanted, total - start));
    return draw;
  }

  attribute(geometry, source, slot, count) {
    return source
      ? this.vertices(
          geometry,
          source,
          STRIDE[slot],
          slot === COLOR_SLOT ? 1 : 0,
        )
      : this.zeros(count);
  }

  skin(mesh) {
    let base = this.skins.get(mesh.skeleton)?.get(mesh.bindMatrix);
    if (base !== undefined) return base;
    const skeleton = mesh.skeleton;
    skeleton.update();
    const count = Math.min(
      skeleton.bones.length,
      MAX_SKINNED_BONES - this.boneCount,
    );
    base = this.boneCount;
    this.boneCount += count;
    const heap = this.engine.HEAPF32;
    const at = this.bonesAt / 4 + base * 16;
    for (let i = 0; i < count; i++) {
      this.bone.fromArray(skeleton.boneMatrices, i * 16);
      this.matrix
        .multiplyMatrices(mesh.bindMatrixInverse, this.bone)
        .multiply(mesh.bindMatrix);
      heap.set(this.matrix.elements, at + i * 16);
    }
    if (!this.skins.has(skeleton)) this.skins.set(skeleton, new Map());
    this.skins.get(skeleton).set(mesh.bindMatrix, base);
    return base;
  }

  uniforms(draw) {
    const { mesh, material, program } = draw;
    const object = this.object;
    const uniforms = material.uniforms;
    const rgb = (color, at, w = 0) =>
      object.set([color.r, color.g, color.b, w], at);
    const value = (name) => uniforms[name].value;
    object.fill(0, 32);
    object.set(draw.matrices, 0);
    object.set([1, 1, 1, 1], 32);
    if (material.color) rgb(material.color, 32, 1);
    const repeat = material.map?.repeat;
    object.set(
      [material.opacity, material.alphaTest, repeat?.x ?? 1, repeat?.y ?? 1],
      36,
    );
    object[48] = draw.boneBase;
    object[49] = material.vertexColors ? 1 : 0;
    object[55] = material.transparent ? 0 : 1;
    object[50] = material.fog ? 1 : 0;

    switch (material.userData.stratus ?? program) {
      case "window":
        if (value("through") > 0.5) {
          object.set([0, 0, 0, 1], 32);
          object[36] = 0;
          object[55] = 0;
        }
        break;
      case PROGRAM.standard: {
        const glow = material.emissive;
        const strength = material.emissiveIntensity ?? 1;
        if (glow)
          object.set(
            [glow.r * strength, glow.g * strength, glow.b * strength],
            44,
          );
        object[52] = material.roughness ?? 1;
        object[53] = material.metalness ?? 0;
        object[54] = material.envMap ? (material.envMapIntensity ?? 1) : 0;
        break;
      }
      case PROGRAM.stage:
      case "stage": {
        const { specular, emissive, shininess, userData } = material;
        rgb(emissive, 44);
        object.set([specular.r, specular.g, specular.b], 52);
        object[41] = shininess;
        object[42] = userData.lightMap ? 1 : 0;
        break;
      }
      case "pvToon":
        object[40] = material.userData.specular;
        object[41] = material.userData.rim;
        break;
      case "pvWater":
        object[40] = material.userData.time.value;
        break;
      case "toon":
      case "outline": {
        object[40] = uniforms.width?.value ?? 0;
        object[41] = value("solid");
        const light = uniforms.light?.value;
        if (light) object.set([light.x, light.y, light.z], 44);
        break;
      }
      case "sky":
      case "hill": {
        const sky = material.userData.stratus === "sky";
        rgb(value(sky ? "zenith" : "base"), 32, 1);
        rgb(value(sky ? "mid" : "crest"), 40);
        rgb(value(sky ? "horizon" : "haze"), 44);
        const sun = value("sunDir");
        object.set([sun.x, sun.y, sun.z], 52);
        if (sky) object[50] = value("time");
        break;
      }
      case "city":
        rgb(value("tint"), 32, 1);
        rgb(value("haze"), 44);
        break;
      case "seat":
        rgb(value("deep"), 32, 1);
        rgb(value("bright"), 40);
        object[44] = value("height");
        break;
      case "water":
        rgb(value("deep"), 32, 1);
        rgb(value("haze"), 44);
        object[50] = value("time");
        break;
      case "backdrop":
        rgb(value("deep"), 32, 1);
        rgb(value("mid"), 40);
        rgb(value("light"), 44);
        rgb(value("leaf"), 52);
        object[37] = value("glow");
        object[50] = value("time");
        object[51] = value("aspect");
        break;
      case "painted":
        object[40] = value("painted");
        object[41] = value("stand");
        break;
    }
  }

  submit(draw, pass) {
    const { material, textures, mesh } = draw;
    const shadow = pass === PASS.shadow;
    const program = shadow ? PROGRAM.depth : draw.program;
    let cull =
      material.side === THREE.DoubleSide
        ? CULL.none
        : (material.side === THREE.BackSide) !== shadow
          ? CULL.front
          : CULL.back;
    if (cull && draw.mirrored)
      cull = cull === CULL.front ? CULL.back : CULL.front;
    let blend = 0;
    if (!shadow && material.transparent)
      blend = material.blending === THREE.AdditiveBlending ? 2 : 1;
    if (program === PROGRAM.bubble || program === PROGRAM.catcher) blend = 1;
    else if (program > PROGRAM.standard && program < PROGRAM.stage) blend = 0;
    const depth = shadow
      ? 3
      : (material.depthTest ? 1 : 0) | (material.depthWrite ? 2 : 0);

    const words = this.drawWords;
    words[0] = ((program * 3 + cull) * 3 + blend) * 4 + depth;
    words.set(draw.buffers, 1);
    for (let i = 0; i < 3; i++)
      words[8 + i] = shadow ? this.white : textures[i].id;
    words[11] = shadow
      ? 0
      : textures[0].sampler |
        (textures[1].sampler << 4) |
        (textures[2].sampler << 8);
    words[12] = draw.index;
    words[13] = draw.first;
    words[14] = draw.count;

    const heap = this.engine.HEAPU32;
    this.engine.HEAPF32.set(
      this.object,
      this.objectsAt / 4 + this.objectCount * OBJECT_FLOATS,
    );
    const last = this.drawsAt / 4 + (this.drawCount - 1) * DRAW_WORDS;
    let same = this.drawCount > 0;
    for (let i = 0; same && i < 15; i++) same = heap[last + i] === words[i];
    if (same) {
      heap[last + 16]++;
    } else {
      words[15] = this.objectCount;
      words[16] = 1;
      heap.set(words, this.drawsAt / 4 + this.drawCount * DRAW_WORDS);
      this.drawCount++;
    }
    this.objectCount++;
  }

  pass(kind, scene, camera, draws, clear) {
    this.viewProjection
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .toArray(this.frame, 0);
    camera.position.toArray(this.frame, 16);
    this.frustum.setFromProjectionMatrix(
      this.viewProjection,
      THREE.WebGPUCoordinateSystem,
    );
    this.drawCount = 0;
    this.objectCount = 0;
    for (const draw of draws) {
      const { mesh, material, program } = draw;
      if (kind === PASS.shadow) {
        if (!mesh.castShadow || material.transparent) continue;
      } else if (kind === PASS.reflection && program === PROGRAM.water) {
        continue;
      }
      if (mesh.frustumCulled && !this.frustum.intersectsObject(mesh)) continue;
      if (this.objectCount === MAX_DRAWS) break;
      if (material.userData.stratus === "window")
        mesh.onBeforeRender(this, scene, camera);
      this.uniforms(draw);
      this.submit(draw, kind);
    }
    this.totals.passes++;
    this.totals.draws += this.drawCount;
    this.totals.objects += this.objectCount;
    const words = this.engine.HEAPU32;
    for (let i = 0; i < this.drawCount; i++) {
      const at = this.drawsAt / 4 + i * DRAW_WORDS;
      this.totals.triangles += (words[at + 14] / 3) * words[at + 16];
    }
    this.engine.HEAPF32.set(this.frame, this.frameAt / 4);
    this.engine._sr_pass(
      kind,
      this.frameAt,
      this.objectsAt,
      this.drawsAt,
      this.objectCount,
      this.drawCount,
      ...clear,
    );
  }

  shadowCamera(light) {
    const camera = light.shadow.camera;
    if (camera.coordinateSystem !== THREE.WebGPUCoordinateSystem) {
      camera.coordinateSystem = THREE.WebGPUCoordinateSystem;
      camera.updateProjectionMatrix();
    }
    camera.position.setFromMatrixPosition(light.matrixWorld);
    camera.lookAt(
      this.position.setFromMatrixPosition(light.target.matrixWorld),
    );
    camera.updateMatrixWorld();
    this.viewProjection
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .toArray(this.frame, 36);
    this.frame.set(
      [1, light.shadow.bias, light.shadow.normalBias, 1 / SHADOW_SIZE],
      68,
    );
    return camera;
  }

  reflectionCamera(camera, water) {
    const mirror = this.mirror;
    const height = water.matrixWorld.elements[13];
    const flip = (v) => v.setY(2 * height - v.y);
    const rotation = new THREE.Matrix4().extractRotation(camera.matrixWorld);
    const look = new THREE.Vector3(0, 0, -1)
      .applyMatrix4(rotation)
      .add(camera.position);
    mirror.coordinateSystem = camera.coordinateSystem;
    flip(mirror.position.copy(camera.position));
    mirror.up
      .set(0, 1, 0)
      .applyMatrix4(rotation)
      .reflect(new THREE.Vector3(0, 1, 0));
    mirror.lookAt(flip(look));
    mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.projectionMatrix.elements[8] *= -1;
    mirror.projectionMatrix.elements[12] *= -1;
    this.viewProjection
      .multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
      .toArray(this.frame, 52);
    this.frame.set([1, height, 0, 0], 72);
    return mirror;
  }

  statistics() {
    const memory = this.engine._sr_memory;
    return {
      ...this.totals,
      backend: BACKEND_NAMES[this.backend],
      adapter: this.engine.ccall("sr_adapter", "string"),
      buffers: memory(0),
      textures: memory(1),
    };
  }

  render(scene, camera) {
    if (this.stopped) return;
    const clear = scene.background?.isColor
      ? Object.values(scene.background.getRGB({}, THREE.SRGBColorSpace))
      : CLEAR;
    this.totals = { draws: 0, objects: 0, triangles: 0, passes: 0 };
    if (camera.coordinateSystem !== THREE.WebGPUCoordinateSystem) {
      camera.coordinateSystem = THREE.WebGPUCoordinateSystem;
      camera.updateProjectionMatrix();
    }
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    this.skins.clear();
    this.boneCount = 1;
    this.frame.fill(0);
    const sun = this.lights(scene);
    const draws = this.collect(scene, camera);
    const ratio = Math.min(
      this.ratio,
      this.engine._sr_max_size() / Math.max(this.width, this.height),
    );
    const width = Math.max(1, Math.floor(this.width * ratio));
    const height = Math.max(1, Math.floor(this.height * ratio));
    const bones = this.bonesAt / 4;
    this.engine.HEAPF32.fill(0, bones, bones + 16);
    if (!this.engine._sr_begin(width, height, this.bonesAt, this.boneCount))
      return;
    const shadows = sun && this.shadowCamera(sun);
    if (shadows) this.pass(PASS.shadow, scene, shadows, draws, [1, 1, 1]);
    const water = draws.find((draw) => draw.program === PROGRAM.water)?.mesh;
    if (water && camera.position.y > water.matrixWorld.elements[13]) {
      const mirror = this.reflectionCamera(camera, water);
      this.pass(PASS.reflection, scene, mirror, draws, CLEAR);
      this.frame[72] = 0;
    }
    this.pass(PASS.main, scene, camera, draws, clear);
    this.engine._sr_end();
  }
}
