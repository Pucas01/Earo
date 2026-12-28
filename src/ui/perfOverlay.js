const HISTORY = 240;
const REFRESH_MS = 250;
const MISSED = 1.5;
const GRAPH = { width: 240, height: 48 };

const mean = (list) => list.reduce((sum, v) => sum + v, 0) / (list.length || 1);
const megabytes = (bytes) => `${(bytes / 1048576).toFixed(0)} MB`;
const count = (n) => n.toLocaleString("en-US");

export function createPerfOverlay({ canvas, stats }) {
  const panel = document.createElement("div");
  panel.setAttribute("role", "status");
  panel.setAttribute("aria-live", "off");
  panel.style.cssText =
    "position:fixed;left:12px;top:12px;z-index:1000;padding:10px 12px;" +
    "background:rgba(8,20,30,0.86);color:#f2f7fa;border-radius:6px;" +
    "font:12px/1.5 ui-monospace,monospace;pointer-events:none;white-space:pre";
  const text = document.createElement("div");
  const graph = document.createElement("canvas");
  graph.width = GRAPH.width;
  graph.height = GRAPH.height;
  graph.style.cssText = "display:block;margin-top:6px";
  panel.append(text, graph);
  const context = graph.getContext("2d");

  const frames = [];
  const work = [];
  const renders = [];
  let previous = 0;
  let started = 0;
  let drawing = 0;
  let painted = 0;
  let shown = new URLSearchParams(location.search).has("perf");

  const push = (list, value) => {
    list.push(value);
    if (list.length > HISTORY) list.shift();
  };
  const show = () => {
    if (shown) document.body.append(panel);
    else panel.remove();
    frames.length = work.length = renders.length = 0;
    previous = 0;
  };
  window.addEventListener("keydown", (e) => {
    if (e.key !== "F3") return;
    e.preventDefault();
    shown = !shown;
    show();
  });
  show();

  function paint() {
    const sorted = [...frames].sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1] ?? 0;
    const worst = sorted.slice(Math.floor(sorted.length * 0.99));
    const missed = frames.filter((ms) => ms > median * MISSED).length;
    const info = stats();
    const lines = [
      `renderer   ${info.name}`,
      `fps        ${(1000 / mean(frames)).toFixed(0)}   1% low ${(1000 / mean(worst)).toFixed(0)}`,
      `frame      ${mean(frames).toFixed(2)} ms   worst ${(sorted.at(-1) ?? 0).toFixed(1)} ms`,
      `missed     ${missed} of last ${frames.length}`,
      `cpu total  ${mean(work).toFixed(2)} ms`,
      `cpu render ${mean(renders).toFixed(2)} ms`,
      `draw calls ${count(info.draws)}`,
      info.objects === undefined ? null : `objects    ${count(info.objects)}`,
      `triangles  ${count(Math.round(info.triangles))}`,
      `resolution ${canvas.width}x${canvas.height} @ ${window.devicePixelRatio}x`,
      ...info.extra,
      `gpu        ${info.gpu}`,
    ];
    text.textContent = lines.filter(Boolean).join("\n");

    context.clearRect(0, 0, GRAPH.width, GRAPH.height);
    const top = Math.max(median * 3, 1);
    for (let i = 0; i < frames.length; i++) {
      const height = Math.min(1, frames[i] / top) * GRAPH.height;
      context.fillStyle = frames[i] > median * MISSED ? "#ff8a5c" : "#7fd4ea";
      context.fillRect(i, GRAPH.height - height, 1, height);
    }
  }

  return {
    begin() {
      if (!shown) return;
      started = performance.now();
      if (previous) push(frames, started - previous);
      previous = started;
    },
    beforeRender() {
      if (shown) drawing = performance.now();
    },
    end() {
      if (!shown || !started) return;
      const now = performance.now();
      push(renders, now - drawing);
      push(work, now - started);
      if (now - painted < REFRESH_MS || !frames.length) return;
      painted = now;
      paint();
    },
  };
}

export function stratusStats(renderer) {
  return () => {
    const {
      backend,
      draws,
      objects,
      triangles,
      passes,
      adapter,
      buffers,
      textures,
    } = renderer.statistics();
    return {
      name: `Stratus (${backend})`,
      draws,
      objects,
      triangles,
      extra: [
        `passes     ${passes}`,
        `buffers    ${megabytes(buffers)}`,
        `textures   ${megabytes(textures)}`,
      ],
      gpu: adapter || "not reported",
    };
  };
}
