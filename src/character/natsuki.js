import * as THREE from "three";
import { loadGamepad } from "../devices/gamepad.js";
import { holdPad, measurePad } from "./padGrip.js";
import { aim, reach, turn, turnBy, vec, worldOf } from "./boneMath.js";
import { createDynamicBones } from "./dynamicBones.js";
import { createWalkCycle } from "./walkCycle.js";
import { HAND_SCALE, loadToonModel } from "./toonModel.js";
import { createSitStand } from "./sitStand.js";
import { spring, wander } from "./motion.js";
import { createSeat } from "../scene/seat.js";
import { createSkirt } from "./skirt.js";

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const YAW = -24;
const PAD_SCALE = 1.2;
const SEAT = { width: 4.5, depth: 2.5, x: -0.25, back: 0.55 };

function moment(t, period, start, length) {
  const at = (t - start) % period;
  return t < start || at > length ? 0 : 1;
}

export async function loadNatsuki(base, environmentMap) {
  const [model, gamepad] = await Promise.all([
    loadToonModel(base, "natsuki"),
    loadGamepad(base, environmentMap),
  ]);
  const { root, body, scene, scale, faces, bone } = model;

  const deg = THREE.MathUtils.degToRad;
  const skirt = createSkirt(root, bone);
  const dangle = createDynamicBones(scene, root);
  const joints = () => ({
    hips: skirt.local(bone("Hips")),
    waist: skirt.local(bone("Spine")),
    legs: ["Left", "Right"].map((side) => [
      skirt.local(bone(`${side}UpLeg`)),
      skirt.local(bone(`${side}Leg`)),
    ]),
  });
  const standing = joints();
  const gait = createWalkCycle({ root, body, bone });
  for (const side of ["Left", "Right"])
    bone(`${side}Hand`).scale.multiplyScalar(HAND_SCALE);
  root.updateMatrixWorld(true);

  aim(bone("LeftUpLeg"), bone("LeftLeg"), vec(-0.04, -0.06, 1));
  aim(bone("LeftLeg"), bone("LeftFoot"), vec(0.1, -1, 0.02));
  aim(bone("RightUpLeg"), bone("RightLeg"), vec(0.4, 0.24, 1));
  aim(bone("RightLeg"), bone("RightFoot"), vec(0.42, -0.9, 0.2));
  turn(bone("RightFoot"), X, deg(24));

  body.position.y += 0.62 - worldOf(bone("LeftFoot")).y;
  root.updateMatrixWorld(true);
  const hips = worldOf(bone("Hips"));
  const seatTop = hips.y - 0.72;
  const seat = createSeat(SEAT.width, seatTop, SEAT.depth);
  seat.position.set(SEAT.x, seatTop / 2, hips.z - SEAT.back);
  const seatHome = new THREE.Group();
  seatHome.add(seat);
  const seatedHeight = body.position.y;

  turn(bone("Spine"), X, deg(-3));
  turn(bone("Spine1"), X, deg(4));
  turn(bone("Spine2"), X, deg(4));

  const shoulders = worldOf(bone("LeftArm"))
    .add(worldOf(bone("RightArm")))
    .multiplyScalar(0.5);
  const centre = shoulders.clone().add(vec(0, -0.85, 2.1));
  const eyes = worldOf(bone("Head")).add(vec(0, 0.5, 0.4));
  const normal = eyes
    .sub(centre)
    .normalize()
    .lerp(vec(0, 0, -1), 0.55)
    .normalize();
  const top = Y.clone().addScaledVector(normal, -normal.y).normalize();
  const padFacing = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(top.clone().cross(normal), top, normal),
  );
  const padScale = scale * PAD_SCALE;
  gamepad.quaternion.copy(padFacing);
  gamepad.scale.setScalar(padScale);
  gamepad.position.copy(centre);
  root.add(gamepad);
  const along = (x, y, z) =>
    vec(x, y, z).normalize().applyQuaternion(padFacing);
  const at = (x, y, z) =>
    vec(x, y, z)
      .multiplyScalar(padScale)
      .applyQuaternion(padFacing)
      .add(centre);

  const depth = measurePad(gamepad.getObjectByName("Pad"));
  holdPad({ side: "Left", bone, pad: gamepad, depth, edge: -1 });
  holdPad({ side: "Right", bone, pad: gamepad, depth, edge: 1 });
  const trigger = ["Left", "Right"].map((side) => {
    const finger = bone(`${side}HandIndex1`);
    return worldOf(bone(`${side}HandIndex2`))
      .sub(worldOf(finger))
      .cross(normal.clone().negate())
      .normalize();
  });
  const lift = ["Left", "Right"].map((side) => {
    const thumb = bone(`${side}HandThumb2`);
    return worldOf(bone(`${side}HandThumb3`))
      .sub(worldOf(thumb))
      .cross(normal)
      .normalize();
  });
  bone("Spine2").attach(gamepad);

  turn(bone("Neck"), X, deg(9));
  turn(bone("Head"), X, deg(12));
  turn(bone("Head"), Z, deg(-5));

  const moving = [
    "Spine",
    "Spine1",
    "Spine2",
    "Neck",
    "Head",
    "RightUpLeg",
    "RightLeg",
    "RightFoot",
    ...["Left", "Right"].flatMap((side) => [
      `${side}Arm`,
      `${side}ForeArm`,
      `${side}Hand`,
      `${side}HandThumb2`,
      `${side}HandIndex1`,
    ]),
  ].map((name) => {
    const b = bone(name);
    return { bone: b, rest: b.quaternion.clone() };
  });
  root.rotation.y = 0;
  const resting = gait.bones.map((b) => b.quaternion.clone());

  root.updateMatrixWorld(true);
  const padRest = {
    position: gamepad.position.clone(),
    quaternion: gamepad.quaternion.clone(),
  };
  const padTurn = gamepad.getWorldQuaternion(new THREE.Quaternion());
  const grips = ["Left", "Right"].map((name, i) => {
    const hand = bone(`${name}Hand`);
    return {
      arm: bone(`${name}Arm`),
      fore: bone(`${name}ForeArm`),
      hand,
      at: gamepad.worldToLocal(worldOf(hand)),
      turn: padTurn
        .clone()
        .invert()
        .multiply(hand.getWorldQuaternion(new THREE.Quaternion())),
      pole: vec(i ? -1 : 1, -0.9, -0.3),
      thumb: bone(`${name}HandThumb2`),
      index: bone(`${name}HandIndex1`),
      lift: lift[i].clone().applyQuaternion(padTurn.clone().invert()),
      pull: trigger[i].clone().applyQuaternion(padTurn.clone().invert()),
    };
  });

  root.updateMatrixWorld(true);
  const seated = joints();
  const seatBox = {
    x: SEAT.x,
    z: seated.hips.z - SEAT.back,
    halfWidth: SEAT.width / 2,
    halfDepth: SEAT.depth / 2,
    top: seatTop,
  };
  const stride = {
    rise: 0,
    stand: 0,
    walk: 0,
    phase: 0,
    look: 0,
    offset: 0,
    sitting: 0,
    thinking: 0,
  };
  let returning = 0;
  const padSeat = {
    position: vec(SEAT.x + 2.05, seatTop + 0.2, hips.z - 0.25),
    quaternion: new THREE.Quaternion()
      .setFromAxisAngle(Y, deg(-82))
      .multiply(new THREE.Quaternion().setFromAxisAngle(X, deg(-90))),
  };
  const rise = createSitStand({
    root,
    body,
    bone,
    gait,
    grips,
    gamepad,
    seatHome,
    padSeat,
    seatTop,
  });
  const hanging = standing.legs.map(([hip, knee]) =>
    knee.clone().sub(hip).normalize(),
  );
  const bodyAt = (now) => ({
    hips: now.hips,
    standing: hanging,
    thighs: now.legs,
    pelvis: [now.hips, now.hips.clone().lerp(now.waist, 0.5)],
    sit: 1 - stride.stand,
    moving:
      stride.rise > 0 && stride.rise < 1
        ? Math.min(1, Math.sin(Math.PI * stride.rise) * 2.2)
        : stride.walk * 0.25,
    seat:
      stride.stand < 0.98
        ? { ...seatBox, top: seatTop - stride.stand * 1.6 }
        : null,
    guide:
      stride.rise > 0 && stride.rise < 1
        ? 0.4
        : stride.rise === 0
          ? 0.3 * returning
          : 0,
    crossed: 1 - THREE.MathUtils.smoothstep(stride.rise, 0, 0.22),
  });
  skirt.settle(bodyAt(seated));
  skirt.remember(bodyAt(seated));
  let clock = 0;

  dangle.settle();

  const springs = {
    lean: spring(0.75, 0.7),
    headLean: spring(0.55, 0.65),
    pitch: spring(0.6, 0.8),
    steer: spring(1.5, 0.55),
    dip: spring(1.3, 0.6),
    tv: spring(0.55, 0.9),
    nod: spring(0.9, 0.7),
    foot: spring(1.6, 0.35),
    taps: [spring(5, 0.7), spring(5, 0.7)],
    pulls: [spring(4, 0.7), spring(4, 0.7)],
  };
  let swingPhase = 0;
  let leg = 0;

  function advance(t, dt) {
    const busy = Math.max(0, wander(t * 0.21, 1) * 1.6);
    const lean = springs.lean.step(wander(t * 0.34, 2) * (0.7 + busy), dt);
    springs.headLean.step(lean, dt);
    springs.pitch.step(wander(t * 0.27, 3) + busy * 0.5, dt);
    springs.steer.step(wander(t * 0.9, 4) * (0.35 + busy * 1.3), dt);
    springs.dip.step(wander(t * 0.75, 5) * (0.5 + busy), dt);
    const tv = springs.tv.step(moment(t, 19.3, 8.2, 2.9), dt);
    springs.nod.step(wander(t * 0.5, 6) - tv * 0.4, dt);
    swingPhase += dt * (3.3 + wander(t * 0.4, 7) * 1.4);
    leg =
      Math.sin(swingPhase) *
      THREE.MathUtils.clamp(0.25 + wander(t * 0.17, 8) * 1.8, 0, 1);
    springs.foot.step(leg, dt);
    [0, 1].forEach((i) => {
      springs.taps[i].step(
        wander(t * 3.4, 10 + i) > 0.22 - busy * 0.2 ? 1 : 0,
        dt,
      );
      springs.pulls[i].step(
        wander(t * 1.9, 14 + i) > 0.38 - busy * 0.2 ? 1 : 0,
        dt,
      );
    });
  }

  function pose(t) {
    gait.bones.forEach((b, i) => b.quaternion.copy(resting[i]));
    for (const m of moving) m.bone.quaternion.copy(m.rest);
    body.position.set(0, seatedHeight, 0);
    gamepad.position.copy(padRest.position);
    gamepad.quaternion.copy(padRest.quaternion);
    root.updateMatrixWorld(true);
    const side = X.clone().applyQuaternion(root.quaternion);
    const front = Z.clone().applyQuaternion(root.quaternion);
    const breath = Math.sin(t * 1.55 + 0.45 * Math.sin(t * 1.55));

    const lean = springs.lean.value;
    const level = springs.headLean.value;
    turn(bone("Spine"), front, deg(1.5) * lean);
    turn(bone("Spine"), side, deg(1.6) * springs.pitch.value);
    turn(bone("Spine1"), front, deg(1.3) * lean);
    turn(bone("Spine1"), Y, deg(1.8) * level);
    turn(bone("Spine2"), front, deg(1.1) * lean);
    turn(
      bone("Spine2"),
      side,
      deg(-0.9) * breath + deg(1.1) * springs.pitch.value,
    );
    const tv = springs.tv.value;
    const towardTv = THREE.MathUtils.clamp(
      deg(-96) - root.rotation.y,
      deg(-46),
      deg(46),
    );
    turn(bone("Neck"), front, deg(-1.5) * level);
    turn(
      bone("Neck"),
      Y,
      towardTv * 0.36 * tv + deg(1.8) * wander(t * 0.31, 20),
    );
    turn(bone("Neck"), side, deg(1.4) * springs.nod.value - deg(5) * tv);
    turn(
      bone("Head"),
      front,
      deg(-1.9) * level + deg(3.6) * wander(t * 0.23, 21),
    );
    turn(
      bone("Head"),
      Y,
      towardTv * 0.56 * tv + deg(4.2) * wander(t * 0.37, 22) * (1 - tv),
    );
    turn(
      bone("Head"),
      side,
      deg(2.4) * springs.nod.value + deg(0.7) * breath - deg(6) * tv,
    );

    gamepad.updateWorldMatrix(true, false);
    const held = gamepad.getWorldQuaternion(new THREE.Quaternion());
    const centre = worldOf(gamepad);
    centre.y += 0.11 * springs.dip.value + 0.025 * breath;
    centre.addScaledVector(side, 0.09 * springs.steer.value);
    const tilt = new THREE.Quaternion()
      .setFromAxisAngle(front, deg(-6.5) * springs.steer.value)
      .multiply(
        new THREE.Quaternion().setFromAxisAngle(
          side,
          deg(4) * springs.dip.value + deg(3) * tv,
        ),
      );
    const turned = tilt.multiply(held);
    gamepad.position.copy(gamepad.parent.worldToLocal(centre.clone()));
    gamepad.quaternion.copy(
      gamepad.parent
        .getWorldQuaternion(new THREE.Quaternion())
        .invert()
        .multiply(turned),
    );
    gamepad.updateWorldMatrix(false, true);

    grips.forEach((grip, i) => {
      const wrist = gamepad.localToWorld(grip.at.clone());
      const elbow = grip.pole
        .clone()
        .add(vec(0.18 * wander(t * 0.4, 30 + i), 0, 0))
        .applyQuaternion(root.quaternion);
      reach(grip.arm, grip.fore, grip.hand, wrist, elbow);
      const wanted = turned.clone().multiply(grip.turn);
      turnBy(
        grip.hand,
        wanted.multiply(
          grip.hand.getWorldQuaternion(new THREE.Quaternion()).invert(),
        ),
      );
      turn(
        grip.thumb,
        grip.lift.clone().applyQuaternion(turned),
        deg(15) *
          springs.taps[i].value *
          (1 - tv) *
          Math.max(0, 1 - stride.rise * 8),
      );
      turn(
        grip.index,
        grip.pull.clone().applyQuaternion(turned),
        deg(8) * springs.pulls[i].value,
      );
    });

    const foot = springs.foot.value;
    turn(
      bone("RightUpLeg"),
      side,
      deg(0.9) * leg * Math.max(0, 1 - stride.rise * 8),
    );
    turn(
      bone("RightLeg"),
      side,
      deg(5.5) * leg * Math.max(0, 1 - stride.rise * 8),
    );
    turn(
      bone("RightFoot"),
      side,
      deg(9) * foot * Math.max(0, 1 - stride.rise * 8),
    );

    if (stride.rise >= 1) {
      gait.pose(t, stride);
    } else if (stride.rise > 0) {
      rise(
        t,
        stride.rise,
        { position: centre, quaternion: turned },
        stride.sitting,
      );
    }

    const phase = Math.min(
      Math.abs((t % 4.3) - 3.1),
      Math.abs((t % 11.9) - 8.4),
    );
    for (const face of faces)
      face.morphTargetInfluences[0] = Math.max(0, 1 - phase / 0.1);
  }

  const loose = [
    ["Spine", 15],
    ["Spine1", 13],
    ["Spine2", 11],
    ["Neck", 9],
    ["Head", 7.5],
    ...["Left", "Right"].flatMap((side) => [
      [`${side}Arm`, 14],
      [`${side}ForeArm`, 11],
      [`${side}Hand`, 8.5],
    ]),
  ].map(([name, quickness]) => ({ bone: bone(name), quickness, trail: null }));

  let followedAt = 0;
  function followThrough(t) {
    const dt = Math.min(0.05, t - followedAt);
    followedAt = t;
    const amount = THREE.MathUtils.smoothstep(stride.rise, 0.5, 0.68);
    for (const part of loose) {
      if (!part.trail || dt <= 0) part.trail = part.bone.quaternion.clone();
      else
        part.trail.slerp(
          part.bone.quaternion,
          1 - Math.exp(-dt * part.quickness),
        );
      if (amount > 0) part.bone.quaternion.slerp(part.trail, amount);
    }
  }

  function leaveOnSeat() {
    if (stride.rise < 0.5) return;
    gamepad.parent.updateWorldMatrix(true, false);
    seatHome.updateWorldMatrix(true, false);
    gamepad.position.copy(
      gamepad.parent.worldToLocal(
        seatHome.localToWorld(padSeat.position.clone()),
      ),
    );
    const wanted = seatHome
      .getWorldQuaternion(new THREE.Quaternion())
      .multiply(padSeat.quaternion);
    gamepad.quaternion.copy(
      gamepad.parent
        .getWorldQuaternion(new THREE.Quaternion())
        .invert()
        .multiply(wanted),
    );
    gamepad.updateWorldMatrix(false, true);
  }

  const TICK = 1 / 60;
  let settledStand = 0;
  let before = -1;
  function update(t) {
    const frozen = t === before;
    before = t;
    clock = Math.max(clock, t - 0.05);
    let ticks = 0;
    while (clock + TICK <= t) {
      clock += TICK;
      advance(clock, TICK);
      ticks++;
    }
    pose(t);
    followThrough(t);
    leaveOnSeat();
    if (frozen && Math.abs(stride.stand - settledStand) > 0.01) {
      skirt.settle(bodyAt(joints()));
      dangle.settle();
      settledStand = stride.stand;
    }
    if (ticks) {
      settledStand = stride.stand;
      if (stride.rise > 0) returning = 1;
      const cloth = bodyAt(joints());
      for (let i = 0; i < ticks; i++) {
        if (stride.rise === 0)
          returning = returning < 0.02 ? 0 : returning * 0.95;
        skirt.step(cloth);
        dangle.step();
      }
    } else {
      dangle.apply();
    }
    skirt.apply();
  }

  return {
    root,
    seatHome,
    update,
    stride: (next) => Object.assign(stride, next),
    walking: { stride: gait.stride, speed: gait.speed },
    yaw: deg(YAW),
  };
}
