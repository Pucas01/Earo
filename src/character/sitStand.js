import * as THREE from "three";
import sit from "../data/sit.json";
import { reach, turn, turnBy, vec, worldOf } from "./boneMath.js";

export const STAND_FORWARD = 1.65;
const SIDES = ["Left", "Right"];
const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Pinky"];
const START = 0.55;
const HEAD_LEVEL = 0.55;
const ARM_SWING = 0.65;

const { degToRad: deg, lerp, clamp } = THREE.MathUtils;
const X = vec(1, 0, 0);
const Y = vec(0, 1, 0);
const Z = vec(0, 0, 1);

function ease(u, from, to) {
  const k = clamp((u - from) / (to - from), 0, 1);
  return k * k * (3 - 2 * k);
}

function bump(u, from, to) {
  return Math.sin(Math.PI * ease(u, from, to));
}

function curve(a, b, c, d, k) {
  const m = 1 - k;
  return a
    .clone()
    .multiplyScalar(m * m * m)
    .addScaledVector(b, 3 * m * m * k)
    .addScaledVector(c, 3 * m * k * k)
    .addScaledVector(d, k * k * k);
}

function at(frames, time) {
  const k = clamp(time, 0, 1) * (frames.length - 1);
  const i = Math.min(Math.floor(k), frames.length - 2);
  return frames[i].map((v, n) => lerp(v, frames[i + 1][n], k - i));
}

function recorded(key, q, sitting) {
  const up = at(sit.up[key], q);
  const down = at(sit.down[key], 1 - q);
  return up.map((v, n) => lerp(v, down[n], sitting));
}

