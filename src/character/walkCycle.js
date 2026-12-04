import * as THREE from "three";
import think from "../data/think.json";
import walk from "../data/walk.json";
import { aim, basis, reach, turn, turnBy, vec, worldOf } from "./boneMath.js";

const SIDES = ["Left", "Right"];
const ARM_CLEARANCE = 0.13;
const FORWARD_LEAN = 3;
const HOLD = [30 * think.seconds, 81 * think.seconds];
const CHIN = [0, -0.24, 0.42];
const CHIN_GAP = [0, 0, 0.04];

const { degToRad: deg } = THREE.MathUtils;
const X = vec(1, 0, 0);
const Y = vec(0, 1, 0);
const Z = vec(0, 0, 1);

function sample(key, phase) {
  const frames = walk.frames[key];
  const at = (((phase % 1) + 1) % 1) * frames.length;
  const i = Math.floor(at);
  return vec(...frames[i]).lerp(
    vec(...frames[(i + 1) % frames.length]),
    at - i,
  );
}

function average(key) {
  return walk.frames[key]
    .reduce((sum, frame) => sum.add(vec(...frame)), vec(0, 0, 0))
    .normalize();
}

const MEAN = {
  hips: basis(average("hipsAcross"), average("hipsUp")).invert(),
  chest: basis(average("chestAcross"), average("chestUp")).invert(),
};

