import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { createCity, HILLS } from "./city.js";

const HORIZON = new THREE.Color("#d4f3ff");
const SUN_DIR = new THREE.Vector3(-0.45, 0.42, -0.79).normalize();

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
    return v;
  }
`;

const GRASS = [
  ["#3c9a1e", "#c4ee3c"],
  ["#2f8a24", "#a9e23a"],
  ["#3b9440", "#b4e66a"],
];

function createSky(time) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      time,
      zenith: { value: new THREE.Color("#0a52b8") },
      mid: { value: new THREE.Color("#55b4f2") },
      horizon: { value: HORIZON },
      sunDir: { value: SUN_DIR },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform vec3 zenith, mid, horizon, sunDir;
      varying vec3 vDir;
      ${NOISE}
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.1, h));
        col = mix(col, zenith, smoothstep(0.07, 0.34, h));

        vec2 p = d.xz / (d.y + 0.22) * 1.7 + vec2(time * 0.006, 0.0);
        float cloud = smoothstep(0.5, 0.82, fbm(p + fbm(p * 1.9) * 0.6));
        cloud *= smoothstep(0.015, 0.14, d.y);
        col = mix(col, vec3(1.0), cloud * 0.92);

        float bearing = atan(d.x, -d.z);
        float heap = fbm(vec2(bearing * 4.2 + 3.1, 0.7 + time * 0.002));
        float puff = fbm(vec2(bearing * 17.0, d.y * 38.0) + time * 0.004);
        float crest = 0.012 + 0.17 * smoothstep(0.34, 0.74, heap) + (puff - 0.5) * 0.065;
        float bank = (1.0 - smoothstep(crest - 0.012, crest + 0.006, d.y)) * step(-0.02, d.y);
        float shade = fbm(vec2(bearing * 11.0 + 7.0, d.y * 24.0));
        vec3 cumulus = mix(vec3(0.62, 0.8, 0.96), vec3(1.0), clamp(smoothstep(0.34, 0.66, shade) * 0.7 + smoothstep(crest - 0.07, crest, d.y) * 0.65, 0.0, 1.0));
        cumulus = mix(horizon, cumulus, smoothstep(0.0, 0.07, d.y));
        col = mix(col, cumulus, bank);

        vec3 star = normalize(vec3(0.2, 0.142, -0.97));
        vec3 across = normalize(cross(star, vec3(0.0, 1.0, 0.0)));
        vec2 from = vec2(dot(d, across), dot(d, cross(across, star)));
        float near = length(from);
        float turn = atan(from.y, from.x);
        float rays = pow(abs(cos(turn * 3.0)), 40.0) * exp(-near * 55.0);
        float glow = exp(-near * 190.0) * 1.6 + exp(-near * 38.0) * 0.38;
        col += vec3(0.95, 0.98, 1.0) * (rays * 0.95 + glow) * step(0.0, dot(d, star));

        float sun = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.97, 0.86) * (pow(sun, 900.0) * 1.4 + pow(sun, 22.0) * 0.28);

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), material);
}

function createHill(x, z, width, height, depth, base, crest) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      base: { value: new THREE.Color(base) },
      crest: { value: new THREE.Color(crest) },
      haze: { value: HORIZON },
      sunDir: { value: SUN_DIR },
    },
    vertexShader: `
      varying vec3 vNormal2, vLocal, vWorld;
      void main() {
        vLocal = position;
        vNormal2 = normalize(mat3(modelMatrix) * (normal / vec3(dot(modelMatrix[0].xyz, modelMatrix[0].xyz), dot(modelMatrix[1].xyz, modelMatrix[1].xyz), dot(modelMatrix[2].xyz, modelMatrix[2].xyz))));
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: `
      uniform vec3 base, crest, haze, sunDir;
      varying vec3 vNormal2, vLocal, vWorld;
      ${NOISE}
      void main() {
        float light = clamp(dot(normalize(vNormal2), normalize(sunDir + vec3(0.0, 0.5, 0.9))), 0.0, 1.0);
        vec3 col = mix(base, crest, smoothstep(0.1, 1.0, vLocal.y * 0.5 + light * 0.6));
        col *= 0.9 + 0.2 * fbm(vWorld.xz * 0.22);
        col = mix(col, haze, smoothstep(70.0, 260.0, length(vWorld.xz)) * 0.8);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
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
  const shader = {
    uniforms: {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      time: { value: 0 },
      deep: { value: new THREE.Color("#0b86ad") },
      haze: { value: HORIZON },
    },
    vertexShader: `
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = textureMatrix * vec4(position, 1.0);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float time;
      uniform vec3 deep, haze;
      varying vec4 vUv;
      varying vec3 vWorld;
      ${NOISE}
      void main() {
        vec2 p = vWorld.xz;
        vec2 wave = vec2(
          noise(p * 0.75 + vec2(time * 0.35, 0.0)) - 0.5,
          noise(p * 1.1 - vec2(0.0, time * 0.4)) - 0.5);
        float calm = smoothstep(2.0, 14.0, length(p));
        vec4 uv = vUv;
        uv.xy += wave * uv.w * mix(0.004, 0.022, calm);
        vec3 reflection = texture2DProj(tDiffuse, uv).rgb;

        vec3 view = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - max(view.y, 0.0), 3.0);
        vec3 col = mix(deep, reflection, 0.45 + 0.45 * fresnel);

        float glint = smoothstep(0.74, 0.9, noise(p * 2.4 + wave * 3.0 + time * 0.25));
        col += glint * 0.1 * calm;
        col = mix(col, haze, smoothstep(60.0, 300.0, length(p)));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  };
  const water = new Reflector(new THREE.CircleGeometry(390, 64), {
    shader,
    textureWidth: 1024,
    textureHeight: 1024,
    multisample: 4,
  });
  water.rotation.x = -Math.PI / 2;
  water.position.y = -0.35;
  water.material.uniforms.time = time;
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
    transparent: true,
    depthWrite: false,
    uniforms: { sunDir: { value: SUN_DIR } },
    vertexShader: `
      varying vec3 vN, vV;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = cameraPosition - w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: `
      uniform vec3 sunDir;
      varying vec3 vN, vV;
      void main() {
        vec3 n = normalize(vN), v = normalize(vV);
        float edge = pow(1.0 - max(dot(n, v), 0.0), 2.2);
        vec3 film = 0.75 + 0.25 * cos(6.2831 * (edge * 1.3 + vec3(0.0, 0.33, 0.67)));
        float spec = pow(max(dot(reflect(-v, n), normalize(vec3(-0.5, 0.7, 0.5))), 0.0), 60.0);
        gl_FragColor = vec4(mix(film, vec3(1.0), spec), clamp(edge * 0.85 + spec + 0.03, 0.0, 1.0));
        #include <colorspace_fragment>
      }
    `,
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
