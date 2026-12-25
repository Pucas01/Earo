import * as THREE from "three";

export function createBackdrop(width, height) {
  const material = new THREE.ShaderMaterial({
    userData: { stratus: "backdrop" },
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
