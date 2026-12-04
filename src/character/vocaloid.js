import * as THREE from "three";
import { createDynamicBones } from "./dynamicBones.js";
import { createWalkCycle } from "./walkCycle.js";
import { HAND_SCALE, loadToonModel } from "./toonModel.js";
import { wander } from "./motion.js";
import { turn, vec } from "./boneMath.js";
import { createSkirt } from "./skirt.js";

const TICK = 1 / 60;
const { degToRad: deg } = THREE.MathUtils;

export async function loadVocaloid(base, name, seed) {
  const { root, body, scene, faces, bone, solid } = await loadToonModel(
    base,
    name,
  );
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
  const hanging = joints().legs.map(([hip, knee]) =>
    knee.clone().sub(hip).normalize(),
  );
  const gait = createWalkCycle({ root, body, bone });
  for (const side of ["Left", "Right"])
    bone(`${side}Hand`).scale.multiplyScalar(HAND_SCALE);

  const cloth = () => {
    const now = joints();
    return {
      hips: now.hips,
      standing: hanging,
      thighs: now.legs,
      pelvis: [now.hips, now.hips.clone().lerp(now.waist, 0.5)],
      sit: 0,
      moving: 0,
      seat: null,
      guide: 0,
      crossed: 0,
    };
  };

  const resting = {
    clip: null,
    seconds: 0,
    amount: 0,
    open: 0,
    round: 0,
    smile: 0,
    turn: 0,
  };

  function shape(key, value) {
    for (const face of faces) {
      const index = face.morphTargetDictionary[key];
      if (index !== undefined) face.morphTargetInfluences[index] = value;
    }
  }

  function pose(t, cue) {
    gait.stand(t + seed, 0);
    if (cue.clip) gait.act(cue.clip, cue.seconds, cue.amount);
    const up = vec(0, 1, 0);
    turn(bone("Neck"), up, deg(cue.turn * 0.4));
    turn(bone("Head"), up, deg(cue.turn * 0.6 + 3 * wander(t * 0.27, seed)));
    const blink = Math.min(
      Math.abs(((t + seed * 1.7) % 4.9) - 2.2),
      Math.abs(((t + seed) % 13.1) - 9.6),
    );
    shape("blink", Math.max(0, 1 - blink / 0.1));
    shape("open", cue.open);
    shape("round", cue.round);
    shape("smile", cue.smile);
  }

  let clock = null;
  function settle() {
    root.updateWorldMatrix(true, true);
    pose(0, resting);
    skirt.settle(cloth());
    dangle.settle();
    clock = null;
  }

  function update(t, cue) {
    pose(t, cue);
    if (clock === null || t - clock > 0.25) clock = t - TICK;
    let ticks = 0;
    while (clock + TICK <= t) {
      clock += TICK;
      ticks++;
    }
    if (ticks) {
      const now = cloth();
      for (let i = 0; i < ticks; i++) {
        skirt.step(now);
        dangle.step();
      }
    } else {
      dangle.apply();
    }
    skirt.apply();
  }

  function show(amount) {
    solid.value = amount;
    root.visible = amount > 0;
  }

  return { root, settle, update, show };
}
