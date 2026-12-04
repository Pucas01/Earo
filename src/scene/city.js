import * as THREE from "three";

const BLOCKS = [
  [34, -226, "block", 17, 7],
  [43, -232, "round", 25, 6.4],
  [50, -222, "block", 21, 7.6],
  [58, -238, "needle", 44, 6],
  [66, -224, "block", 15, 9],
  [73, -236, "sail", 31, 7],
  [83, -230, "twin", 47, 7.4],
  [95, -232, "twin", 41, 6.6],
  [104, -222, "block", 24, 6],
  [112, -236, "round", 35, 7.2],
  [121, -226, "block", 29, 6.4],
  [130, -240, "block", 19, 9],
  [26, -240, "needle", 27, 4.4],
  [140, -232, "block", 13, 8],
  [-150, -232, "block", 18, 7],
  [-139, -224, "round", 27, 6.6],
  [-128, -238, "needle", 38, 5.4],
  [-117, -228, "sail", 24, 6.8],
  [-107, -236, "block", 20, 8],
  [-97, -224, "round", 16, 6],
  [-163, -240, "block", 13, 8],
];
export const HILLS = [
  [-62, -105, 70, 9.6, 34],
  [58, -130, 78, 12, 38],
  [4, -190, 95, 11.5, 40],
];

const vertex = `
  varying vec3 vNormalWorld, vWorld;
  void main() {
    vec4 local = vec4(position, 1.0);
    vec3 facing = normal;
    #ifdef USE_INSTANCING
      local = instanceMatrix * local;
      facing = mat3(instanceMatrix) * facing;
    #endif
    vec4 world = modelMatrix * local;
    vWorld = world.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * facing);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

function facade(horizon, tint) {
  return new THREE.ShaderMaterial({
    flatShading: false,
    uniforms: {
      tint: { value: new THREE.Color(tint) },
      haze: { value: horizon },
    },
    vertexShader: vertex,
    fragmentShader: `
      uniform vec3 tint, haze;
      varying vec3 vNormalWorld, vWorld;
      void main() {
        vec3 n = normalize(vNormalWorld);
        float side = clamp(dot(n, normalize(vec3(-0.65, 0.35, 0.65))), 0.0, 1.0);
        vec3 col = tint * (0.55 + 0.6 * side);
        col = mix(col, vec3(0.8, 0.93, 1.0), smoothstep(0.45, 1.0, sin(vWorld.y * 0.13 + vWorld.x * 0.31)) * 0.45);
        float floors = step(0.62, fract(vWorld.y * 0.82));
        float bays = step(0.72, fract((vWorld.x + vWorld.z) * 0.72));
        col = mix(col, vec3(0.93, 0.97, 1.0), floors * 0.42);
        col = mix(col, tint * 0.55, bays * 0.35 * (1.0 - floors));
        col = mix(col, haze, 0.22 + 0.3 * (1.0 - smoothstep(4.0, 22.0, vWorld.y)));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createCity(horizon) {
  const group = new THREE.Group();
  const tints = ["#5f84a6", "#7894ac", "#4c7196", "#8fa8bc"].map((tint) =>
    facade(horizon, tint),
  );
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const drum = new THREE.CylinderGeometry(1, 1, 1, 24).translate(0, 0.5, 0);
  const star = new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0);
  const point = new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0);
  const cap = new THREE.SphereGeometry(
    1,
    24,
    10,
    0,
    Math.PI * 2,
    0,
    Math.PI / 2,
  );
  const sail = new THREE.LatheGeometry(
    [
      [1, 0],
      [1.04, 0.35],
      [0.94, 0.65],
      [0.7, 0.86],
      [0.3, 0.98],
      [0, 1],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    28,
  );

  BLOCKS.forEach(([x, z, kind, height, width], i) => {
    const material = tints[i % tints.length];
    const part = (geometry, y, w, h, d = w, dx = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x + dx, y, z);
      mesh.scale.set(w, h, d);
      group.add(mesh);
      return mesh;
    };
    const half = width / 2;
    if (kind === "block") {
      part(box, 0, width, height, width * 0.7);
      part(box, height, width * 0.7, height * 0.07, width * 0.5);
      part(box, 0, width * 0.55, height * 0.72, width * 0.55, width * 0.62);
    } else if (kind === "round") {
      part(drum, 0, half, height);
      part(drum, height, half * 1.08, 0.7);
      part(cap, height + 0.7, half * 0.82, half * 0.55);
    } else if (kind === "sail") {
      part(sail, 0, half, height * 1.08, half * 0.55);
    } else {
      const tiers =
        kind === "twin"
          ? [
              [1, 0.52],
              [0.84, 0.18],
              [0.66, 0.12],
              [0.48, 0.09],
              [0.3, 0.07],
            ]
          : [
              [0.9, 0.66],
              [0.66, 0.2],
              [0.4, 0.1],
            ];
      let at = 0;
      for (const [wide, share] of tiers) {
        part(star, at, half * wide, height * share);
        part(star, at + height * share - 0.35, half * wide * 1.1, 0.45);
        at += height * share;
      }
      part(point, at, half * 0.24, height * 0.13);
      part(drum, at, 0.16, height * 0.24);
    }
  });

  return group;
}
