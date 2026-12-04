import * as THREE from "three";
import { basis, vec } from "./boneMath.js";

const PANELS = ["FrC", "FrL", "SdL", "BkL", "BkC", "BkR", "SdR", "FrR"];
const FOLLOW = [
  [0.5, 0.5],
  [1, 0],
  [0.62, 0],
  [0, 0],
  [0, 0],
  [0, 0],
  [0, 0.62],
  [0, 1],
];
const SWEEP = [0, 0, 18, 0, 0, 0, 18, 0];
const OUTWARD = [0, 5, 12, 10, 0, -10, -12, -5];
const MEMORY = [0, 0.09, 0.06, 0.04];
const REAR = [
  [0, -0.98, -0.2],
  [0, -0.82, 0.57],
  [0, -0.04, 1],
];
const SIDE = [
  [0.34, -0.94, -0.04],
  [0.22, -0.82, 0.54],
  [0.04, -0.05, 1],
];
const mirrored = (path) =>
  path.map(([out, down, forward]) => [-out, down, forward]);
const TUCKS = new Map([
  [2, SIDE],
  [3, REAR],
  [4, REAR],
  [5, REAR],
  [6, mirrored(SIDE)],
]);
const POINTS = 4;
const STEP = 1 / 60;
const GRAVITY = 12;
const DAMPING = 0.72;
const ITERATIONS = 10;
const FASTEST = 0.11;
const THIGH = [0.52, 0.36];
const PELVIS = 0.44;
const CLOTH = 0.05;

