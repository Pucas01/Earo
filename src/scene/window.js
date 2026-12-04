import * as THREE from "three";

export function createWindow(mesh) {
  const material = new THREE.ShaderMaterial({
    blending: THREE.NoBlending,
    uniforms: { map: { value: mesh.material.map }, through: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D map;
      uniform float through;
      varying vec2 vUv;
      void main() {
        gl_FragColor = through > 0.5 ? vec4(0.0) : vec4(texture2D(map, vUv).rgb, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  let viewer;
  mesh.material = material;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    material.uniforms.through.value = camera === viewer ? 1 : 0;
    material.uniformsNeedUpdate = true;
  };
  return (camera) => (viewer = camera);
}
