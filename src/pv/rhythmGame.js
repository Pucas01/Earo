import { settings } from "../settings.js";

const COLORS = ["#22e874", "#ff2e58", "#1e98ff", "#ff54c8", "#ffd838"];
const CORES = ["#b8ffda", "#ffc2d0", "#b8e8ff", "#ffd0f0", "#fff8c0"];
const BORDER = "#1e2444";

const JUDGE_STYLES = {
  COOL: {
    text: "cool",
    effect: 0,
    score: 500,
    life: 1.8,
    clear: 1.0,
    combo: true,
  },
  FINE: {
    text: "fine",
    effect: 1,
    score: 300,
    life: 0.9,
    clear: 0.72,
    combo: true,
  },
  SAFE: {
    text: "safe",
    effect: 2,
    score: 100,
    life: 0,
    clear: 0.35,
    combo: false,
  },
  SAD: { text: "sad", effect: 3, score: 50, life: -3, clear: 0, combo: false },
  WORST: {
    text: "worst",
    effect: 4,
    score: 0,
    life: -6,
    clear: 0,
    combo: false,
  },
};

const JUDGE_WINDOWS = [
  ["COOL", 0.03],
  ["FINE", 0.07],
  ["SAFE", 0.1],
  ["SAD", 0.13],
];
const MISS_AFTER = 0.13;
const PRESS_REACH = 0.16;
const TEXT_LIFT = 20;
const TEXT_EDGE = 440;
const TEXT_EDGE_SHIFT = 32;

const NOTE_SPRITES = [
  "BUTTON_SANKAKU",
  "BUTTON_MARU",
  "BUTTON_BATSU",
  "BUTTON_SHIKAKU",
  "BUTTON_UP",
  "BUTTON_RIGHT",
  "BUTTON_DOWN",
  "BUTTON_LEFT",
  "BUTTON_SANKAKU_LONG",
  "BUTTON_MARU_LONG",
  "BUTTON_BATSU_LONG",
  "BUTTON_SHIKAKU_LONG",
];

const WHITE_SPRITES = [
  "BUTTON_WHT_SANKAKU",
  "BUTTON_WHT_MARU",
  "BUTTON_WHT_BATSU",
  "BUTTON_WHT_SHIKAKU",
  "BUTTON_WHT_ARROW",
  "BUTTON_WHT_ARROW",
  "BUTTON_WHT_ARROW",
  "BUTTON_WHT_ARROW",
  "BUTTON_WHT_SANKAKU",
  "BUTTON_WHT_MARU",
  "BUTTON_WHT_BATSU",
  "BUTTON_WHT_SHIKAKU",
];

const SHADOW_SPRITES = [
  "BUTTON_SDW_SANKAKU",
  "BUTTON_SDW_MARU",
  "BUTTON_SDW_BATSU",
  "BUTTON_SDW_SHIKAKU",
  "BUTTON_SDW_ARROW",
  "BUTTON_SDW_ARROW",
  "BUTTON_SDW_ARROW",
  "BUTTON_SDW_ARROW",
  "BUTTON_SDW_SANKAKU",
  "BUTTON_SDW_MARU",
  "BUTTON_SDW_BATSU",
  "BUTTON_SDW_SHIKAKU",
];

const TARGET_SPRITES = [
  "TGT_SANKAKU",
  "TGT_MARU",
  "TGT_BATSU",
  "TGT_SHIKAKU",
  "TARGET_UP",
  "TARGET_RIGHT",
  "TARGET_DOWN",
  "TARGET_LEFT",
  "TGT_SANKAKU_LONG",
  "TGT_MARU_LONG",
  "TGT_BATSU_LONG",
  "TGT_SHIKAKU_LONG",
];

const ARROW_HANDS = [
  "TARGET_HAND_UP",
  "TARGET_HAND_RIGHT",
  "TARGET_HAND_DOWN",
  "TARGET_HAND_LEFT",
];
const DIFF_SPRITES = {
  normal: "LEVEL_INFO_NORMAL",
  hard: "LEVEL_INFO_HARD",
  extreme: "LEVEL_INFO_EXTREME",
};
const SCORE_DIGITS = Array.from({ length: 10 }, (_, i) => `SCORE_NUM_0${i}`);
const COMBO_DIGITS = Array.from({ length: 10 }, (_, i) => `COMBO2_NUM_0${i}`);
const SCORE_X = [1093, 1119, 1145, 1171, 1197, 1223, 1249];