export function createSkirt(root, bone) {
  let seatedHard = true;
  let hipsBefore = null;
  const local = (object) =>
    root.worldToLocal(object.getWorldPosition(new THREE.Vector3()));
  const hips = bone("Hips");
  const origin = local(hips);
  const chains = PANELS.map((panel) =>
    Array.from({ length: POINTS }, (_, i) => bone(`Skirt${panel}_${i}`)),
  );
  const rest = chains.map((chain) => chain.map((b) => local(b).sub(origin)));
  const restTurn = chains.map((chain) =>
    chain.map((b) => b.getWorldQuaternion(new THREE.Quaternion())),
  );
  const next = (c) => (c + 1) % PANELS.length;
  const previous = (c) => (c + PANELS.length - 1) % PANELS.length;

  const points = rest.map((chain) => chain.map((p) => p.clone().add(origin)));
  const last = points.map((chain) => chain.map((p) => p.clone()));

  const links = [];
  const link = (a, b, shortest, longest, stiffness) => {
    const length = rest[a[0]][a[1]].distanceTo(rest[b[0]][b[1]]);
    links.push({
      a,
      b,
      min: length * shortest,
      max: length * longest,
      stiffness,
    });
  };
  for (let c = 0; c < PANELS.length; c++) {
    for (let i = 1; i < POINTS; i++) {
      link([c, i - 1], [c, i], 1, 1, 1);
      link([c, i], [next(c), i], 0.82, 1.12, 0.7);
      link([c, i - 1], [next(c), i], 0.85, 1.14, 0.25);
      link([next(c), i - 1], [c, i], 0.85, 1.14, 0.25);
      if (i > 1) link([c, i - 2], [c, i], 0.9, 1, 0.3);
    }
  }

  function shape(body) {
    return rest.map((chain, c) => {
      const swing = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          THREE.MathUtils.degToRad(SWEEP[c] * body.sit),
          0,
          THREE.MathUtils.degToRad(OUTWARD[c] * body.sit),
        ),
      );
      body.thighs.forEach(([hip, knee], leg) => {
        const turned = new THREE.Quaternion().setFromUnitVectors(
          body.standing[leg],
          knee.clone().sub(hip).normalize(),
        );
        swing.premultiply(new THREE.Quaternion().slerp(turned, FOLLOW[c][leg]));
      });
      const waist = chain[0].clone().add(body.hips);
      const hanging = chain.map((p) =>
        p.clone().sub(chain[0]).applyQuaternion(swing).add(waist),
      );
      if (!TUCKS.has(c) || body.sit <= 0) return hanging;
      const path = [waist];
      for (let i = 1; i < chain.length; i++) {
        const [out, down, forward] = TUCKS.get(c)[i - 1];
        const point = vec(out, down, forward)
          .normalize()
          .multiplyScalar(chain[i].distanceTo(chain[i - 1]))
          .add(path[i - 1]);
        if (body.seat) point.y = Math.max(point.y, body.seat.top + CLOTH);
        path.push(point);
      }
      return hanging.map((p, i) => p.lerp(path[i], body.sit));
    });
  }

  function pushFromCapsule(p, a, b, radiusA, radiusB, onTop) {
    const axis = b.clone().sub(a);
    const t = THREE.MathUtils.clamp(
      p.clone().sub(a).dot(axis) / axis.lengthSq(),
      0,
      1,
    );
    const centre = a.clone().addScaledVector(axis, t);
    const radius = THREE.MathUtils.lerp(radiusA, radiusB, t) + CLOTH;
    const out = p.clone().sub(centre);
    const distance = out.length();
    if (distance >= radius) return null;
    if (onTop && out.y < -radius * 0.5) out.y *= -1;
    return centre.addScaledVector(out.normalize(), radius).sub(p);
  }

  function collide(p, body, onTop) {
    const push = vec(0, 0, 0);
    const probe = p.clone();
    for (const [a, b] of body.thighs) {
      const d = pushFromCapsule(probe, a, b, ...THIGH, onTop);
      if (d) {
        probe.add(d);
        push.add(d);
      }
    }
    const pelvis = pushFromCapsule(
      probe,
      body.pelvis[0],
      body.pelvis[1],
      PELVIS,
      PELVIS,
      false,
    );
    if (pelvis) {
      probe.add(pelvis);
      push.add(pelvis);
    }
    const { seat } = body;
    if (
      seat &&
      Math.abs(probe.x - seat.x) < seat.halfWidth &&
      Math.abs(probe.z - seat.z) < seat.halfDepth &&
      probe.y < seat.top + CLOTH
    ) {
      push.y += seat.top + CLOTH - probe.y;
    }
    return push;
  }

  const tuckedAway = (c) => seatedHard && TUCKS.has(c);
  const held = (c, i) => i === 0 || tuckedAway(c);

  let correction = null;

  function remember(body) {
    const ideal = shape(body);
    correction = points.map((chain, c) =>
      chain.map((p, i) => p.clone().sub(ideal[c][i])),
    );
  }

  function steer(body) {
    const wanted = shape(body);
    for (let c = 0; c < PANELS.length; c++) {
      for (let i = 1; i < POINTS; i++) {
        const target = wanted[c][i];
        if (correction) target.addScaledVector(correction[c][i], body.crossed);
        if (!TUCKS.has(c))
          target.add(collide(target, body, FOLLOW[c][0] + FOLLOW[c][1] > 0));
        points[c][i].lerp(target, body.guide);
        last[c][i].lerp(target, body.guide);
      }
    }
  }

  function step(body) {
    seatedHard = body.sit > 0.97;
    const moving = body.moving ?? 0;
    if (hipsBefore) {
      const carried = body.hips.clone().sub(hipsBefore);
      for (let c = 0; c < PANELS.length; c++) {
        for (let i = 1; i < POINTS; i++) {
          points[c][i].add(carried);
          last[c][i].add(carried);
        }
      }
    }
    hipsBefore = body.hips.clone();
    const goal = shape(body);
    for (let c = 0; c < PANELS.length; c++) {
      points[c][0].copy(rest[c][0]).add(body.hips);
      for (let i = 1; i < POINTS; i++) {
        const p = points[c][i];
        if (tuckedAway(c)) {
          p.copy(goal[c][i]);
          last[c][i].copy(p);
          continue;
        }
        const velocity = p
          .clone()
          .sub(last[c][i])
          .multiplyScalar(DAMPING * (1 - 0.35 * moving))
          .clampLength(0, FASTEST);
        last[c][i].copy(p);
        p.add(velocity);
        p.y -= GRAVITY * STEP * STEP;
        const pull = TUCKS.has(c)
          ? Math.max(MEMORY[i], 0.35 * body.sit)
          : MEMORY[i];
        p.lerp(goal[c][i], Math.min(0.5, pull * (1 + 3.5 * moving)));
      }
    }
    for (let n = 0; n < ITERATIONS; n++) {
      for (const l of links) {
        const a = points[l.a[0]][l.a[1]];
        const b = points[l.b[0]][l.b[1]];
        const delta = b.clone().sub(a);
        const length = delta.length();
        const wanted = THREE.MathUtils.clamp(length, l.min, l.max);
        if (length === wanted || length === 0) continue;
        delta.multiplyScalar(((length - wanted) / length) * l.stiffness);
        const heldA = held(...l.a);
        const heldB = held(...l.b);
        if (!heldA) a.addScaledVector(delta, heldB ? 1 : 0.5);
        if (!heldB) b.addScaledVector(delta, heldA ? -1 : -0.5);
      }
      for (let c = 0; c < PANELS.length; c++) {
        for (let i = 1; i < POINTS && !tuckedAway(c); i++) {
          const p = points[c][i];
          const onTop = FOLLOW[c][0] + FOLLOW[c][1] > 0;
          p.add(collide(p, body, onTop));
          for (const other of [points[next(c)][i], points[c][i - 1]]) {
            const push = collide(
              p.clone().lerp(other, 0.5),
              body,
              onTop,
            ).multiplyScalar(0.7);
            p.add(push);
            if (
              other !== points[c][0] &&
              !(other === points[next(c)][i] && tuckedAway(next(c)))
            )
              other.add(push);
          }
        }
      }
    }
    if (body.guide > 0) steer(body);
  }

  const frame = (grid, c, i) => {
    const level = Math.min(i + 1, POINTS - 1);
    return basis(
      grid[c][i + 1].clone().sub(grid[c][i]),
      grid[next(c)][level].clone().sub(grid[previous(c)][level]),
    );
  };

  function apply() {
    const rootTurn = root.getWorldQuaternion(new THREE.Quaternion());
    for (let c = 0; c < PANELS.length; c++) {
      for (let i = 0; i < POINTS - 1; i++) {
        const b = chains[c][i];
        const swing = frame(points, c, i).multiply(frame(rest, c, i).invert());
        const parentTurn = b.parent.getWorldQuaternion(new THREE.Quaternion());
        b.quaternion.copy(
          parentTurn
            .invert()
            .multiply(rootTurn)
            .multiply(swing)
            .multiply(restTurn[c][i]),
        );
        b.position.copy(
          b.parent.worldToLocal(root.localToWorld(points[c][i].clone())),
        );
        b.updateWorldMatrix(false, false);
      }
    }
  }

  function settle(body) {
    hipsBefore = null;
    shape(body).forEach((chain, c) =>
      chain.forEach((p, i) => {
        points[c][i].copy(p);
        last[c][i].copy(p);
      }),
    );
    for (let i = 0; i < 240; i++) step(body);
    apply();
  }

  return { step, apply, settle, remember, local, points };
}
