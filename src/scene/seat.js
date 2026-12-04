import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export function createSeat(width, height, depth) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      deep: { value: new THREE.Color("#0a79b8") },
      bright: { value: new THREE.Color("#7fe6f5") },
      height: { value: height },
    },
    vertexShader: `
      varying vec3 vNormalWorld, vView, vLocal;
      void main() {
        vLocal = position;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        vView = cameraPosition - world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform vec3 deep, bright;
      uniform float height;
      varying vec3 vNormalWorld, vView, vLocal;
      void main() {
        vec3 n = normalize(vNormalWorld), v = normalize(vView);
        float up = vLocal.y / height + 0.5;
        vec3 col = mix(bright, deep, smoothstep(0.0, 0.85, up));
        float gloss = smoothstep(0.58, 0.6, up) * (1.0 - smoothstep(0.78, 0.97, up));
        col = mix(col, vec3(1.0), gloss * 0.38);
        col = mix(col, vec3(0.62, 0.93, 1.0), smoothstep(0.6, 0.9, n.y));
        col += pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.55;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  return new THREE.Mesh(
    new RoundedBoxGeometry(width, height, depth, 5, 0.38),
    material,
  );
}
