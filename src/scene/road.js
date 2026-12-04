import * as THREE from "three";
import { createPlatform } from "./environment.js";

const STONE = { radius: 0.6, spacing: 1.75, clear: 0.95, bow: 2.4 };
const MOST = 28;

export function createRoad() {
  const group = new THREE.Group();
  const stones = Array.from({ length: MOST }, () => {
    const stone = createPlatform(STONE.radius, 1.1, 0.8, 0);
    stone.visible = false;
    group.add(stone);
    return stone;
  });
  let laid = "";

  function lay(from, to) {
    const wanted = JSON.stringify([from, to]);
    if (wanted === laid) return;
    laid = wanted;
    const start = new THREE.Vector3(from.x, 0, from.z);
    const finish = new THREE.Vector3(to.x, 0, to.z);
    const middle = start
      .clone()
      .lerp(finish, 0.5)
      .add(new THREE.Vector3(0, 0, STONE.bow));
    const clear = new THREE.QuadraticBezierCurve3(start, middle, finish)
      .getSpacedPoints(600)
      .filter(
        (point) =>
          point.distanceTo(start) > from.radius + STONE.clear &&
          point.distanceTo(finish) > to.radius + STONE.clear,
      );
    let length = 0;
    const along = clear.map(
      (point, i) => (length += i ? point.distanceTo(clear[i - 1]) : 0),
    );
    const count = clear.length
      ? Math.min(MOST, Math.round(length / STONE.spacing) + 1)
      : 0;
    stones.forEach((stone, k) => {
      stone.visible = k < count;
      if (!stone.visible) return;
      const at = count > 1 ? (length * k) / (count - 1) : length / 2;
      const index = along.findIndex((reached) => reached >= at - 1e-6);
      stone.position.copy(clear[index < 0 ? clear.length - 1 : index]);
    });
  }

  return { group, lay };
}
