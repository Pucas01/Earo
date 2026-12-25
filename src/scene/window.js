import * as THREE from "three";

export function createWindow(mesh) {
  const material = new THREE.ShaderMaterial({
    userData: { stratus: "window" },
    blending: THREE.NoBlending,
    uniforms: { map: { value: mesh.material.map }, through: { value: 0 } },
  });
  let viewer;
  mesh.material = material;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    material.uniforms.through.value = camera === viewer ? 1 : 0;
    material.uniformsNeedUpdate = true;
  };
  return (camera) => (viewer = camera);
}
