import * as THREE from "three";
import { aim, basis, reach, turnBy, vec, worldOf } from "./boneMath.js";

const CELL = 0.002;
const HALF_WIDTH = 0.135;
const HALF_HEIGHT = 0.075;
const FINGERS = ["Index", "Middle", "Ring", "Pinky", "Thumb"];

const REST = {
  Index: [0.09, 0.036, -0.031],
  Middle: [0.07, 0.012, -0.015],
  Ring: [0.08, -0.006, -0.015],
  Pinky: [0.09, -0.023, -0.017],
  Thumb: [0.115, 0.034, 0.036],
};
const WEIGHT = { Index: 1.2, Middle: 1, Ring: 0.7, Pinky: 0.6, Thumb: 1.8 };
const RADIUS = {
  Index: 0.0058,
  Middle: 0.0058,
  Ring: 0.0056,
  Pinky: 0.0052,
  Thumb: 0.007,
};
const PALM_RADIUS = 0.0085;
const WRIST = [0.148, -0.043, -0.027];
const SEARCH_STEPS = 9000;

const FINGER_RANGE = {
  spread: [-9, 9, 0],
  knuckle: [-8, 24, 7],
  bend: [6, 24, 13],
};
const THUMB_RANGE = {
  spread: [-45, 45, 0],
  knuckle: [-35, 40, 4],
  bend: [0, 30, 12],
};

export function measurePad(mesh) {
  mesh.updateMatrix();
  const solid = new THREE.Mesh(
    mesh.geometry.clone().applyMatrix4(mesh.matrix),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
  );
  const columns = Math.ceil((HALF_WIDTH * 2) / CELL) + 1;
  const rows = Math.ceil((HALF_HEIGHT * 2) / CELL) + 1;
  const ray = new THREE.Raycaster();
  const cells = new Array(columns * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      ray.set(
        vec(c * CELL - HALF_WIDTH, r * CELL - HALF_HEIGHT, -1),
        vec(0, 0, 1),
      );
      const hits = ray.intersectObject(solid);
      if (hits.length)
        cells[r * columns + c] = [
          hits[0].point.z,
          hits[hits.length - 1].point.z,
        ];
    }
  }
  return (point, radius) => {
    const c = Math.round((point.x + HALF_WIDTH) / CELL);
    const r = Math.round((point.y + HALF_HEIGHT) / CELL);
    if (c < 0 || r < 0 || c >= columns || r >= rows) return 0;
    const span = cells[r * columns + c];
    if (!span) return 0;
    return Math.max(
      0,
      Math.min(point.z + radius - span[0], span[1] - point.z + radius),
    );
  };
}