const KEY_BINDINGS = {
  KeyW: [0, 0],
  KeyD: [1, 0],
  KeyS: [2, 0],
  KeyA: [3, 0],
  KeyI: [0, 1],
  KeyL: [1, 1],
  KeyK: [2, 1],
  KeyJ: [3, 1],
  ArrowUp: [0, 1],
  ArrowRight: [1, 1],
  ArrowDown: [2, 1],
  ArrowLeft: [3, 1],
  Space: [4, 0],
  ShiftLeft: [4, 0],
  ShiftRight: [4, 1],
};

const PAD_BINDINGS = [
  [12, 0, 0],
  [3, 0, 1],
  [15, 1, 0],
  [1, 1, 1],
  [13, 2, 0],
  [0, 2, 1],
  [14, 3, 0],
  [2, 3, 1],
  [4, 4, 0],
  [6, 4, 0],
  [5, 4, 1],
  [7, 4, 1],
];

const CHART_WIDTH = 480;
const CHART_HEIGHT = 272;

function laneOf(type) {
  return type <= 11 ? type % 4 : 4;
}

function isDouble(type) {
  return type >= 4 && type <= 7;
}

function isHold(type) {
  return type >= 8 && type <= 11;
}

function isStar(type) {
  return type >= 12;
}

function buttonSpriteOf(type) {
  if (type <= 11) return NOTE_SPRITES[type];
  if (type === 15) return "BUTTON_TOUCH_SP";
  if (type === 22 || type === 23) return "BUTTON_LINK";
  return "BUTTON_TOUCH";
}

function whiteSpriteOf(type) {
  return type <= 11 ? WHITE_SPRITES[type] : null;
}

function shadowSpriteOf(type) {
  return type <= 11 ? SHADOW_SPRITES[type] : "BUTTON_SDW_TOUCH";
}

function targetSpriteOf(type) {
  if (type <= 11) return TARGET_SPRITES[type];
  if (type === 15) return "TGT_TOUCH_SP";
  if (type === 22 || type === 23) return "TARGET_LINK";
  return "TGT_TOUCH";
}

function handConfigOf(type) {
  if (type >= 4 && type <= 7)
    return { sprite: ARROW_HANDS[type - 4], ax: 10, ay: 47.7, scale: 0.96 };
  if (type === 15)
    return { sprite: "TARGET_HAND_TOUCH", ax: 20, ay: 116, scale: 0.62 };
  if (type === 22 || type === 23)
    return { sprite: "LINK_TOUCH_HAND", ax: 11.4, ay: 52.2, scale: 0.88 };
  return { sprite: "TARGET_HAND", ax: 10, ay: 47.7, scale: 0.96 };
}

function sfxNameOf(note, label) {
  if (note.star) return "scratch";
  if (note.double && label !== "WORST") return "button_w";
  return "button";
}

function evalChannel(channel, frame) {
  if (typeof channel === "number") return channel;
  const last = channel.length - 1;
  if (frame <= channel[0][0]) return channel[0][1];
  if (frame >= channel[last][0]) return channel[last][1];
  let i = 0;
  while (channel[i + 1][0] < frame) i++;
  const [f0, v0, t0] = channel[i];
  const [f1, v1, t1] = channel[i + 1];
  const span = f1 - f0;
  const u = (frame - f0) / span;
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * v0 +
    (-2 * u3 + 3 * u2) * v1 +
    (u3 - 2 * u2 + u) * span * t0 +
    (u3 - u2) * span * t1
  );
}

function effectFrames(layers) {
  return layers.reduce((end, layer) => Math.max(end, layer.end), 0);
}

function notePos(note, time, width, height) {
  const tx = note.x * width;
  const ty = note.y * height;
  const remain = note.hit - time;
  if (remain <= 0) return { x: tx, y: ty };
  const progress = remain / note.fly;
  const scale = width / 480;
  const rad = (note.angle - 90) * (Math.PI / 180);
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const along = note.dist * progress * scale;
  const wave =
    Math.sin(progress * Math.PI * note.freq) *
    (note.amp * 0.14) *
    scale *
    Math.min(1, progress * 3);
  return {
    x: tx + dx * along - dy * wave,
    y: ty + dy * along + dx * wave,
  };
}

