const DIFFICULTIES = [
  {
    key: "normal",
    label: "Normal",
    frame: "NML",
    side: "BG_NML02",
    tab: ["TAB_NML_A", "TAB_NML_B"],
    level: 6,
  },
  {
    key: "hard",
    label: "Hard",
    frame: "HRD",
    side: "BG_HRD02",
    tab: ["TAB_HEARD_A", "TAB_HRD_B"],
    level: 8,
  },
  {
    key: "extreme",
    label: "Extreme",
    frame: "EX",
    side: "BG_EXT02",
    tab: ["TAB_EXT_A", "TAB_EXT_B"],
    level: 14,
  },
];

const BPM = 125;
const FRAME = { x: 14, y: 127, width: 752, height: 542, corner: 36 };
const SIDE_PANEL = { x: 744, y: 69 };
const THUMB = { x: 769, y: 113, imageX: 780, imageY: 122 };
const INFO = { x: 782, y: 373, height: 208, middle: 268 };
const SONG_ROW = {
  cursorX: 16,
  cursorY: 125,
  iconX: 42,
  iconY: 160,
  titleX: 103,
  titleY: 158,
};
const ROW_PLATES = { x: 30, y: 148, gap: 73, count: 7 };
const TAB_SLOTS = { easy: 14, normal: 155, hard: 297, extreme: 438 };
const TAB_Y = 71;
const START = { x: 1144, y: 628 };
const STAR_COUNT = 10;
const STAR_ROW = { x: 883.4, y: 462, gap: 27.97 };
const PAD_LEFT = 14;
const PAD_RIGHT = 15;
const PAD_CONFIRM = 0;

