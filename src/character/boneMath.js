import * as THREE from "three";

export const vec = (x, y, z) => new THREE.Vector3(x, y, z);
export const worldOf = (object) => object.getWorldPosition(new THREE.Vector3());

export function turnBy(bone, delta) {
  const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.premultiply(
    parent.clone().invert().multiply(delta).multiply(parent),
  );
  bone.updateWorldMatrix(false, true);
}

export function turn(bone, axis, angle) {
  turnBy(bone, new THREE.Quaternion().setFromAxisAngle(axis, angle));
}

export function aim(bone, child, direction) {
  const from = worldOf(child).sub(worldOf(bone)).normalize();
  turnBy(
    bone,
    new THREE.Quaternion().setFromUnitVectors(
      from,
      direction.clone().normalize(),
    ),
  );
}

export function reach(upper, lower, end, target, pole) {
  const start = worldOf(upper);
  const a = worldOf(lower).distanceTo(start);
  const b = worldOf(end).distanceTo(worldOf(lower));
  const line = target.clone().sub(start);
  const d = THREE.MathUtils.clamp(
    line.length(),
    Math.abs(a - b) + 1e-3,
    a + b - 1e-3,
  );
  line.normalize();
  const side = pole.clone().addScaledVector(line, -pole.dot(line)).normalize();
  const cos = (a * a + d * d - b * b) / (2 * a * d);
  const joint = start
    .clone()
    .addScaledVector(line, a * cos)
    .addScaledVector(side, a * Math.sqrt(1 - cos * cos));
  aim(upper, lower, joint.clone().sub(start));
  aim(lower, end, start.clone().addScaledVector(line, d).sub(joint));
}

export function basis(forward, across) {
  const x = forward.clone().normalize();
  const z = x.clone().cross(across).normalize();
  const y = z.clone().cross(x);
  return new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(x, y, z),
  );
}