function createHitAudio(base, manifest) {
  let ctx = null;
  const raw = new Map();
  const decoded = new Map();
  const pending = new Set();

  function context() {
    if (!ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (Ctor) ctx = new Ctor();
    }
    if (ctx?.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }

  function decode(name) {
    const ac = context();
    const buffer = raw.get(name);
    if (!ac || !buffer || decoded.has(name) || pending.has(name)) return;
    pending.add(name);
    ac.decodeAudioData(buffer.slice(0))
      .then((audio) => decoded.set(name, audio))
      .catch(() => {})
      .finally(() => pending.delete(name));
  }

  for (const [name, entry] of Object.entries(manifest)) {
    fetch(`${base}tairu/pv703/sfx/${entry.file}`)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((buffer) => {
        if (!buffer) return;
        raw.set(name, buffer);
        decode(name);
      })
      .catch(() => {});
  }

  function ensure() {
    for (const name of raw.keys()) decode(name);
    return context();
  }

  function start(name, loop) {
    const ac = ensure();
    const buffer = decoded.get(name);
    if (!ac || !buffer) return null;
    const entry = manifest[name];
    const source = ac.createBufferSource();
    const gain = ac.createGain();
    source.buffer = buffer;
    gain.gain.value = entry.volume * settings.volume;
    if (loop && entry.loop) {
      source.loop = true;
      [source.loopStart, source.loopEnd] = entry.loop;
    }
    source.connect(gain);
    gain.connect(ac.destination);
    source.start();
    return { source, gain, release: entry.release ?? 0.05 };
  }

  function play(name) {
    start(name, false);
  }

  function hold(name) {
    return start(name, true);
  }

  function release(voice) {
    if (!voice || !ctx) return;
    const now = ctx.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
    voice.gain.gain.linearRampToValueAtTime(0, now + voice.release);
    voice.source.stop(now + voice.release);
  }

  function dispose() {
    ctx?.close().catch(() => {});
    ctx = null;
    decoded.clear();
  }

  return { play, hold, release, dispose };
}

export async function createRhythmGame({ base, host, width, height }) {
  const [charts, hudMeta, hit, sfxManifest] = await Promise.all([
    fetch(`${base}tairu/pv703/chart.json`).then((r) => r.json()),
    fetch(`${base}tairu/pv703/hud.json`).then((r) => r.json()),
    fetch(`${base}tairu/pv703/hit.json`).then((r) => r.json()),
    fetch(`${base}tairu/pv703/sfx.json`).then((r) => r.json()),
  ]);

  const sprites = new Map();
  const pending = [];
  for (const [name, info] of Object.entries(hudMeta)) {
    const img = new Image();
    img.src = `${base}tairu/pv703/hud/${info.file}`;
    sprites.set(name, { img, w: info.w, h: info.h });
    pending.push(img.decode().catch(() => {}));
  }
  await Promise.all(pending);

  const sx = width / 1280;
  const sy = height / 720;
  const difficulties = ["normal", "hard", "extreme"];
  let diffIndex = 1;
  let notes = [];
  let linkChains = [];
  let score = 0;
  let combo = 0;
  let life = 50;
  let clearPoints = 0;
  let popups = [];
  let bursts = [];
  let activeHolds = new Map();
  let sideHeld = Array.from({ length: 5 }, () => [false, false]);
  let lastSidePress = Array.from({ length: 5 }, () => [-9, -9]);
  let prevPadButtons = new Map();
  let prevStickActive = [false, false];
  let currentTime = 0;
  let paused = false;
  const sfx = createHitAudio(base, sfxManifest);
  const holdVoices = new Map();
  const effectDurations = hit.effects.map(
    (layers) => effectFrames(layers) / hit.fps,
  );
  const textDuration = effectFrames(hit.text.cool) / hit.fps;

  function stopHoldVoices() {
    for (const voice of holdVoices.values()) sfx.release(voice);
    holdVoices.clear();
  }

  function loadDifficulty(index) {
    diffIndex = (index + difficulties.length) % difficulties.length;
    const raw = charts[difficulties[diffIndex]] || [];
    notes = raw.map((n, id) => ({
      id,
      hit: n[0],
      type: n[1],
      lane: laneOf(n[1]),
      double: isDouble(n[1]),
      hold: isHold(n[1]),
      star: isStar(n[1]),
      linkChain: null,
      linkIndex: -1,
      btnSprite: buttonSpriteOf(n[1]),
      whtSprite: whiteSpriteOf(n[1]),
      sdwSprite: shadowSpriteOf(n[1]),
      tgtSprite: targetSpriteOf(n[1]),
      hand: handConfigOf(n[1]),
      x: n[2],
      y: n[3],
      angle: n[4],
      dist: n[5],
      amp: n[6],
      freq: n[7],
      fly: n[8],
      hdur: n[9],
      state: 0,
      holdTicks: 0,
    }));
    linkChains = [];
    let chain = null;
    for (const note of notes) {
      if (note.type === 22) {
        if (!chain) {
          chain = [];
          linkChains.push(chain);
        }
        note.linkChain = chain;
        note.linkIndex = chain.length;
        chain.push(note);
      } else if (note.type === 23) {
        if (!chain) {
          chain = [];
          linkChains.push(chain);
        }
        note.linkChain = chain;
        note.linkIndex = chain.length;
        chain.push(note);
        chain = null;
      } else if (chain) {
        chain = null;
      }
    }
    score = 0;
    combo = 0;
    life = 50;
    clearPoints = 0;
    popups = [];
    bursts = [];
    activeHolds.clear();
    stopHoldVoices();
    sideHeld = Array.from({ length: 5 }, () => [false, false]);
    lastSidePress = Array.from({ length: 5 }, () => [-9, -9]);
  }
  loadDifficulty(diffIndex);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.className = "launch-pv";
  canvas.style.opacity = "1";
  canvas.style.pointerEvents = "none";
  canvas.setAttribute("aria-hidden", "true");
  host?.append(canvas);
  const ctx = canvas.getContext("2d");

  function drawSprite(name, cx, cy, scaleX = 1, scaleY = scaleX, rot = 0) {
    const s = sprites.get(name);
    if (!s?.img.complete) return;
    const w = s.w * scaleX;
    const h = s.h * scaleY;
    if (rot) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.drawImage(s.img, -w * 0.5, -h * 0.5, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(s.img, cx - w * 0.5, cy - h * 0.5, w, h);
    }
  }

  function drawCurveStroke(pts, lineWidth, strokeStyle, alpha = 1) {
    if (pts.length < 2) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = strokeStyle;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.restore();
  }

  function fillTaperedRibbon(pts, halfWidth, startColor, endColor) {
    if (pts.length < 2) return;
    const n = pts.length;
    const left = [];
    const right = [];
    for (let i = 0; i < n; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(n - 1, i + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const len = Math.hypot(tx, ty);
      if (len > 1e-4) {
        tx /= len;
        ty /= len;
      } else {
        tx = 1;
        ty = 0;
      }
      const nx = -ty;
      const ny = tx;
      const t = 1 - i / (n - 1);
      const w = halfWidth * t * t;
      left.push({ x: pts[i].x + nx * w, y: pts[i].y + ny * w });
      right.push({ x: pts[i].x - nx * w, y: pts[i].y - ny * w });
    }
    const grad = ctx.createLinearGradient(
      pts[0].x,
      pts[0].y,
      pts[n - 1].x,
      pts[n - 1].y,
    );
    grad.addColorStop(0, startColor);
    grad.addColorStop(1, endColor);
    ctx.save();
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (let i = 1; i < n; i++) ctx.lineTo(left[i].x, left[i].y);
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCometTrail(note, time) {
    const spawn = note.hit - note.fly;
    const trailDur = Math.min(0.32, note.fly * 0.28);
    const tailStart = Math.max(spawn, time - trailDur);
    const span = time - tailStart;
    if (span <= 0.005) return;
    const steps = 18;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = time - (span * i) / steps;
      pts.push(notePos(note, t, width, height));
    }
    const hex = COLORS[note.lane];
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    fillTaperedRibbon(
      pts,
      4.5 * sx,
      `rgba(${r},${g},${b},0.36)`,
      `rgba(${r},${g},${b},0)`,
    );
    fillTaperedRibbon(
      pts,
      1.8 * sx,
      "rgba(255,255,255,0.48)",
      "rgba(255,255,255,0)",
    );
  }

  function drawHoldRibbon(note, time) {
    const spawn = note.hit - note.fly;
    const headT = note.state === 2 ? note.hit : Math.min(note.hit, time);
    const tailT = Math.max(spawn, time - note.hdur);
    if (headT <= tailT) return;
    const steps = 28;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = headT - ((headT - tailT) * i) / steps;
      pts.push(notePos(note, t, width, height));
    }
    const held = note.state === 2;
    const pulse = held ? 1 + Math.sin(time * 28) * 0.1 : 1;
    drawCurveStroke(pts, 21 * sx * pulse, BORDER, 0.94);
    drawCurveStroke(pts, 14.5 * sx * pulse, COLORS[note.lane], held ? 1 : 0.94);
    drawCurveStroke(pts, 6 * sx * pulse, CORES[note.lane], held ? 1 : 0.88);
    if (tailT > spawn) {
      const endPos = pts[pts.length - 1];
      drawSprite(note.btnSprite, endPos.x, endPos.y, 0.96 * sx);
    }
  }

  function registerJudge(note, label, time, missed = false) {
    const info = JUDGE_STYLES[label];
    if (info.combo) {
      combo++;
      score += info.score + Math.min(combo, 50) * 10;
    } else {
      combo = 0;
      score += info.score;
    }
    life = Math.min(100, Math.max(0, life + info.life));
    clearPoints += info.clear;
    const chartX = note.x * CHART_WIDTH;
    const textX = chartX < TEXT_EDGE ? chartX : chartX - TEXT_EDGE_SHIFT;
    popups.push({
      x: (textX / CHART_WIDTH) * width,
      y: ((note.y * CHART_HEIGHT - TEXT_LIFT) / CHART_HEIGHT) * height,
      text: info.text,
      combo: info.combo ? combo : 0,
      start: time,
    });
    if (!missed)
      bursts.push({
        x: note.x * width,
        y: note.y * height,
        effect: info.effect,
        start: time,
      });
  }

  function endHold(lane) {
    sfx.release(holdVoices.get(lane));
    holdVoices.delete(lane);
    sfx.play("button_l_off");
  }

  function pressInput(lane, side) {
    if (paused) return;
    sideHeld[lane][side] = true;
    lastSidePress[lane][side] = currentTime;

    let best = null;
    let bestDelta = PRESS_REACH;
    for (const note of notes) {
      if (note.state !== 0 || note.lane !== lane) continue;
      const delta = Math.abs(note.hit - currentTime);
      if (delta < bestDelta) {
        bestDelta = delta;
        best = note;
      }
      if (note.hit - currentTime > 0.2) break;
    }
    if (!best) return;
    if (best.double) {
      const other = 1 - side;
      const paired =
        sideHeld[lane][other] ||
        currentTime - lastSidePress[lane][other] <= 0.095;
      if (!paired) return;
      lastSidePress[lane][0] = -9;
      lastSidePress[lane][1] = -9;
    }
    const window = JUDGE_WINDOWS.find(([, limit]) => bestDelta <= limit);
    const label = window ? window[0] : "WORST";
    best.state = best.hold && best.hdur > 0 && label !== "WORST" ? 2 : 1;
    if (best.state === 2) {
      activeHolds.set(lane, best);
      sfx.release(holdVoices.get(lane));
      const voice = sfx.hold("button_l_on");
      if (voice) holdVoices.set(lane, voice);
    } else {
      sfx.play(sfxNameOf(best, label));
    }
    registerJudge(best, label, currentTime);
  }

  function releaseInput(lane, side) {
    sideHeld[lane][side] = false;
    if (sideHeld[lane][0] || sideHeld[lane][1]) return;
    const held = activeHolds.get(lane);
    if (!held) return;
    activeHolds.delete(lane);
    held.state = 1;
    endHold(lane);
    const endDelta = Math.abs(held.hit + held.hdur - currentTime);
    if (endDelta <= 0.14) {
      const label = endDelta <= 0.06 ? "COOL" : "FINE";
      registerJudge(held, label, currentTime);
    }
  }

  function onKeyDown(e) {
    if (e.repeat) return;
    const bind = KEY_BINDINGS[e.code];
    if (bind) {
      e.preventDefault();
      pressInput(bind[0], bind[1]);
    }
  }

  function onKeyUp(e) {
    const bind = KEY_BINDINGS[e.code];
    if (bind) releaseInput(bind[0], bind[1]);
  }

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  function pollGamepads() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      for (const [btnIndex, lane, side] of PAD_BINDINGS) {
        const pressed = Boolean(pad.buttons[btnIndex]?.pressed);
        const key = `${pad.index}:${btnIndex}`;
        const was = prevPadButtons.get(key) || false;
        if (pressed && !was) pressInput(lane, side);
        else if (!pressed && was) releaseInput(lane, side);
        prevPadButtons.set(key, pressed);
      }
      const sticks = [
        Math.hypot(pad.axes[0] || 0, pad.axes[1] || 0) > 0.55,
        Math.hypot(pad.axes[2] || 0, pad.axes[3] || 0) > 0.55,
      ];
      for (let s = 0; s < 2; s++) {
        if (sticks[s] && !prevStickActive[s]) pressInput(4, s);
        else if (!sticks[s] && prevStickActive[s]) releaseInput(4, s);
        prevStickActive[s] = sticks[s];
      }
    }
  }

  function updateLogic(time) {
    currentTime = time;
    pollGamepads();
    for (const note of notes) {
      if (note.state === 0 && time - note.hit > MISS_AFTER) {
        note.state = 1;
        registerJudge(note, "WORST", time, true);
      } else if (note.state === 2) {
        const elapsed = time - note.hit;
        const ticks = Math.floor(elapsed * 20);
        if (ticks > note.holdTicks) {
          score += (ticks - note.holdTicks) * 15;
          note.holdTicks = ticks;
        }
        if (elapsed >= note.hdur) {
          note.state = 1;
          activeHolds.delete(note.lane);
          endHold(note.lane);
          registerJudge(note, "COOL", time);
        }
      }
    }
    popups = popups.filter((p) => time - p.start < textDuration);
    bursts = bursts.filter((b) => time - b.start < effectDurations[b.effect]);
  }

  function drawLayers(layers, frame, cx, cy, scale, digits = null) {
    for (const layer of layers) {
      if (frame < layer.start || frame >= layer.end) continue;
      let name = layer.sprite;
      if (layer.digit !== undefined) {
        if (!digits || layer.digit >= digits.length) continue;
        name = COMBO_DIGITS[digits.charCodeAt(layer.digit) - 48];
      }
      const sprite = sprites.get(name);
      const opacity = evalChannel(layer.op, frame);
      if (!sprite?.img.complete || opacity <= 0) continue;
      const scaleX = evalChannel(layer.sx, frame) * scale;
      const scaleY = evalChannel(layer.sy, frame) * scale;
      ctx.save();
      ctx.globalAlpha = Math.min(1, opacity);
      ctx.globalCompositeOperation = layer.add ? "lighter" : "source-over";
      ctx.translate(
        cx + (evalChannel(layer.px, frame) - hit.origin[0]) * scale,
        cy + (evalChannel(layer.py, frame) - hit.origin[1]) * scale,
      );
      ctx.rotate((evalChannel(layer.rot, frame) * Math.PI) / 180);
      ctx.drawImage(
        sprite.img,
        -evalChannel(layer.ax, frame) * scaleX,
        -evalChannel(layer.ay, frame) * scaleY,
        sprite.w * scaleX,
        sprite.h * scaleY,
      );
      ctx.restore();
    }
  }

  function drawHitEffects(time) {
    for (const burst of bursts) {
      drawLayers(
        hit.effects[burst.effect],
        (time - burst.start) * hit.fps,
        burst.x,
        burst.y,
        hit.scale * sx,
      );
    }
  }

  function drawJudgeText(time) {
    for (const popup of popups) {
      const digits = popup.combo >= 2 ? String(popup.combo) : null;
      drawLayers(
        hit.text[popup.text],
        (time - popup.start) * hit.fps,
        popup.x,
        popup.y,
        sx,
        digits,
      );
    }
  }

  function drawHud() {
    const danger = life <= 20;
    const top = sprites.get(danger ? "DANGER_FRAME_ABOVE" : "FRAME_ABOVE");
    if (top?.img.complete) ctx.drawImage(top.img, 0, 0, width, top.h * sy);

    const bot = sprites.get(danger ? "DANGER_FRAME_BTM" : "FRAME_BOTTOM");
    if (bot?.img.complete)
      ctx.drawImage(bot.img, 0, height - bot.h * sy, width, bot.h * sy);

    drawSprite("RYTHMGAME_ICON", 26 * sx, 22.8 * sy, 0.85 * sx, 0.85 * sy);

    ctx.save();
    ctx.font = `500 ${Math.round(24 * sy)}px system-ui, sans-serif`;
    ctx.fillStyle = "#e6eef6";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
    ctx.shadowBlur = 4;
    ctx.fillText("Packaged", 58 * sx, 10 * sy);
    ctx.restore();

    drawSprite(
      DIFF_SPRITES[difficulties[diffIndex]],
      876 * sx,
      26 * sy,
      0.85 * sx,
      0.85 * sy,
    );
    drawSprite("SCORE", 1054 * sx, 33 * sy, sx, sy);

    const scoreStr = String(Math.min(9999999, score));
    const offset = 7 - scoreStr.length;
    for (let i = 0; i < scoreStr.length; i++) {
      const d = scoreStr.charCodeAt(i) - 48;
      drawSprite(
        SCORE_DIGITS[d],
        SCORE_X[offset + i] * sx,
        24 * sy,
        1.25 * sx,
        1.25 * sy,
      );
    }

    const gx = 72 * sx;
    const gy = 650 * sy;
    drawSprite("GAUGE_FOR_SKIN", gx, gy, sx, sy);

    if (life > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.arc(
        gx,
        gy,
        76 * sx,
        Math.PI / 2,
        Math.PI / 2 + Math.PI * 2 * (life / 100),
      );
      ctx.closePath();
      ctx.clip();
      drawSprite("GAUGE", gx, gy, 0.96 * sx, 0.96 * sy);
      ctx.restore();
    }
    if (life >= 100) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.55;
      drawSprite("0_GAUGE_FULL", gx, gy, 1.35 * sx, 1.35 * sy);
      ctx.restore();
    }

    const clearPct = notes.length ? Math.min(1, clearPoints / notes.length) : 0;
    const barY = 705 * sy;
    const barX = 169 * sx;
    const barW = 1086 * sx;
    drawSprite("WIN_BAR", (169 + 543) * sx, barY, sx, sy);

    let barSpriteName = "RANK_BAR_CHEAP";
    if (clearPct >= 0.98) barSpriteName = "0_RANK_BAR_PERFECT";
    else if (clearPct >= 0.9) barSpriteName = "RANK_BAR_EXCELLENT";
    else if (clearPct >= 0.8) barSpriteName = "RANK_BAR_GREAT";
    else if (clearPct >= 0.7) barSpriteName = "RANK_BAR_STANDARD";

    const fill = sprites.get(barSpriteName);
    if (fill?.img.complete && clearPct > 0) {
      const fw = barW * clearPct;
      const fh = Math.max(8 * sy, fill.h * sy);
      ctx.drawImage(
        fill.img,
        0,
        0,
        fill.w,
        fill.h,
        barX,
        barY - fh * 0.5,
        fw,
        fh,
      );
    }

    drawSprite("0_BAR_BORDER", barX + barW * 0.7, barY, sx, sy);
    drawSprite("0_BAR_BORDER", barX + barW * 0.85, barY, sx, sy);
    drawSprite("0_BAR_BORDER", barX + barW * 0.95, barY, sx, sy);
    drawSprite("BAR_TAB", barX, barY, sx, sy);
    drawSprite("BAR_TAB", barX + barW, barY, -sx, sy);
  }

  function render(time) {
    updateLogic(time);
    ctx.clearRect(0, 0, width, height);

    const visible = [];
    for (const note of notes) {
      if (note.state === 1) continue;
      const start = note.linkChain
        ? note.linkChain[0].hit - note.linkChain[0].fly
        : note.hit - note.fly;
      const end = note.hold ? note.hit + note.hdur + 0.16 : note.hit + 0.16;
      if (time >= start && time <= end) visible.push(note);
    }

    const linkSprite = sprites.get("LINK_LINE_01");
    for (const chain of linkChains) {
      const first = chain[0];
      const last = chain[chain.length - 1];
      if (time < first.hit - first.fly || time > last.hit + 0.16) continue;
      for (let i = 0; i < chain.length - 1; i++) {
        const a = chain[i];
        const b = chain[i + 1];
        if (b.state === 1) continue;
        const ax = a.x * width;
        const ay = a.y * height;
        const bx = b.x * width;
        const by = b.y * height;
        const dist = Math.hypot(bx - ax, by - ay);
        if (linkSprite?.img.complete && dist > 1) {
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(Math.atan2(by - ay, bx - ax));
          ctx.drawImage(linkSprite.img, 0, -14 * sy, dist, 28 * sy);
          ctx.restore();
        }
      }
    }

    const syncSprite = sprites.get("KISEKI_SYNC");
    for (let i = 0; i < visible.length - 1; i++) {
      const a = visible[i];
      const b = visible[i + 1];
      if (
        !a.linkChain &&
        !b.linkChain &&
        a.state === 0 &&
        b.state === 0 &&
        Math.abs(a.hit - b.hit) < 0.005
      ) {
        const pa = notePos(a, time, width, height);
        const pb = notePos(b, time, width, height);
        const dist = Math.hypot(pb.x - pa.x, pb.y - pa.y);
        if (syncSprite?.img.complete && dist > 1) {
          ctx.save();
          ctx.translate(pa.x, pa.y);
          ctx.rotate(Math.atan2(pb.y - pa.y, pb.x - pa.x));
          ctx.drawImage(syncSprite.img, 0, -8 * sy, dist, 16 * sy);
          ctx.restore();
        }
      }
    }

    const noteScale = 0.96 * sx;
    for (const note of visible) {
      const tx = note.x * width;
      const ty = note.y * height;
      const remain = note.hit - time;
      const progress = Math.min(1, Math.max(0, 1 - remain / note.fly));

      if (note.whtSprite && note.type <= 3) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.38;
        drawSprite(note.whtSprite, tx, ty, noteScale * 1.05);
        ctx.restore();
      }
      drawSprite(note.tgtSprite, tx, ty, noteScale);

      const handImg = sprites.get(note.hand.sprite);
      if (handImg?.img.complete && note.state === 0 && remain <= note.fly) {
        const hs = note.hand.scale * sx;
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(progress * Math.PI * 2);
        ctx.drawImage(
          handImg.img,
          -note.hand.ax * hs,
          -note.hand.ay * hs,
          handImg.w * hs,
          handImg.h * hs,
        );
        ctx.restore();
      }
    }

    for (const note of visible) {
      if (note.linkChain) continue;
      if (note.hold && note.hdur > 0) {
        drawHoldRibbon(note, time);
      } else if (note.state === 0) {
        drawCometTrail(note, time);
      }

      const headTime = note.state === 2 ? note.hit : time;
      const pos = notePos(note, headTime, width, height);

      drawSprite(note.sdwSprite, pos.x + 2 * sx, pos.y + 3 * sy, noteScale);
      if (note.whtSprite) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.45;
        drawSprite(note.whtSprite, pos.x, pos.y, noteScale);
        ctx.restore();
      }
      drawSprite(note.btnSprite, pos.x, pos.y, noteScale);
    }

    for (const chain of linkChains) {
      const first = chain[0];
      const last = chain[chain.length - 1];
      if (time < first.hit - first.fly || time > last.hit + 0.16) continue;
      if (chain.every((n) => n.state === 1)) continue;

      let pos = null;
      if (time <= first.hit) {
        drawCometTrail(first, time);
        pos = notePos(first, time, width, height);
      } else {
        let seg = chain.length - 2;
        for (let i = 0; i < chain.length - 1; i++) {
          if (time <= chain[i + 1].hit) {
            seg = i;
            break;
          }
        }
        const a = chain[seg];
        const b = chain[seg + 1];
        const u = Math.min(
          1,
          Math.max(0, (time - a.hit) / Math.max(0.001, b.hit - a.hit)),
        );
        pos = {
          x: (a.x + (b.x - a.x) * u) * width,
          y: (a.y + (b.y - a.y) * u) * height,
        };
        const tailPts = [pos, { x: a.x * width, y: a.y * height }];
        fillTaperedRibbon(
          tailPts,
          7.5 * sx,
          "rgba(255,216,56,0.75)",
          "rgba(255,216,56,0)",
        );
        fillTaperedRibbon(
          tailPts,
          3.5 * sx,
          "rgba(255,255,255,0.9)",
          "rgba(255,255,255,0)",
        );
      }

      if (pos) {
        drawSprite(first.sdwSprite, pos.x + 2 * sx, pos.y + 3 * sy, noteScale);
        drawSprite(first.btnSprite, pos.x, pos.y, noteScale);
      }
    }

    drawHitEffects(time);

    drawJudgeText(time);

    drawHud();
  }

  function reset() {
    loadDifficulty(diffIndex);
    ctx.clearRect(0, 0, width, height);
  }

  function dispose() {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    sfx.dispose();
    canvas.remove();
  }

  function setPaused(flag) {
    paused = flag;
    if (!flag) return;
    stopHoldVoices();
    sideHeld = Array.from({ length: 5 }, () => [false, false]);
  }

  function setDifficulty(name) {
    loadDifficulty(Math.max(0, difficulties.indexOf(name)));
  }

  return { render, reset, setPaused, setDifficulty, dispose };
}