export function createSitStand({
  root,
  body,
  bone,
  gait,
  grips,
  gamepad,
  seatHome,
  padSeat,
  seatTop,
}) {
  const bones = gait.bones;
  const arms = SIDES.map((side) => ({
    side,
    arm: bone(`${side}Arm`),
    fore: bone(`${side}ForeArm`),
    hand: bone(`${side}Hand`),
    thigh: bone(`${side}UpLeg`),
    shin: bone(`${side}Leg`),
    foot: bone(`${side}Foot`),
    fingers: FINGERS.flatMap((f) =>
      [1, 2, 3].map((i) => bone(`${side}Hand${f}${i}`)),
    ),
  }));
  const limbs = new Set(
    arms.flatMap((a) => [
      a.arm,
      a.fore,
      a.hand,
      a.thigh,
      a.shin,
      a.foot,
      ...a.fingers,
    ]),
  );

  const toRoot = (p) => root.worldToLocal(p.clone());
  const toWorld = (p) => root.localToWorld(p.clone());
  const rootTurn = () => root.getWorldQuaternion(new THREE.Quaternion());
  const turnInRoot = (node) =>
    rootTurn()
      .invert()
      .multiply(node.getWorldQuaternion(new THREE.Quaternion()));
  const direction = (v) => v.clone().applyQuaternion(rootTurn());

  function setTurn(node, inRoot) {
    const wanted = rootTurn().multiply(inRoot);
    turnBy(
      node,
      wanted.multiply(node.getWorldQuaternion(new THREE.Quaternion()).invert()),
    );
  }

  function measure() {
    root.updateMatrixWorld(true);
    return {
      locals: bones.map((b) => b.quaternion.clone()),
      body: body.position.clone(),
      limbs: arms.map((a) => {
        const hip = toRoot(worldOf(a.thigh));
        const knee = toRoot(worldOf(a.shin));
        const ankle = toRoot(worldOf(a.foot));
        const middle = hip.clone().lerp(ankle, 0.5);
        return {
          ankle,
          pole: knee.sub(middle).normalize(),
          footTurn: turnInRoot(a.foot),
          wrist: toRoot(worldOf(a.hand)),
        };
      }),
    };
  }

  function restore(state) {
    bones.forEach((b, i) => b.quaternion.copy(state.locals[i]));
    body.position.copy(state.body);
    root.updateMatrixWorld(true);
  }

  return function apply(t, u, held, sitting) {
    const seated = measure();
    gait.stand(t, 0);
    body.position.z += STAND_FORWARD;
    const standing = measure();
    restore(seated);

    const uncross = ease(u, 0, 0.25);
    const carry = ease(u, 0.05, 0.45);
    const letGoRight = ease(u, 0.06, 0.34);
    const letGoLeft = ease(u, 0.38, 0.54);
    const gather = ease(u, 0.34, 0.55);
    const q = clamp((u - START) / (1 - START), 0, 1);
    const height = recorded("rise", q, sitting)[0];
    const back = recorded("back", q, sitting)[0];
    const upright = clamp(height, 0, 1);
    const handsAway = THREE.MathUtils.smoothstep(upright, 0.3, 0.95);
    const during = Math.sin(Math.PI * q);
    const land = ease(u, 0.94, 1);
    const settle = ease(u, 0, 0.07);

    const legLength =
      worldOf(arms[0].thigh).distanceTo(worldOf(arms[0].shin)) +
      worldOf(arms[0].shin).distanceTo(worldOf(arms[0].foot));
    const unit = legLength / root.getWorldScale(vec(0, 0, 0)).x;
    body.position.set(
      lerp(seated.body.x, standing.body.x, upright) +
        recorded("sway", q, sitting)[0] * unit +
        0.14 * bump(u, 0.1, 0.55),
      lerp(seated.body.y, standing.body.y, height),
      lerp(standing.body.z, seated.body.z, back),
    );
    bones.forEach((b, i) => {
      if (!limbs.has(b))
        b.quaternion.copy(seated.locals[i]).slerp(standing.locals[i], upright);
    });
    root.updateMatrixWorld(true);

    const side = direction(X);
    const front = direction(Z);
    const reachOver = bump(u, 0.06, 0.55);
    const recordedTurn = new THREE.Quaternion(
      ...recorded("torso", q, sitting),
    ).normalize();
    const third = new THREE.Quaternion().slerp(recordedTurn, 1 / 3);
    const inWorld = (turnInside) =>
      rootTurn().multiply(turnInside).multiply(rootTurn().invert());
    turn(bone("Spine"), side, deg(5 * reachOver));
    turn(bone("Spine1"), direction(Y), deg(17 * reachOver));
    turn(bone("Spine1"), front, deg(-8 * reachOver));
    for (const name of ["Spine", "Spine1", "Spine2"])
      turnBy(bone(name), inWorld(third));
    turnBy(
      bone("Head"),
      inWorld(
        new THREE.Quaternion().slerp(recordedTurn.clone().invert(), HEAD_LEVEL),
      ),
    );
    turn(bone("Head"), direction(Y), deg(22 * bump(u, 0.04, 0.46)));
    turn(bone("Head"), front, deg(-9 * bump(u, 0.12, 0.55)));

    arms.forEach((a, i) => {
      const from = seated.limbs[i];
      const to = standing.limbs[i];
      const s = i ? -1 : 1;
      const spot = vec(to.ankle.x * 1.15, to.ankle.y, to.ankle.z);
      let target;
      if (i === 1) {
        const floor = vec(-0.72, to.ankle.y, from.ankle.z * 0.5 + 1.25);
        target = curve(
          from.ankle,
          from.ankle.clone().add(vec(-0.8, 0.75, 0.5)),
          floor.clone().add(vec(-0.35, 0.8, 0.35)),
          floor,
          uncross,
        );
        const step = ease(u, 0.43, 0.55);
        target.lerp(spot, step).y += 0.24 * bump(u, 0.43, 0.55);
      } else {
        target = from.ankle.clone().lerp(spot, gather);
        target.y += 0.26 * bump(u, 0.34, 0.55);
      }
      const pole = from.pole
        .clone()
        .lerp(vec(0.1 * s, 0.12, 1), i ? uncross : gather)
        .normalize();
      reach(a.thigh, a.shin, a.foot, toWorld(target), direction(pole));
      setTurn(
        a.foot,
        from.footTurn.clone().slerp(to.footTurn, i ? uncross : gather),
      );
      if (settle < 1) {
        for (const limb of [a.thigh, a.shin, a.foot]) {
          const index = bones.indexOf(limb);
          limb.quaternion.copy(
            seated.locals[index].clone().slerp(limb.quaternion, settle),
          );
          limb.updateWorldMatrix(false, true);
        }
      }
    });

    const rest = seatHome.localToWorld(padSeat.position.clone());
    const restTurn = seatHome
      .getWorldQuaternion(new THREE.Quaternion())
      .multiply(padSeat.quaternion);
    const away = direction(vec(1.15, 0.55, -0.1));
    const above = rest.clone().add(direction(vec(0.15, 1.15, 0.35)));
    const padAt = curve(
      held.position,
      held.position.clone().add(away),
      above,
      rest,
      carry,
    );
    const padTurn = held.quaternion.clone().slerp(restTurn, ease(u, 0.14, 0.4));
    gamepad.parent.updateWorldMatrix(true, false);
    gamepad.position.copy(gamepad.parent.worldToLocal(padAt.clone()));
    gamepad.quaternion.copy(
      gamepad.parent
        .getWorldQuaternion(new THREE.Quaternion())
        .invert()
        .multiply(padTurn),
    );
    gamepad.updateWorldMatrix(false, true);

    arms.forEach((a, i) => {
      const s = i ? -1 : 1;
      const grip = grips[i];
      const holding = gamepad.localToWorld(grip.at.clone());
      const along = worldOf(a.thigh)
        .lerp(worldOf(a.shin), 0.62)
        .add(direction(vec(0.22 * s, 0.62, 0)));
      const hanging = toWorld(standing.limbs[i].wrist.clone());
      hanging.add(
        body.position
          .clone()
          .sub(standing.body)
          .applyQuaternion(rootTurn())
          .multiplyScalar(1 - handsAway),
      );
      const release = i ? letGoRight : letGoLeft;
      const off = holding
        .clone()
        .lerp(along, 0.4)
        .add(direction(vec(0.95 * s, 0.75, 0.15)));
      const target = curve(
        holding,
        off,
        along.clone().add(direction(vec(0.55 * s, 0.35, -0.1))),
        along,
        release,
      );
      if (handsAway > 0)
        target.copy(
          curve(
            along,
            along.clone().add(direction(vec(0.7 * s, 0.1, -0.2))),
            hanging.clone().add(direction(vec(0.55 * s, 0.25, 0.1))),
            hanging,
            handsAway,
          ),
        );
      const pole = vec(
        s,
        lerp(-0.85, -0.3, release),
        lerp(-0.35, -0.9, release),
      );
      const swing = vec(...recorded(i ? "right" : "left", q, sitting));
      const armLength =
        worldOf(a.arm).distanceTo(worldOf(a.fore)) +
        worldOf(a.fore).distanceTo(worldOf(a.hand));
      target.add(
        swing
          .applyQuaternion(rootTurn())
          .multiplyScalar(armLength * ARM_SWING * during),
      );
      reach(a.arm, a.fore, a.hand, target, direction(pole));

      const handIndex = bones.indexOf(a.hand);
      const loose = standing.locals[handIndex];
      if (release < 1) {
        const gripping = padTurn.clone().multiply(grip.turn);
        turnBy(
          a.hand,
          gripping.multiply(
            a.hand.getWorldQuaternion(new THREE.Quaternion()).invert(),
          ),
        );
        a.hand.quaternion.slerp(loose, release);
      } else {
        a.hand.quaternion.copy(loose);
      }
      a.hand.updateWorldMatrix(false, true);
      for (const finger of a.fingers) {
        const index = bones.indexOf(finger);
        finger.quaternion
          .copy(seated.locals[index])
          .slerp(standing.locals[index], ease(release, 0, 0.7));
      }
    });

    if (land > 0) {
      bones.forEach((b, i) => b.quaternion.slerp(standing.locals[i], land));
      body.position.lerp(standing.body, land);
    }
    root.updateMatrixWorld(true);
    gamepad.parent.updateWorldMatrix(true, false);
    gamepad.position.copy(gamepad.parent.worldToLocal(padAt.clone()));
    gamepad.quaternion.copy(
      gamepad.parent
        .getWorldQuaternion(new THREE.Quaternion())
        .invert()
        .multiply(padTurn),
    );
  };
}
