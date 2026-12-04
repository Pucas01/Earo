import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createPlatform } from "./environment.js";

const BORDER = 0.45;
const DEPTH = 0.55;

export const LAYOUTS = {
  wide: {
    width: 21,
    height: 12,
    lift: 3.6,
    pixels: { width: 1400, height: 800 },
    floor: { x: 2, z: 4.5, across: 13, deep: 9 },
    talk: { x: 7.4, z: 9.5, gap: 5.2 },
  },
  tall: {
    width: 8.4,
    height: 13.8,
    lift: 7,
    pixels: { width: 460, height: 756 },
    floor: { x: 0, z: 4.5, across: 5.8, deep: 8 },
    talk: { x: 0, z: 9, gap: 4.6 },
  },
};

function face() {
  const canvas = document.createElement("canvas");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { canvas, texture };
}

export function createBoard(environmentMap) {
  const group = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({
    color: "#f6fbff",
    roughness: 0.22,
    metalness: 0.05,
    envMap: environmentMap,
    envMapIntensity: 0.9,
  });
  const chrome = new THREE.MeshStandardMaterial({
    color: "#dbe7ee",
    roughness: 0.18,
    metalness: 0.9,
    envMap: environmentMap,
  });

  const layouts = Object.fromEntries(
    Object.entries(LAYOUTS).map(([name, { width, height, lift, floor }]) => {
      const part = new THREE.Group();
      const middle = lift + height / 2 + BORDER;
      const frame = new THREE.Mesh(
        new RoundedBoxGeometry(
          width + BORDER * 2,
          height + BORDER * 2,
          DEPTH,
          3,
          0.16,
        ),
        white,
      );
      frame.position.y = middle;
      const { canvas, texture } = face();
      const surface = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({ map: texture }),
      );
      surface.position.set(0, middle, DEPTH / 2 + 0.01);
      const ground = createPlatform(
        floor.across,
        width * 0.9,
        3,
        -floor.z,
        floor.deep,
      );
      ground.position.set(floor.x, 0, floor.z);
      part.add(frame, surface, ground);
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.2, 0.26, lift + 0.3, 24),
          chrome,
        );
        leg.position.set(side * width * 0.32, (lift + 0.3) / 2, -0.04);
        part.add(leg);
      }
      group.add(part);
      const corners = [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ].map(
        ([x, y]) => new THREE.Vector3((x * width) / 2, (y * height) / 2, 0),
      );
      return [name, { part, surface, corners, canvas, texture }];
    }),
  );

  return { group, layouts };
}
