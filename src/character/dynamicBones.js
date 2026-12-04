import * as THREE from "three";
import { turnBy, vec, worldOf } from "./boneMath.js";

const KINDS = [
  ["dyn_ponytail", { stiffness: 0.14, drag: 0.34, gravity: 0.0003 }],
  ["dyn_tie", { stiffness: 0.2, drag: 0.34, gravity: 0.0003 }],
  ["dyn_tail", { stiffness: 0.16, drag: 0.32, gravity: 0.0003 }],
  ["dyn_ribbon", { stiffness: 0.2, drag: 0.32, gravity: 0.0002 }],
  ["dyn_hair_back", { stiffness: 0.25, drag: 0.35, gravity: 0.0002 }],
  ["dyn_hair", { stiffness: 0.32, drag: 0.38, gravity: 0.0001 }],
];

const MIN_LENGTH = 0.12;
const LONE_LENGTH = 0.45;

export function createDynamicBones(scene, root) {
  const bones = [];
  scene.traverse(
    (node) => node.isBone && node.name.startsWith("dyn_") && bones.push(node),
  );
  const links = bones.map((bone) => {
    let child = bone.children.find(
      (c) => c.isBone && c.name.startsWith("dyn_"),
    );
    if (!child) {
      child = new THREE.Object3D();
      const along = worldOf(bone).sub(worldOf(bone.parent));
      const tip =
        bone.parent.name.startsWith("dyn_") && along.length() > MIN_LENGTH
          ? along
          : vec(0, -LONE_LENGTH, 0);
      child.position.copy(bone.worldToLocal(worldOf(bone).add(tip)));
      bone.add(child);
      child.updateWorldMatrix(true, false);
    }
    return {
      bone,
      child,
      rest: bone.quaternion.clone(),
      kind: KINDS.find(([prefix]) => bone.name.startsWith(prefix))[1],
      tail: null,
      last: null,
    };
  });

  const styled = (link) => {
    link.bone.quaternion.copy(link.rest);
    link.bone.updateWorldMatrix(true, true);
    return worldOf(link.child);
  };

  let before = null;
  function carry(always) {
    root.updateMatrixWorld(true);
    if (before) {
      const delta = root.matrixWorld.clone().multiply(before.clone().invert());
      const moved = new THREE.Vector3()
        .setFromMatrixPosition(root.matrixWorld)
        .distanceTo(new THREE.Vector3().setFromMatrixPosition(before));
      const spun = new THREE.Quaternion()
        .setFromRotationMatrix(before)
        .angleTo(root.getWorldQuaternion(new THREE.Quaternion()));
      if (always || moved > 0.2 || spun > 0.25) {
        for (const link of links) {
          link.tail?.applyMatrix4(delta);
          link.last?.applyMatrix4(delta);
        }
      }
    }
    before = root.matrixWorld.clone();
  }

  function step() {
    carry(false);
    for (const link of links) {
      const target = styled(link);
      if (!link.tail) {
        link.tail = target.clone();
        link.last = target.clone();
      }
      const head = worldOf(link.bone);
      const length = target.distanceTo(head);
      if (length < MIN_LENGTH) continue;
      const { stiffness, drag, gravity } = link.kind;
      const next = link.tail.clone().add(
        link.tail
          .clone()
          .sub(link.last)
          .multiplyScalar(1 - drag),
      );
      next.y -= gravity;
      next.lerp(target, stiffness);
      next.sub(head).setLength(length).add(head);
      link.last.copy(link.tail);
      link.tail.copy(next);
      point(link, head, target);
    }
  }

  function point(link, head, target) {
    const from = target.clone().sub(head).normalize();
    const to = link.tail.clone().sub(head).normalize();
    turnBy(link.bone, new THREE.Quaternion().setFromUnitVectors(from, to));
  }

  function apply() {
    carry(true);
    for (const link of links) {
      const target = styled(link);
      if (!link.tail || target.distanceTo(worldOf(link.bone)) < MIN_LENGTH)
        continue;
      point(link, worldOf(link.bone), target);
    }
  }

  return {
    step,
    apply,
    settle: () => {
      for (let i = 0; i < 200; i++) step();
    },
    count: links.length,
  };
}