export function createWalkCycle({ root, body, bone }) {
  const bones = [];
  root.traverse(
    (node) =>
      node.isBone &&
      !node.name.startsWith("Skirt") &&
      !node.name.startsWith("dyn_") &&
      bones.push(node),
  );
  const bind = bones.map((b) => b.quaternion.clone());
  const height = body.position.y;
  const rootTurn = root.getWorldQuaternion(new THREE.Quaternion()).invert();
  const local = (name) => root.worldToLocal(worldOf(bone(name)));
  const orientation = (name) =>
    rootTurn
      .clone()
      .multiply(bone(name).getWorldQuaternion(new THREE.Quaternion()));
  const feet = SIDES.map((side) => ({
    rest: local(`${side}Foot`),
    toe: local(`${side}ToeBase`).y,
    turn: orientation(`${side}Foot`),
  }));
  const level = orientation("Head");
  const legLength =
    local("LeftUpLeg").distanceTo(local("LeftLeg")) +
    local("LeftLeg").distanceTo(local("LeftFoot"));

  for (const side of SIDES) {
    const s = Math.sign(worldOf(bone(`${side}Hand`)).x);
    aim(bone(`${side}Arm`), bone(`${side}ForeArm`), vec(0.24 * s, -1, -0.02));
    aim(bone(`${side}ForeArm`), bone(`${side}Hand`), vec(0.12 * s, -1, 0.14));
    for (const finger of ["Index", "Middle", "Ring", "Pinky"]) {
      for (const segment of [1, 2, 3])
        turn(
          bone(`${side}Hand${finger}${segment}`),
          Z,
          deg(-(5 + segment * 3)) * s,
        );
    }
  }
  const relaxed = bones.map((b) => b.quaternion.clone());
  bones.forEach((b, i) => b.quaternion.copy(bind[i]));
  root.updateMatrixWorld(true);

  function stand(t, look, thinking = 0) {
    bones.forEach((b, i) => b.quaternion.copy(relaxed[i]));
    const breath = Math.sin(t * 1.55 + 0.45 * Math.sin(t * 1.55));
    const shift = Math.sin(t * 0.55);
    body.position.set(0.09 * shift, height - 0.05, 0);
    root.updateMatrixWorld(true);
    const side = X.clone().applyQuaternion(root.quaternion);
    const front = Z.clone().applyQuaternion(root.quaternion);

    turn(bone("Hips"), front, deg(1.6) * shift);
    turn(bone("Spine1"), front, deg(-1.2) * shift);
    turn(bone("Spine2"), side, deg(-0.9) * breath);
    turn(bone("Neck"), Y, deg(9) * look);
    turn(bone("Head"), side, deg(-5) * look);
    turn(bone("Head"), Y, deg(14) * look + deg(4) * Math.sin(t * 0.31) * look);

    SIDES.forEach((name, i) => {
      const s = i ? -1 : 1;
      turn(bone(`${name}Arm`), side, deg(-0.7) * breath);
      turn(bone(`${name}Arm`), front, deg(0.8) * breath * s);
      const { rest, turn: flat } = feet[i];
      reach(
        bone(`${name}UpLeg`),
        bone(`${name}Leg`),
        bone(`${name}Foot`),
        root.localToWorld(rest.clone()),
        front,
      );
      orient(bone(`${name}Foot`), flat);
    });

    if (look > 0) ponder(thinking, look);
  }

  function recording(seconds) {
    const span = HOLD[1] - HOLD[0];
    const past = (seconds - HOLD[1]) % (2 * span);
    const time =
      seconds <= HOLD[1]
        ? seconds
        : HOLD[1] -
          (past < span
            ? span * THREE.MathUtils.smootherstep(past / span, 0, 1)
            : span * (1 - THREE.MathUtils.smootherstep(past / span - 1, 0, 1)));
    const at = THREE.MathUtils.clamp(
      time / think.seconds,
      0,
      think.frames.length - 1.001,
    );
    return {
      a: think.frames[Math.floor(at)],
      b: think.frames[Math.floor(at) + 1],
      k: at % 1,
    };
  }

  function ponder(seconds, amount) {
    retarget(recording(seconds), amount, true);
  }

  function act(clip, seconds, amount) {
    if (amount <= 0) return;
    const at = THREE.MathUtils.clamp(
      seconds / clip.seconds,
      0,
      clip.frames.length - 1.001,
    );
    retarget(
      {
        a: clip.frames[Math.floor(at)],
        b: clip.frames[Math.floor(at) + 1],
        k: at % 1,
      },
      amount,
      false,
    );
  }

  function retarget({ a, b, k }, amount, onChin) {
    const between = (read) => vec(...read(a)).lerp(vec(...read(b)), k);
    const rotation = (read) =>
      new THREE.Quaternion(...read(a))
        .slerp(new THREE.Quaternion(...read(b)), k)
        .normalize();
    const posed = bones.map((one) => one.quaternion.clone());
    const facing = root.getWorldQuaternion(new THREE.Quaternion());
    const toWorld = (v) => v.applyQuaternion(facing);
    const inWorld = (q) =>
      facing.clone().multiply(q).multiply(facing.clone().invert());

    const third = new THREE.Quaternion().slerp(
      rotation((f) => f.torso),
      1 / 3,
    );
    for (const name of ["Spine", "Spine1", "Spine2"])
      turnBy(bone(name), inWorld(third));
    turnBy(bone("Head"), inWorld(rotation((f) => f.head)));

    const headTurn = facing
      .clone()
      .invert()
      .multiply(bone("Head").getWorldQuaternion(new THREE.Quaternion()))
      .multiply(level.clone().invert());
    const fromHead = (v) => toWorld(v.applyQuaternion(headTurn));

    SIDES.forEach((name) => {
      const key = name.toLowerCase();
      const [arm, fore, hand] = [
        bone(`${name}Arm`),
        bone(`${name}ForeArm`),
        bone(`${name}Hand`),
      ];
      aim(arm, fore, toWorld(between((f) => f[key].upper)));
      aim(fore, hand, toWorld(between((f) => f[key].fore)));

      const along = toWorld(between((f) => f[key].along)).normalize();
      const across = toWorld(between((f) => f[key].across)).normalize();
      const recorded = basis(along, across);
      const current = basis(
        worldOf(bone(`${name}HandMiddle1`)).sub(worldOf(hand)),
        worldOf(bone(`${name}HandIndex1`)).sub(
          worldOf(bone(`${name}HandPinky1`)),
        ),
      );
      const turned = recorded.clone().multiply(current.invert());
      turnBy(hand, turned);

      if (onChin && name === "Right") {
        const gap = between((f) => f.chin);
        const length =
          worldOf(arm).distanceTo(worldOf(fore)) +
          worldOf(fore).distanceTo(worldOf(hand));
        const touching =
          1 - THREE.MathUtils.smoothstep(gap.length(), 0.28, 0.9);
        const chin = worldOf(bone("Head")).add(fromHead(vec(...CHIN)));
        const target = chin.add(
          fromHead(gap.multiplyScalar(length * 0.6).add(vec(...CHIN_GAP))),
        );
        const wanted = hand.getWorldQuaternion(new THREE.Quaternion());
        const wrist = worldOf(hand).add(
          target.sub(worldOf(bone("RightHandIndex2"))).multiplyScalar(touching),
        );
        const elbow = worldOf(fore).sub(worldOf(arm));
        reach(arm, fore, hand, wrist, elbow);
        turnBy(
          hand,
          wanted.multiply(
            hand.getWorldQuaternion(new THREE.Quaternion()).invert(),
          ),
        );
      }

      const held = basis(along, across);
      for (const finger of Object.keys(a[key].fingers)) {
        for (const segment of [1, 2, 3]) {
          const joint = bone(`${name}Hand${finger}${segment}`);
          const tip =
            segment < 3
              ? bone(`${name}Hand${finger}${segment + 1}`)
              : joint.children[0];
          aim(
            joint,
            tip,
            between((f) => f[key].fingers[finger][segment - 1]).applyQuaternion(
              held,
            ),
          );
        }
      }
    });

    const weight = THREE.MathUtils.smootherstep(amount, 0, 1);
    bones.forEach((one, i) =>
      one.quaternion.copy(posed[i].slerp(one.quaternion, weight)),
    );
    root.updateMatrixWorld(true);
  }

  function orient(target, inRoot) {
    const wanted = root
      .getWorldQuaternion(new THREE.Quaternion())
      .multiply(inRoot);
    turnBy(
      target,
      wanted.multiply(
        target.getWorldQuaternion(new THREE.Quaternion()).invert(),
      ),
    );
  }

  function stroll(phase) {
    bones.forEach((b, i) => b.quaternion.copy(relaxed[i]));
    body.position.set(sample("sway", phase).x * legLength, height, 0);
    root.updateMatrixWorld(true);
    const facing = root.getWorldQuaternion(new THREE.Quaternion());
    const toWorld = (v) => v.applyQuaternion(facing);
    const inWorld = (q) =>
      facing.clone().multiply(q).multiply(facing.clone().invert());

    const hips = basis(
      sample("hipsAcross", phase),
      sample("hipsUp", phase),
    ).multiply(MEAN.hips);
    turnBy(bone("Hips"), inWorld(hips));
    const chest = basis(
      sample("chestAcross", phase),
      sample("chestUp", phase),
    ).multiply(MEAN.chest);
    const share = new THREE.Quaternion().slerp(
      chest.multiply(hips.invert()),
      1 / 3,
    );
    for (const name of ["Spine", "Spine1", "Spine2"])
      turnBy(bone(name), inWorld(share));
    turn(bone("Spine"), toWorld(X.clone()), deg(FORWARD_LEAN));
    orient(bone("Head"), level);

    SIDES.forEach((name, i) => {
      const key = name.toLowerCase();
      const out = i ? -ARM_CLEARANCE : ARM_CLEARANCE;
      aim(
        bone(`${name}Arm`),
        bone(`${name}ForeArm`),
        toWorld(sample(`${key}Arm`, phase).add(vec(out, 0, 0))),
      );
      aim(
        bone(`${name}ForeArm`),
        bone(`${name}Hand`),
        toWorld(sample(`${key}ForeArm`, phase).add(vec(out * 0.5, 0, 0))),
      );
      aim(
        bone(`${name}UpLeg`),
        bone(`${name}Leg`),
        toWorld(sample(`${key}Thigh`, phase)),
      );
      aim(
        bone(`${name}Leg`),
        bone(`${name}Foot`),
        toWorld(sample(`${key}Shin`, phase)),
      );
      const bend = new THREE.Quaternion().setFromUnitVectors(
        vec(...walk.restFoot).normalize(),
        sample(`${key}Foot`, phase).normalize(),
      );
      orient(bone(`${name}Foot`), bend.multiply(feet[i].turn));
    });

    const sunk = SIDES.flatMap((name, i) => [
      local(`${name}Foot`).y - feet[i].rest.y,
      local(`${name}ToeBase`).y - feet[i].toe,
    ]);
    body.position.y -= Math.min(...sunk);
    root.updateMatrixWorld(true);
  }

  return {
    stand: (t, look) => stand(t, look),
    act,
    pose(t, stride) {
      stand(t, stride.look, stride.thinking);
      if (stride.walk > 0) {
        const idle = bones.map((b) => b.quaternion.clone());
        const idleAt = body.position.clone();
        stroll(stride.phase);
        bones.forEach((b, i) =>
          b.quaternion.copy(idle[i].slerp(b.quaternion, stride.walk)),
        );
        body.position.copy(idleAt.lerp(body.position, stride.walk));
      }
      body.position.z += stride.offset;
    },
    stride: walk.stride * legLength,
    speed: (walk.stride * legLength) / walk.seconds,
    bones,
  };
}
