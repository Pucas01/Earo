function evalCurve(curve, frame, fallback) {
  if (!curve) return fallback;
  if (curve.length === 1) return curve[0];
  if (frame <= curve[0][0]) return curve[0][1];
  const last = curve[curve.length - 1];
  if (frame >= last[0]) return last[1];
  let low = 0;
  let high = curve.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (curve[mid][0] <= frame) low = mid;
    else high = mid;
  }
  const a = curve[low];
  const b = curve[high];
  const span = b[0] - a[0];
  const t = (frame - a[0]) / span;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * a[1] +
    (t3 - 2 * t2 + t) * span * a[2] +
    (-2 * t3 + 3 * t2) * b[1] +
    (t3 - t2) * span * b[2]
  );
}

function layerTransform(layer, frame) {
  const v = layer.video;
  return {
    ax: evalCurve(v.ax, frame, 0),
    ay: evalCurve(v.ay, frame, 0),
    px: evalCurve(v.px, frame, 0),
    py: evalCurve(v.py, frame, 0),
    rz: evalCurve(v.rz, frame, 0) * (Math.PI / 180),
    sx: evalCurve(v.sx, frame, 1),
    sy: evalCurve(v.sy, frame, 1),
    op: evalCurve(v.op, frame, 1),
  };
}

function applyChain(ctx, layers, index, frame) {
  const chain = [];
  let cur = index;
  while (cur >= 0) {
    chain.push(layers[cur]);
    cur = layers[cur].parent;
  }
  for (let i = chain.length - 1; i >= 0; i--) {
    const tr = layerTransform(chain[i], frame);
    ctx.translate(tr.px, tr.py);
    ctx.rotate(tr.rz);
    ctx.scale(tr.sx, tr.sy);
    ctx.translate(-tr.ax, -tr.ay);
  }
  return layerTransform(layers[index], frame).op;
}

export async function createTitleOverlay({ base, host, width, height }) {
  const data = await fetch(`${base}tairu/pv703/title.json`).then((r) =>
    r.json(),
  );
  const images = new Map();
  const pending = [];
  for (const layers of data.comps) {
    for (const layer of layers) {
      if (layer.sprite && !images.has(layer.sprite)) {
        const img = new Image();
        img.src = `${base}tairu/pv703/title/${layer.sprite}`;
        images.set(layer.sprite, img);
        pending.push(img.decode().catch(() => {}));
      }
    }
  }
  await Promise.all(pending);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.className = "launch-pv";
  canvas.style.opacity = "1";
  canvas.style.pointerEvents = "none";
  canvas.setAttribute("aria-hidden", "true");
  host?.append(canvas);
  const ctx = canvas.getContext("2d");
  let active = false;

  function drawComp(compIndex, frame, parentAlpha) {
    const layers = data.comps[compIndex];
    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i];
      if ((layer.flags & 1) === 0) continue;
      if (frame < layer.start || frame >= layer.end) continue;
      const localFrame =
        (frame - layer.start) * (layer.scale || 1) + layer.offset;
      ctx.save();
      if (layer.video.matte === 1 && i > 0) {
        const mask = layers[i - 1];
        ctx.save();
        applyChain(ctx, layers, i - 1, frame);
        ctx.beginPath();
        ctx.rect(0, 0, mask.w || 20, mask.h || 20);
        ctx.restore();
        ctx.clip();
      }
      const alpha = parentAlpha * applyChain(ctx, layers, i, frame);
      if (alpha > 0.001) {
        if (layer.type === 3 && layer.comp !== undefined) {
          drawComp(layer.comp, localFrame, alpha);
        } else if (layer.type === 1 && layer.sprite) {
          const img = images.get(layer.sprite);
          if (img?.complete) {
            ctx.globalAlpha = Math.min(Math.max(alpha, 0), 1);
            ctx.globalCompositeOperation =
              layer.video.blend === 5 ? "lighter" : "source-over";
            ctx.drawImage(img, 0, 0, layer.w, layer.h);
          }
        }
      }
      ctx.restore();
    }
  }

  function render(time) {
    const frame = (time - data.startTime) * data.fps;
    if (frame < 0 || frame >= data.duration) {
      if (active) {
        ctx.clearRect(0, 0, width, height);
        active = false;
      }
      return;
    }
    active = true;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.scale(width / data.width, height / data.height);
    drawComp(data.root, frame, 1);
    ctx.restore();
  }

  function dispose() {
    canvas.remove();
  }

  return { render, dispose };
}
