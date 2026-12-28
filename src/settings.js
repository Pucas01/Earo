const KEY = "earo-settings";
const defaults = { volume: 1, quality: "high", renderer: "webgpu" };
const listeners = new Set();

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    const volume = Number(saved?.volume);
    return {
      volume: Number.isFinite(volume)
        ? Math.min(1, Math.max(0, volume))
        : defaults.volume,
      quality: saved?.quality === "low" ? "low" : defaults.quality,
      renderer: saved?.renderer === "webgl" ? "webgl" : defaults.renderer,
    };
  } catch {
    return { ...defaults };
  }
}

const state = read();

export const settings = state;

export function change(patch) {
  Object.assign(state, patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
  listeners.forEach((listener) => listener(state));
}

export function onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
