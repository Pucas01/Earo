function lattice(i, seed) {
  const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function smooth(t, seed) {
  const i = Math.floor(t);
  const f = t - i;
  const k = f * f * (3 - 2 * f);
  return lattice(i, seed) * (1 - k) + lattice(i + 1, seed) * k;
}

export function wander(t, seed) {
  return (
    (smooth(t, seed) -
      smooth(0, seed) +
      0.5 * (smooth(t * 2.17, seed + 9) - smooth(0, seed + 9))) /
    1.5
  );
}

export function spring(frequency, damping) {
  const w = frequency * Math.PI * 2;
  let velocity = 0;
  const state = {
    value: 0,
    step(target, dt) {
      velocity +=
        (w * w * (target - state.value) - 2 * damping * w * velocity) * dt;
      state.value += velocity * dt;
      return state.value;
    },
  };
  return state;
}
