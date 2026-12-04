import * as THREE from "three";
import { onChange, settings } from "../settings.js";

const FROM = new THREE.Vector3(-0.42, 1, 0.5).normalize();
const REACH = 70;
const SPAN = { side: 36, depth: 30 };

export function createSun(renderer, scene) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const light = new THREE.DirectionalLight("#ffffff", 0);
  light.castShadow = true;
  light.shadow.mapSize.set(3072, 3072);
  light.shadow.radius = 3;
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.02;
  Object.assign(light.shadow.camera, {
    left: -SPAN.side,
    right: SPAN.side,
    top: SPAN.depth,
    bottom: -SPAN.depth,
    near: 1,
    far: REACH * 2,
  });
  light.shadow.camera.updateProjectionMatrix();
  scene.add(light, light.target);
  const applyQuality = () => {
    light.castShadow = settings.quality === "high";
  };
  applyQuality();
  onChange(applyQuality);

  return function follow(x) {
    light.target.position.set(x, 0, 0);
    light.position.copy(light.target.position).addScaledVector(FROM, REACH);
  };
}

export function castFrom(...objects) {
  for (const object of objects) {
    object?.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = [node.material]
        .flat()
        .every(
          (material) =>
            !material.transparent && material.side !== THREE.BackSide,
        );
    });
  }
}
