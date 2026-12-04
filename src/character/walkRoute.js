import * as THREE from "three";
import { STAND_FORWARD } from "./sitStand.js";

const RAMP = 0.16;
const ARRIVED_FACING = 38;

const { smoothstep, clamp, lerp, degToRad } = THREE.MathUtils;

function travelled(p) {
  const top = 1 / (1 - RAMP);
  if (p < RAMP) return (top * p * p) / (2 * RAMP);
  if (p > 1 - RAMP) return 1 - (top * (1 - p) ** 2) / (2 * RAMP);
  return top * (p - RAMP / 2);
}

export function walkPath(walked, home, homeYaw, destination) {
  const feetX = home + Math.sin(homeYaw) * STAND_FORWARD;
  const feetZ = Math.cos(homeYaw) * STAND_FORWARD;
  return {
    x: lerp(feetX, destination.x, walked),
    z:
      lerp(feetZ, destination.z, walked) +
      1.15 * Math.sin(Math.PI * clamp(walked / 0.55, 0, 1)),
  };
}

export function createWalkRoute(destination) {
  const lengths = [2.2, 3, 1.1];
  const end = lengths.length;
  let target = 0;
  let at = 0;
  let phase = 0;
  let yaw = null;
  let lastX = null;
  let sitting = 0;
  let thinking = 0;

  return {
    go: (there) => (target = there ? end : 0),
    get progress() {
      return smoothstep(at, 0.7, 2.5);
    },
    get arrived() {
      return at > 2.2;
    },
    get away() {
      return at > 0;
    },
    get moving() {
      return at !== target;
    },
    update({ dt, still, home, homeYaw, walking }) {
      lengths[1] = (destination.x - home) / (walking.speed * (1 - RAMP)) + 0.1;
      const direction = Math.sign(target - at);
      if (still) at = target;
      else if (direction) {
        const segment = clamp(
          direction > 0 ? Math.floor(at) : Math.ceil(at) - 1,
          0,
          end - 1,
        );
        at =
          direction > 0
            ? Math.min(target, at + dt / lengths[segment])
            : Math.max(target, at - dt / lengths[segment]);
      }
      if (direction)
        sitting =
          still || at === end || at === 0
            ? Number(direction < 0)
            : sitting +
              (Number(direction < 0) - sitting) * (1 - Math.exp(-dt * 10));
      if (at < 2) thinking = 0;
      else if (still) thinking = 3;
      else if (at > 2.12 && target === end) thinking += dt;
      const rise = clamp(at, 0, 1);
      const stand = smoothstep(rise, 0.62, 0.9);
      const p = clamp(at - 1, 0, 1);
      const walked = travelled(p);
      const shifted = smoothstep(p, 0, 0.35);
      const feetX = home + Math.sin(homeYaw) * STAND_FORWARD;
      const feetZ = Math.cos(homeYaw) * STAND_FORWARD;
      const { x, z } = walkPath(walked, home, homeYaw, destination);
      const striding = !still && direction !== 0 && at > 1 && at < 2;
      const walk = striding ? smoothstep(Math.min(p, 1 - p), 0, RAMP) : 0;
      if (lastX !== null && p > 0)
        phase += Math.abs(x - lastX) / walking.stride;
      lastX = x;
      const heading = Math.atan2(
        (destination.x - feetX) * direction,
        (destination.z - feetZ) * direction,
      );
      let wanted = homeYaw;
      if (direction !== 0 && at > (direction > 0 ? 0.98 : 1.14) && at < 2.02)
        wanted = heading;
      else if (at >= 2) wanted = degToRad(ARRIVED_FACING);
      yaw =
        yaw === null || still || at === 0
          ? wanted
          : yaw + (wanted - yaw) * (1 - Math.exp(-dt * 8));
      const offset = STAND_FORWARD * (1 - shifted);
      return {
        x: x - Math.sin(yaw) * offset,
        z: z - Math.cos(yaw) * offset,
        yaw,
        rise,
        sitting,
        stand,
        walk,
        phase,
        offset,
        look: smoothstep(at, 2.12, 3),
        thinking,
      };
    },
  };
}
