import * as THREE from "three";
import { createStratusRenderer } from "../render/stratusRenderer.js";
import { onChange, settings } from "../settings.js";
import { createTitleOverlay } from "./titleOverlay.js";
import { createRhythmGame } from "./rhythmGame.js";

const FPS = 60;
const ANIM_FPS = 30;
const fromHalf = THREE.DataUtils.fromHalfFloat;

function sample(curve, frame) {
  if (curve.kind === "none") return 0;
  if (curve.kind === "static") return curve.value;
  const keys = curve.keys;
  if (frame <= keys[0][0]) return keys[0][1];
  const last = keys[keys.length - 1];
  if (frame >= last[0]) return last[1];
  let low = 0;
  let high = keys.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (keys[mid][0] <= frame) low = mid;
    else high = mid;
  }
  const a = keys[low];
  const b = keys[high];
  const span = b[0] - a[0];
  const t = (frame - a[0]) / span;
  if (curve.kind === "lin") return a[1] + (b[1] - a[1]) * t;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * a[1] +
    (t3 - 2 * t2 + t) * span * a[3] +
    (-2 * t3 + 3 * t2) * b[1] +
    (t3 - t2) * span * b[2]
  );
}

async function fetchBuffer(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.arrayBuffer();
}

async function fetchGunzip(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

function blendOf(flags) {
  const alpha = (flags & 3) !== 0;
  const cutout = (flags & 4) !== 0;
  const dst = (flags >> 9) & 15;
  return {
    alpha,
    cutout,
    additive: alpha && dst === 1,
    doubleSided: (flags & 8) !== 0,
  };
}

export function createPvPlayer({ base, canvas, song }) {
  const url = (path) => `${base}tairu/pv703/${path}`;
  let renderer = null;
  let disposed = false;
  canvas.style.filter = "contrast(1.08) saturate(1.22) brightness(1.04)";
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x3ec8ff);
  scene.fog = new THREE.Fog(0x4ac8ff, 38, 220);
  const camera = new THREE.PerspectiveCamera(
    40,
    canvas.width / canvas.height,
    0.05,
    600,
  );
  const hemi = new THREE.HemisphereLight(0x9eeeff, 0x2488c8, 1.45);
  const sun = new THREE.DirectionalLight(0xeefaff, 1.35);
  sun.position.set(16, 28, 22);
  const fill = new THREE.DirectionalLight(0x38c0ff, 0.75);
  fill.position.set(-18, 8, -16);
  scene.add(hemi, sun, fill);
  const loader = new THREE.TextureLoader();
  const textures = new Map();
  const audio = new Audio(song);
  audio.preload = "auto";
  audio.volume = settings.volume;
  const stopVolume = onChange(() => (audio.volume = settings.volume));

  const texture = (path) => {
    if (!path) return null;
    if (!textures.has(path)) {
      const loaded = loader.load(url(path));
      loaded.flipY = false;
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.wrapS = THREE.RepeatWrapping;
      loaded.wrapT = THREE.RepeatWrapping;
      loaded.anisotropy = 4;
      textures.set(path, loaded);
    }
    return textures.get(path);
  };

  let assets = null;
  let miku = null;
  let titleOverlay = null;
  let rhythmGame = null;
  let running = false;
  let paused = false;
  let frameRequest = 0;
  let finished = () => {};

  function geometryFrom(buffer, entry, withSkin) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(
        new Float32Array(buffer, entry.pos, entry.n * 3),
        3,
      ),
    );
    geometry.setAttribute(
      "normal",
      new THREE.BufferAttribute(
        new Float32Array(buffer, entry.nrm, entry.n * 3),
        3,
      ),
    );
    geometry.setAttribute(
      "uv",
      new THREE.BufferAttribute(
        new Float32Array(buffer, entry.uv, entry.n * 2),
        2,
      ),
    );
    geometry.setIndex(
      new THREE.BufferAttribute(
        new Uint32Array(buffer, entry.idx, entry.nidx),
        1,
      ),
    );
    if (withSkin) {
      const rawWeights = new Uint8Array(buffer, entry.sw, entry.n * 4);
      const weights = new Float32Array(entry.n * 4);
      for (let i = 0; i < weights.length; i += 4) {
        const sum =
          rawWeights[i] +
            rawWeights[i + 1] +
            rawWeights[i + 2] +
            rawWeights[i + 3] || 1;
        weights[i] = rawWeights[i] / sum;
        weights[i + 1] = rawWeights[i + 1] / sum;
        weights[i + 2] = rawWeights[i + 2] / sum;
        weights[i + 3] = rawWeights[i + 3] / sum;
      }
      geometry.setAttribute(
        "skinIndex",
        new THREE.BufferAttribute(
          new Uint8Array(buffer, entry.si, entry.n * 4),
          4,
        ),
      );
      geometry.setAttribute(
        "skinWeight",
        new THREE.BufferAttribute(weights, 4),
      );
    }
    return geometry;
  }

  function rampTexture(path) {
    if (!textures.has(path)) {
      const loaded = loader.load(url(path));
      loaded.colorSpace = THREE.NoColorSpace;
      loaded.wrapS = THREE.ClampToEdgeWrapping;
      loaded.wrapT = THREE.ClampToEdgeWrapping;
      loaded.generateMipmaps = false;
      loaded.minFilter = THREE.LinearFilter;
      loaded.magFilter = THREE.LinearFilter;
      textures.set(path, loaded);
    }
    return textures.get(path);
  }

  function toonRamp(material, ramp, specular = 0.16, rim = 0.24) {
    Object.assign(material.userData, {
      stratus: "pvToon",
      ramp,
      specular,
      rim,
    });
  }

  let stageEffects = [];
  const waterUniforms = [];

  function applyWaterShader(material) {
    const bump = texture("stex/stg_002.webp");
    bump.colorSpace = THREE.NoColorSpace;
    const environment = texture("stex/stg_065.webp");
    const time = { value: 0 };
    waterUniforms.push(time);
    Object.assign(material.userData, {
      stratus: "pvWater",
      bump,
      environment,
      time,
    });
  }

  function stageMeshFrom(buffer, entry) {
    const geometry = geometryFrom(buffer, entry, false);
    if (entry.uv1 !== undefined) {
      geometry.setAttribute(
        "uv1",
        new THREE.BufferAttribute(
          new Float32Array(buffer, entry.uv1, entry.n * 2),
          2,
        ),
      );
    }
    const colors = new Uint16Array(buffer, entry.col, entry.n * 4);
    const color = new Float32Array(entry.n * 4);
    for (let i = 0; i < color.length; i++) color[i] = fromHalf(colors[i]);
    geometry.setAttribute("color", new THREE.BufferAttribute(color, 4));
    const { alpha, cutout, additive, doubleSided } = blendOf(entry.blend);
    const isSky = entry.name.endsWith("/sky");
    const isWater = entry.name.endsWith("/TMZ_mizu");
    const isShadow = entry.name.endsWith("/TMZ_kage2");
    const isGlow =
      isSky ||
      isWater ||
      additive ||
      /EFF_(ARCHCOL|EN|HOSEKI|ITICOL)/.test(entry.name);
    const isFoliage = cutout || /kusa|sigemi/.test(entry.name);
    const isTransparent = (!cutout && alpha) || isShadow || isWater;
    const baseOptions = {
      map: texture(entry.tex && `stex/${entry.tex}`),
      vertexColors: !isWater,
      transparent: isTransparent,
      depthWrite: !isTransparent,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      side:
        doubleSided || cutout || isWater ? THREE.DoubleSide : THREE.FrontSide,
      alphaTest: cutout
        ? 0.5
        : isTransparent && !additive && !isWater
          ? 0.02
          : 0,
      opacity: entry.diffuse ? entry.diffuse[3] : 1,
      fog: !isSky,
    };
    const material = isGlow
      ? new THREE.MeshBasicMaterial({
          ...baseOptions,
          color:
            isSky || isWater ? 0xffffff : new THREE.Color(1.08, 1.08, 1.08),
        })
      : new THREE.MeshPhongMaterial({
          ...baseOptions,
          color: 0xffffff,
          emissive: isFoliage ? 0x062028 : 0x0a2e48,
          specular: isFoliage ? 0x102820 : 0x8ce4ff,
          shininess: isFoliage ? 4 : 52,
        });
    if (isWater) applyWaterShader(material);
    else if (!isGlow)
      Object.assign(material.userData, {
        stratus: "stage",
        lightMap: entry.tex1 ? texture(`stex/${entry.tex1}`) : null,
      });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = isTransparent ? 2 : 0;
    mesh.frustumCulled = false;
    if (isSky) {
      mesh.renderOrder = -1;
      material.depthWrite = false;
    }
    return mesh;
  }

  function buildStage({ meta, buffer }) {
    const group = new THREE.Group();
    for (const entry of meta.meshes) group.add(stageMeshFrom(buffer, entry));
    const propTemplates = new Map();
    for (const [name, entries] of Object.entries(meta.props || {})) {
      propTemplates.set(
        name,
        entries.map((entry) => stageMeshFrom(buffer, entry)),
      );
    }
    stageEffects = [];
    for (const effect of meta.effects || []) {
      const byName = new Map();
      const animated = [];
      for (const node of effect.nodes) {
        const holder = new THREE.Group();
        holder.rotation.order = "ZYX";
        if (node.prop && propTemplates.has(node.prop)) {
          for (const source of propTemplates.get(node.prop)) {
            const clone = new THREE.Mesh(source.geometry, source.material);
            clone.renderOrder = source.renderOrder;
            clone.frustumCulled = false;
            holder.add(clone);
          }
        }
        byName.set(node.name, holder);
        animated.push({ holder, node });
      }
      for (const { holder, node } of animated) {
        (node.parent && byName.get(node.parent)
          ? byName.get(node.parent)
          : group
        ).add(holder);
      }
      stageEffects.push({ size: effect.size, animated });
    }
    return group;
  }

  function poseStage(time) {
    for (const uniform of waterUniforms) uniform.value = time;
    for (const effect of stageEffects) {
      const frame = (time * FPS) % effect.size;
      for (const { holder, node } of effect.animated) {
        holder.position.set(
          sample(node.pos[0], frame),
          sample(node.pos[1], frame),
          sample(node.pos[2], frame),
        );
        holder.rotation.set(
          sample(node.rot[0], frame),
          sample(node.rot[1], frame),
          sample(node.rot[2], frame),
        );
        holder.scale.set(
          node.scale[0].kind === "none" ? 1 : sample(node.scale[0], frame),
          node.scale[1].kind === "none" ? 1 : sample(node.scale[1], frame),
          node.scale[2].kind === "none" ? 1 : sample(node.scale[2], frame),
        );
      }
    }
  }

  function buildMiku({ meta, buffer }) {
    const bones = meta.drivers.map((name) => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.matrixAutoUpdate = false;
      return bone;
    });
    const inverses = meta.ibm.map((row) => new THREE.Matrix4().set(...row));
    const skeleton = new THREE.Skeleton(bones, inverses);
    const group = new THREE.Group();
    for (const entry of meta.meshes) {
      const geometry = geometryFrom(buffer, entry, true);
      const { alpha, doubleSided } = blendOf(entry.blend);
      const material = new THREE.MeshBasicMaterial({
        map: texture(entry.tex && `tex/${entry.tex}`),
        color: 0xffffff,
        transparent: alpha,
        alphaTest: alpha ? 0.3 : 0,
        side:
          doubleSided || entry.shader === "HAIR"
            ? THREE.DoubleSide
            : THREE.FrontSide,
      });
      if (entry.ramp) {
        const glossy =
          entry.shader === "HAIR" || /sleeve|head_set|led/.test(entry.name);
        toonRamp(
          material,
          rampTexture(`tex/${entry.ramp}`),
          glossy ? 0.22 : 0.06,
          entry.name.startsWith("face") ? 0.08 : 0.16,
        );
      }
      const mesh = new THREE.SkinnedMesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.bind(skeleton, new THREE.Matrix4());
      group.add(mesh);
    }
    return { group, bones, skeleton };
  }

  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const next = new THREE.Quaternion();
  const unit = new THREE.Vector3(1, 1, 1);

  function poseMiku(time) {
    const { animation, count } = assets;
    const stride = 7;
    const exact = Math.min(time * ANIM_FPS, count - 1.001);
    const first = Math.floor(exact);
    const mix = exact - first;
    const bones = miku.bones;
    for (let i = 0; i < bones.length; i++) {
      const a = (first * bones.length + i) * stride;
      const b = a + bones.length * stride;
      position.set(
        fromHalf(animation[a]) * (1 - mix) + fromHalf(animation[b]) * mix,
        fromHalf(animation[a + 1]) * (1 - mix) +
          fromHalf(animation[b + 1]) * mix,
        fromHalf(animation[a + 2]) * (1 - mix) +
          fromHalf(animation[b + 2]) * mix,
      );
      rotation
        .set(
          fromHalf(animation[a + 3]),
          fromHalf(animation[a + 4]),
          fromHalf(animation[a + 5]),
          fromHalf(animation[a + 6]),
        )
        .normalize();
      next
        .set(
          fromHalf(animation[b + 3]),
          fromHalf(animation[b + 4]),
          fromHalf(animation[b + 5]),
          fromHalf(animation[b + 6]),
        )
        .normalize();
      rotation.slerp(next, mix);
      bones[i].matrix.compose(position, rotation, unit);
      bones[i].matrixWorld.copy(bones[i].matrix);
    }
  }

  const eye = new THREE.Vector3();
  const target = new THREE.Vector3();

  function poseCamera(time) {
    const { cameraData } = assets;
    const frame = time * FPS;
    eye.set(
      sample(cameraData.eye[0], frame),
      sample(cameraData.eye[1], frame),
      sample(cameraData.eye[2], frame),
    );
    target.set(
      sample(cameraData.target[0], frame),
      sample(cameraData.target[1], frame),
      sample(cameraData.target[2], frame),
    );
    const roll = sample(cameraData.roll, frame);
    const wide = sample(cameraData.fov, frame);
    const aspect = canvas.width / canvas.height;
    const vertical = cameraData.fovHorizontal
      ? 2 * Math.atan(Math.tan(wide / 2) / aspect)
      : wide;
    camera.fov = THREE.MathUtils.radToDeg(vertical);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.position.copy(eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    camera.rotateZ(roll);
  }

  async function load() {
    if (assets) return;
    const created = await createStratusRenderer(canvas);
    if (disposed) return created.dispose();
    renderer = created;
    renderer.setSize(canvas.width, canvas.height);
    const [
      mikuMeta,
      mikuBuffer,
      packed,
      cameraData,
      stageMeta,
      stageBuffer,
      overlay,
      game,
    ] = await Promise.all([
      fetch(url("miku.json")).then((r) => r.json()),
      fetchBuffer(url("miku.bin")),
      fetchGunzip(url("anim.f16.z")),
      fetch(url("camera.json")).then((r) => r.json()),
      fetch(url("stage.json")).then((r) => r.json()),
      fetchBuffer(url("stage.bin")),
      createTitleOverlay({
        base,
        host: canvas.parentElement,
        width: canvas.width,
        height: canvas.height,
      }),
      createRhythmGame({
        base,
        host: canvas.parentElement,
        width: canvas.width,
        height: canvas.height,
      }),
    ]);
    if (disposed) {
      overlay.dispose();
      game.dispose();
      return;
    }
    titleOverlay = overlay;
    rhythmGame = game;
    const animation = new Uint16Array(packed);
    const count = mikuMeta.anim.frames;
    assets = { animation, count, cameraData };
    miku = buildMiku({ meta: mikuMeta, buffer: mikuBuffer });
    scene.add(buildStage({ meta: stageMeta, buffer: stageBuffer }), miku.group);
    poseStage(0);
    poseMiku(0);
    poseCamera(0);
    renderer.render(scene, camera);
    titleOverlay.render(0);
    rhythmGame.render(0);
  }

  let lastWall = 0;
  let smoothTime = 0;

  function clock() {
    const now = performance.now() / 1000;
    const actual = audio.currentTime;
    if (audio.paused) {
      lastWall = now;
      smoothTime = actual;
      return smoothTime;
    }
    const dt = Math.min(Math.max(now - lastWall, 0), 0.1);
    lastWall = now;
    smoothTime += dt;
    const drift = actual - smoothTime;
    if (Math.abs(drift) > 0.12) smoothTime = actual;
    else smoothTime += drift * 0.08;
    return smoothTime;
  }

  function tick() {
    if (!running) return;
    const time = clock();
    if (audio.ended || time * FPS >= assets.cameraData.frames - 1) {
      stop();
      return;
    }
    poseStage(time);
    poseMiku(time);
    poseCamera(time);
    renderer.render(scene, camera);
    titleOverlay?.render(time);
    rhythmGame?.render(time);
    frameRequest = requestAnimationFrame(tick);
  }

  function play() {
    running = true;
    audio.currentTime = 0;
    smoothTime = 0;
    lastWall = performance.now() / 1000;
    rhythmGame?.reset();
    audio.play().catch(() => {});
    frameRequest = requestAnimationFrame(tick);
    return new Promise((resolve) => (finished = resolve));
  }

  function stop() {
    const wasRunning = running;
    running = false;
    paused = false;
    cancelAnimationFrame(frameRequest);
    audio.pause();
    if (wasRunning) finished();
  }

  function dispose() {
    stop();
    scene.traverse((node) => {
      node.geometry?.dispose();
      [node.material].flat().forEach((material) => material?.dispose());
    });
    textures.forEach((map) => map.dispose());
    titleOverlay?.dispose();
    rhythmGame?.dispose();
    disposed = true;
    renderer?.dispose();
    canvas.style.filter = "";
    audio.src = "";
    stopVolume();
  }

  function renderAt(time, view) {
    poseStage(time);
    poseMiku(time);
    poseCamera(time);
    if (view) {
      camera.position.set(...view.eye);
      camera.up.set(0, 1, 0);
      camera.lookAt(...view.target);
      camera.fov = 30;
      camera.updateProjectionMatrix();
    }
    renderer.render(scene, camera);
    titleOverlay?.render(time);
    rhythmGame?.render(time);
  }

  function pause() {
    if (!running || paused) return;
    paused = true;
    cancelAnimationFrame(frameRequest);
    audio.pause();
    rhythmGame?.setPaused(true);
  }

  function resume() {
    if (!running || !paused) return;
    paused = false;
    lastWall = performance.now() / 1000;
    audio.play().catch(() => {});
    rhythmGame?.setPaused(false);
    frameRequest = requestAnimationFrame(tick);
  }

  function setDifficulty(name) {
    rhythmGame?.setDifficulty(name);
  }

  return {
    load,
    play,
    stop,
    pause,
    resume,
    dispose,
    setDifficulty,
    audio,
    renderAt,
  };
}
