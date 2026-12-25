import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export function createSeat(width, height, depth) {
  const material = new THREE.ShaderMaterial({
    userData: { stratus: "seat" },
    uniforms: {
      deep: { value: new THREE.Color("#0a79b8") },
      bright: { value: new THREE.Color("#7fe6f5") },
      height: { value: height },
    },
  });
  return new THREE.Mesh(
    new RoundedBoxGeometry(width, height, depth, 5, 0.38),
    material,
  );
}