function box(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function label(className, content, style) {
  const node = box("div", className);
  node.textContent = content;
  Object.assign(node.style, style);
  return node;
}

export async function createStartMenu({ base, host }) {
  const meta = await fetch(`${base}tairu/pv703/menu.json`).then((r) =>
    r.json(),
  );
  const root = box("div", "launch-menu");
  root.hidden = true;
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", "Song start");

  await Promise.all(
    Object.values(meta).map((info) => {
      const img = new Image();
      img.src = `${base}tairu/pv703/menu/${info.file}`;
      return img.decode().catch(() => {});
    }),
  );

  function sprite(name, x, y, width, height) {
    const info = meta[name];
    const img = box("img");
    img.src = `${base}tairu/pv703/menu/${info.file}`;
    img.alt = "";
    img.draggable = false;
    Object.assign(img.style, {
      left: `${x}px`,
      top: `${y}px`,
      width: `${width ?? info.w}px`,
      height: `${height ?? info.h}px`,
    });
    return img;
  }

  root.append(sprite("MM_BG_BG", 0, 0));

  const header = box("div", "launch-menu-header");
  header.append(
    sprite("FAV_BASE", 56, 6),
    label("launch-menu-title", "Rhythm Game", { left: "96px", top: "6px" }),
    label("launch-menu-prompt", "Select a song.", {
      left: "440px",
      top: "6px",
    }),
  );
  root.append(header);

  const sidePanels = DIFFICULTIES.map((entry) =>
    sprite(entry.side, SIDE_PANEL.x, SIDE_PANEL.y),
  );
  const frames = DIFFICULTIES.map((entry) => {
    const { x, y, width, height, corner } = FRAME;
    const inner = [
      x + corner,
      y + corner,
      width - corner * 2,
      height - corner * 2,
    ];
    const cells = [
      [x, y, corner, corner],
      [inner[0], y, inner[2], corner],
      [x + width - corner, y, corner, corner],
      [x, inner[1], corner, inner[3]],
      inner,
      [x + width - corner, inner[1], corner, inner[3]],
      [x, y + height - corner, corner, corner],
      [inner[0], y + height - corner, inner[2], corner],
      [x + width - corner, y + height - corner, corner, corner],
    ];
    const group = box("div", "launch-menu-frame");
    cells.forEach((cell, i) =>
      group.append(sprite(`TAB_FLM_${entry.frame}_0${i + 1}`, ...cell)),
    );
    return group;
  });
  root.append(...sidePanels, ...frames);

  for (let i = 0; i < ROW_PLATES.count; i++) {
    const plate = sprite(
      "TXT_AA_BASE_B",
      ROW_PLATES.x,
      ROW_PLATES.y + i * ROW_PLATES.gap,
    );
    plate.classList.add("launch-menu-plate");
    root.append(plate);
  }

  const row = box("div", "launch-menu-row");
  Object.assign(row.style, {
    left: `${SONG_ROW.cursorX}px`,
    top: `${SONG_ROW.cursorY}px`,
    width: `${meta.TXT_BASE_A.w}px`,
    height: `${meta.TXT_BASE_A.h}px`,
  });
  const glow = [11.5 - SONG_ROW.cursorX, ROW_PLATES.y - SONG_ROW.cursorY];
  const plateEffect = sprite("TXT_BASE_A_EFF", glow[0], glow[1]);
  plateEffect.classList.add("launch-menu-glow");
  row.append(
    sprite("TXT_BASE_A", 0, 0),
    plateEffect,
    sprite(
      "ICON_SONG_ON",
      SONG_ROW.iconX - SONG_ROW.cursorX,
      SONG_ROW.iconY - SONG_ROW.cursorY,
    ),
    label("launch-menu-song", "Packaged", {
      left: `${SONG_ROW.titleX - SONG_ROW.cursorX}px`,
      top: `${SONG_ROW.titleY - SONG_ROW.cursorY}px`,
    }),
  );
  row.addEventListener("click", () => confirm());
  root.append(row);

  root.append(
    sprite("MM_THMB_FLM", THUMB.x, THUMB.y),
    sprite("IMAGE", THUMB.imageX, THUMB.imageY),
  );

  const side = meta.SONG_INFO_BG01.w;
  root.append(
    sprite("SONG_INFO_BG01", INFO.x, INFO.y, side, INFO.height),
    sprite("SONG_INFO_BG02", INFO.x + side, INFO.y, INFO.middle, INFO.height),
    sprite(
      "SONG_INFO_BG03",
      INFO.x + side + INFO.middle,
      INFO.y,
      side,
      INFO.height,
    ),
    sprite("MM_RANK_HYPHEN_TXT", 899, 413),
    sprite("SONG_INFO_BPM", 1093, 376),
    label("launch-menu-figure launch-menu-bpm", String(BPM), {
      right: `${1280 - 1213}px`,
      top: "372px",
    }),
    sprite("SONG_INFO_HIS", 857, 489),
    label("launch-menu-figure", "0", {
      right: `${1280 - 1176}px`,
      top: "480px",
    }),
    sprite("SONG_INFO_CLR", 822, 524),
    label("launch-menu-figure", "0", {
      right: `${1280 - 1176}px`,
      top: "514px",
    }),
  );

  const stars = Array.from({ length: STAR_COUNT }, (_, i) =>
    sprite(
      "LV_STAR_OFF",
      STAR_ROW.x + i * STAR_ROW.gap - meta.LV_STAR_OFF.w / 2,
      STAR_ROW.y - meta.LV_STAR_OFF.h / 2,
    ),
  );
  root.append(...stars);

  const easy = sprite("TAB_EASY_B", TAB_SLOTS.easy + 2, TAB_Y + 7);
  easy.classList.add("launch-menu-disabled");
  root.append(easy);

  const tabs = DIFFICULTIES.map((entry) => {
    const tab = box("button", "launch-menu-tab");
    tab.type = "button";
    tab.setAttribute("aria-label", entry.label);
    const [on, off] = entry.tab.map((name) => sprite(name, 0, 0));
    off.style.left = "2px";
    off.style.top = "7px";
    tab.append(on, off);
    Object.assign(tab.style, {
      left: `${TAB_SLOTS[entry.key]}px`,
      top: `${TAB_Y}px`,
      width: `${meta[entry.tab[0]].w}px`,
      height: `${meta[entry.tab[0]].h}px`,
    });
    tab.on = on;
    tab.off = off;
    root.append(tab);
    return tab;
  });

  const startInfo = meta.BTN_START_A;
  const plateInfo = meta.MM_BTN_BASE_START;
  const start = box("button", "launch-menu-start");
  start.type = "button";
  start.setAttribute("aria-label", "Start");
  Object.assign(start.style, {
    left: `${START.x - 113}px`,
    top: `${START.y - 44}px`,
    width: `${startInfo.w}px`,
    height: `${startInfo.h}px`,
  });
  const idle = sprite(
    "MM_BTN_BASE_START",
    (startInfo.w - plateInfo.w) / 2,
    (startInfo.h - plateInfo.h) / 2,
  );
  idle.classList.add("launch-menu-idle");
  const lit = sprite("BTN_START_A", 0, 0);
  lit.classList.add("launch-menu-lit");
  const caption = meta.MM_BTN_TXT_START;
  start.append(
    idle,
    lit,
    sprite(
      "MM_BTN_TXT_START",
      (startInfo.w - caption.w) / 2,
      (startInfo.h - caption.h) / 2,
    ),
  );
  root.append(start);

  const hint = box("div", "launch-menu-hint");
  hint.textContent =
    "\u25c0 \u25b6  Change difficulty        Enter  Start        Esc  Back";
  root.append(hint);

  host.append(root);

  let index = 1;
  let resolve = null;
  let suspended = false;
  let padFrame = 0;
  const padState = new Map();

  function refresh() {
    const entry = DIFFICULTIES[index];
    sidePanels.forEach((panel, i) => (panel.hidden = i !== index));
    frames.forEach((frame, i) => (frame.hidden = i !== index));
    tabs.forEach((tab, i) => {
      tab.on.hidden = i !== index;
      tab.off.hidden = i === index;
      tab.setAttribute("aria-pressed", String(i === index));
    });
    const full = Math.floor(entry.level / 2);
    stars.forEach((star, i) => {
      const name =
        i < full
          ? "LV_STAR_ON"
          : i === full && entry.level % 2
            ? "LV_STAR_HALF"
            : "LV_STAR_OFF";
      star.src = `${base}tairu/pv703/menu/${meta[name].file}`;
    });
  }

  function select(next) {
    index = (next + DIFFICULTIES.length) % DIFFICULTIES.length;
    refresh();
  }

  function confirm() {
    if (!resolve) return;
    const done = resolve;
    resolve = null;
    done(DIFFICULTIES[index].key);
  }

  function onKey(event) {
    if (!resolve || suspended || event.repeat) return;
    const step = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[
      event.code
    ];
    if (step) select(index + step);
    else if (event.code === "Enter" || event.code === "Space") {
      confirm();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  function pollPads() {
    if (!resolve) return;
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad?.connected) continue;
      for (const button of [PAD_LEFT, PAD_RIGHT, PAD_CONFIRM]) {
        const key = `${pad.index}:${button}`;
        const down = Boolean(pad.buttons[button]?.pressed);
        if (down && !padState.get(key) && !suspended) {
          if (button === PAD_LEFT) select(index - 1);
          else if (button === PAD_RIGHT) select(index + 1);
          else confirm();
        }
        padState.set(key, down);
      }
    }
    padFrame = requestAnimationFrame(pollPads);
  }

  tabs.forEach((tab, i) => tab.addEventListener("click", () => select(i)));
  start.addEventListener("click", confirm);
  window.addEventListener("keydown", onKey, true);
  refresh();

  function choose(initial = "hard") {
    select(
      Math.max(
        0,
        DIFFICULTIES.findIndex((entry) => entry.key === initial),
      ),
    );
    root.hidden = false;
    root.getAnimations().forEach((animation) => animation.cancel());
    root.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 320,
      easing: "ease-out",
      fill: "forwards",
    });
    start.focus({ preventScroll: true });
    cancelAnimationFrame(padFrame);
    padFrame = requestAnimationFrame(pollPads);
    return new Promise((done) => (resolve = done));
  }

  async function hide() {
    cancelAnimationFrame(padFrame);
    await root
      .animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 300,
        easing: "ease-in",
        fill: "forwards",
      })
      .finished.catch(() => {});
    root.hidden = true;
  }

  function dispose() {
    cancelAnimationFrame(padFrame);
    window.removeEventListener("keydown", onKey, true);
    const done = resolve;
    resolve = null;
    done?.(null);
    root.remove();
  }

  function setSuspended(flag) {
    suspended = flag;
  }

  return { choose, hide, setSuspended, dispose };
}
