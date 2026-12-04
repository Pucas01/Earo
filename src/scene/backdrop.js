import * as THREE from "three";

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = `
  uniform float time, glow, aspect;
  uniform vec3 deep, mid, light, leaf;
  varying vec2 vUv;

  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }

  float ribbon(vec2 p, float height, float swing, float speed, float width) {
    float y = height
      + swing * sin(p.x * 1.15 + time * speed)
      + swing * 0.55 * sin(p.x * 2.3 - time * speed * 0.7 + 1.7);
    float d = p.y - y;
    float edge = exp(-pow(d / 0.012, 2.0));
    float veil = exp(-pow(d / width, 2.0)) * step(d, 0.0) + exp(-pow(d / 0.025, 2.0)) * step(0.0, d);
    return veil * 0.6 + edge * 0.55;
  }

  void main() {
    vec2 p = vec2(vUv.x * aspect, vUv.y);
    vec3 col = mix(deep, mid, smoothstep(0.0, 1.0, vUv.y + 0.18 * sin(p.x * 0.7 + time * 0.12)));

    col = mix(col, light, clamp(ribbon(p, 0.42, 0.16, 0.55, 0.22), 0.0, 1.0) * 0.8);
    col = mix(col, leaf, clamp(ribbon(p + vec2(2.1, 0.0), 0.58, 0.13, -0.38, 0.18), 0.0, 1.0) * 0.55);
    col = mix(col, vec3(1.0), clamp(ribbon(p + vec2(4.7, 0.0), 0.3, 0.1, 0.8, 0.12), 0.0, 1.0) * 0.35);

    for (int i = 0; i < 22; i++) {
      float n = float(i);
      float speed = 0.025 + hash(n + 3.0) * 0.05;
      float rise = fract(hash(n + 7.0) + time * speed);
      vec2 centre = vec2(hash(n) * aspect + 0.08 * sin(time * 0.4 + n * 2.0), rise * 1.3 - 0.15);
      float radius = 0.025 + pow(hash(n + 11.0), 2.0) * 0.09;
      float d = length(p - centre) / radius;
      float disc = 1.0 - smoothstep(0.9, 1.02, d);
      float rim = disc * smoothstep(0.55, 0.98, d);
      float shine = 1.0 - smoothstep(0.1, 0.28, length(p - centre - radius * vec2(-0.35, 0.38)) / radius);
      col = mix(col, vec3(0.92, 1.0, 1.0), disc * 0.1 + rim * 0.42 + shine * disc * 0.75);
    }

    float sweep = fract(time * 0.07) * (aspect + 3.0) - 1.5;
    col += vec3(1.0) * exp(-pow((p.x - sweep + p.y * 0.6) / 0.16, 2.0)) * 0.16;
    col += vec3(0.62, 0.93, 1.0) * glow * 0.22;

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export function createBackdrop(width, height) {
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      time: { value: 0 },
      glow: { value: 0 },
      aspect: { value: width / height },
      deep: { value: new THREE.Color("#0a6fc2") },
      mid: { value: new THREE.Color("#45c4ee") },
      light: { value: new THREE.Color("#bff6ff") },
      leaf: { value: new THREE.Color("#9be66a") },
    },
  });
  return {
    mesh: new THREE.Mesh(new THREE.PlaneGeometry(width, height), material),
    update: (t) => (material.uniforms.time.value = t),
    glow: (amount) => (material.uniforms.glow.value = amount),
  };
}