function randomFrom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function holdPad({ side, bone, pad, depth, edge }) {
  const arm = bone(`${side}Arm`);
  const fore = bone(`${side}ForeArm`);
  const hand = bone(`${side}Hand`);
  pad.updateWorldMatrix(true, false);
  const orientation = pad.getWorldQuaternion(new THREE.Quaternion());
  const toPad = (p) => pad.worldToLocal(p.clone());
  const mirror = ([x, y, z]) => vec(x * edge, y, z);

  const handFrame = () =>
    basis(
      worldOf(bone(`${side}HandMiddle1`)).sub(worldOf(hand)),
      worldOf(bone(`${side}HandIndex1`)).sub(
        worldOf(bone(`${side}HandPinky1`)),
      ),
    );
  const measured = handFrame()
    .premultiply(orientation.clone().invert())
    .invert();
  const wristNow = toPad(worldOf(hand));
  const inHand = (p) => toPad(p).sub(wristNow).applyQuaternion(measured);
  const palm = vec(0, 0, -edge);
  const fingers = FINGERS.map((name) => {
    const joints = [1, 2, 3].map((i) => bone(`${side}Hand${name}${i}`));
    joints.push(joints[2].getObjectByName(`${side}${name}Tip`));
    const places = joints.map((j) => inHand(worldOf(j)));
    return {
      name,
      joints,
      root: places[0],
      segments: [1, 2, 3].map((i) => places[i].clone().sub(places[i - 1])),
    };
  });

  const flexed = (segment, spread, flex) => {
    const turned = segment.clone().applyAxisAngle(palm, spread);
    const axis = turned.clone().cross(palm).normalize();
    return turned.applyAxisAngle(axis, flex);
  };

  const start = basis(mirror([-0.82, 0.56, 0.04]), mirror([0.5, 0.86, 0.1]));
  const limits = [
    ...[0, 1, 2].map(() => [-0.045, 0.045, 0]),
    ...[0, 1, 2].map(() => [-34, 34, 0]),
    ...fingers.flatMap((f) => {
      const range = f.name === "Thumb" ? THUMB_RANGE : FINGER_RANGE;
      return [range.spread, range.knuckle, range.bend];
    }),
  ];
  const rad = THREE.MathUtils.degToRad;

  function build(values) {
    const wrist = mirror(WRIST).add(vec(values[0], values[1], values[2]));
    const turn = new THREE.Quaternion()
      .setFromEuler(
        new THREE.Euler(rad(values[3]), rad(values[4]), rad(values[5])),
      )
      .multiply(start);
    const place = (p) => p.clone().applyQuaternion(turn).add(wrist);
    const chains = fingers.map((f, n) => {
      const [spread, knuckle, bend] = values
        .slice(6 + n * 3, 9 + n * 3)
        .map(rad);
      const flex = [knuckle, knuckle + bend, knuckle + bend * 1.7];
      const directions = f.segments.map((s, i) => flexed(s, spread, flex[i]));
      const points = [f.root.clone()];
      directions.forEach((d, i) => points.push(points[i].clone().add(d)));
      return { directions, points: points.map(place) };
    });
    return { wrist, turn, chains };
  }

  function cost(values) {
    const { wrist, chains } = build(values);
    let total = 0;
    let sunk = 0;
    chains.forEach((chain, n) => {
      const { name } = fingers[n];
      const miss = chain.points[3].clone().sub(mirror(REST[name]));
      const inward = name === "Thumb" ? 2.5 : 0.1;
      total +=
        WEIGHT[name] *
        ((miss.x / 0.008) ** 2 * inward +
          (miss.y / 0.007) ** 2 +
          (miss.z / 0.008) ** 2);
      for (let i = 0; i < 3; i++) {
        for (const t of [0.34, 0.67, 1])
          sunk +=
            depth(
              chain.points[i].clone().lerp(chain.points[i + 1], t),
              RADIUS[name],
            ) ** 2;
      }
      if (name !== "Thumb") {
        for (const t of [0.4, 0.7, 1])
          sunk +=
            depth(wrist.clone().lerp(chain.points[0], t), PALM_RADIUS) ** 2;
      }
    });
    total += sunk / 0.0016 ** 2;
    limits.forEach(
      ([low, high, relaxed], i) =>
        (total +=
          (i < 3 ? 0.1 : 1.2) * ((values[i] - relaxed) / (high - low)) ** 2),
    );
    for (let n = 1; n < 3; n++)
      total += 3 * ((values[8 + n * 3] - values[11 + n * 3]) / 80) ** 2;
    return total;
  }

  const random = randomFrom(7);
  let best = limits.map(([, , relaxed]) => relaxed);
  let bestCost = cost(best);
  for (let step = 0; step < SEARCH_STEPS; step++) {
    const scale = 0.22 * (1 - step / SEARCH_STEPS) + 0.008;
    const trial = best.slice();
    const changes = 1 + Math.floor(random() * 3);
    for (let k = 0; k < changes; k++) {
      const i = Math.floor(random() * trial.length);
      const [low, high] = limits[i];
      trial[i] = THREE.MathUtils.clamp(
        trial[i] + (random() * 2 - 1) * (high - low) * scale,
        low,
        high,
      );
    }
    const value = cost(trial);
    if (value < bestCost) {
      best = trial;
      bestCost = value;
    }
  }

  const solved = build(best);
  const toWorld = solved.wrist.clone().applyMatrix4(pad.matrixWorld);
  reach(arm, fore, hand, toWorld, vec(-edge, -0.9, -0.3));
  const wanted = orientation.clone().multiply(solved.turn);
  turnBy(hand, wanted.clone().multiply(handFrame().invert()));
  fingers.forEach((f, n) => {
    solved.chains[n].directions.forEach((d, i) =>
      aim(f.joints[i], f.joints[i + 1], d.clone().applyQuaternion(wanted)),
    );
  });
  return Object.fromEntries(
    fingers.map((f) => [
      f.name,
      +(
        toPad(worldOf(f.joints[3])).distanceTo(mirror(REST[f.name])) * 1000
      ).toFixed(1),
    ]),
  );
}
