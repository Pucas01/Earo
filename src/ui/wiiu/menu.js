import { dock, profile, projects, tiles, webrings } from "../../data/tairu.js";
import { settings } from "../../settings.js";
import { element, prefersStill } from "../dom.js";

export const SCREEN = { width: 1280, height: 720 };
const PER_PAGE = 15;
const art = (path) => `${import.meta.env.BASE_URL}tairu/${path}`;

function button(className, label) {
  const node = element("button", className);
  node.type = "button";
  if (label) node.setAttribute("aria-label", label);
  return node;
}

function link(className, href, text) {
  const node = element("a", className, text);
  node.href = href;
  node.target = "_blank";
  node.rel = "noopener noreferrer";
  return node;
}

function layer(className) {
  const node = element("span", className);
  node.setAttribute("aria-hidden", "true");
  return node;
}

function slot(tile, action) {
  const item = element("li", "slot");
  if (!tile) {
    item.setAttribute("aria-hidden", "true");
    const ghost = element("span", "glass tile");
    ghost.append(element("span", "tile-bg"));
    item.append(ghost);
    return item;
  }
  const body =
    tile.href && !action
      ? link("glass tile", tile.href)
      : button("glass tile", tile.label);
  const face = element("span", "tile-face");
  body.append(element("span", "tile-bg"), face);
  if (tile.image) {
    const picture = element(
      "span",
      `icon-art${tile.contain ? " contain" : ""}`,
    );
    picture.style.backgroundImage = tile.contain
      ? `url("${tile.image}"), url("${art("icon-checker.png")}")`
      : `url("${tile.image}")`;
    picture.append(element("span", "sr-only", tile.label));
    face.append(picture);
  } else {
    const picture = layer("icon-plain");
    picture.style.backgroundImage = `url("${art(`icon-${tile.color}.png`)}")`;
    face.append(picture);
  }
  face.append(layer("sel-frame"));
  if (!tile.image)
    face.append(
      element(
        "span",
        `label t-label${tile.label.length > 9 ? " label-long" : ""}`,
        tile.label,
      ),
    );
  face.append(element("span", "open t-open", "Open"));
  if (action) body.addEventListener("click", () => action(body));
  const bubble = element("span", "bubble bubble-below", tile.label);
  bubble.setAttribute("aria-hidden", "true");
  item.append(body, bubble);
  return item;
}

function pager(items, className) {
  const count = Math.max(className ? 4 : 6, Math.ceil(items.length / PER_PAGE));
  const dots = element("div", "pager-dots");
  const viewport = element("div", "pager-viewport");
  const track = element("div", "pager-track");
  const previous = button("pager-arrow pager-prev", "Previous page");
  const next = button("pager-arrow pager-next", "Next page");
  let page = 0;
  const go = (wanted) => {
    page = Math.max(0, Math.min(count - 1, wanted));
    track.className = `pager-track pager-at-${page}`;
    track.style.setProperty("--page", page);
    [...dots.children].forEach((dot, i) => {
      dot.classList.toggle("pager-dot-on", i === page);
      dot.toggleAttribute("aria-current", i === page);
    });
    [...track.children].forEach((grid, i) => (grid.inert = i !== page));
    previous.hidden = page === 0;
    next.hidden = page === count - 1;
  };
  for (let n = 0; n < count; n++) {
    const dot = button("pager-dot", `Page ${n + 1}`);
    dot.addEventListener("click", () => go(n));
    dots.append(dot);
    const grid = element("ul", `stage-grid${className ? ` ${className}` : ""}`);
    const shown = items.slice(n * PER_PAGE, (n + 1) * PER_PAGE);
    grid.append(
      ...Array.from({ length: PER_PAGE }, (_, i) => shown[i] ?? slot(null)),
    );
    track.append(grid);
  }
  previous.addEventListener("click", () => go(page - 1));
  next.addEventListener("click", () => go(page + 1));
  viewport.append(track);
  go(0);
  return {
    nodes: [dots, viewport, previous, next],
    go,
    step: (by) => go(page + by),
  };
}

function closer(className, label, ...parts) {
  const node = button(`um-close${className}`, label);
  node.append(layer("um-close-bg"), ...parts.map(layer));
  return node;
}

function scrollbar(overlay, scroll, bar, thumb, scale) {
  if (CSS.supports("animation-timeline: scroll()")) return () => {};
  overlay.classList.add("um-js");
  const travel = () => bar.clientHeight - thumb.offsetHeight;
  const update = () => {
    const most = scroll.scrollHeight - scroll.clientHeight;
    bar.style.visibility = most > 0 ? "visible" : "hidden";
    if (most > 0)
      thumb.style.transform = `translateY(${(scroll.scrollTop / most) * travel()}px)`;
  };
  let from = null;
  scroll.addEventListener("scroll", update);
  thumb.addEventListener("pointerdown", (e) => {
    from = { y: e.clientY, top: scroll.scrollTop };
    thumb.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  thumb.addEventListener("pointermove", (e) => {
    if (from)
      scroll.scrollTop =
        from.top +
        ((e.clientY - from.y) / scale() / travel()) *
          (scroll.scrollHeight - scroll.clientHeight);
  });
  for (const type of ["pointerup", "pointercancel"])
    thumb.addEventListener(type, () => (from = null));
  return update;
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function createLauncher(root, getScale) {
  const view = element("div", "launch");
  view.hidden = true;
  view.setAttribute("role", "dialog");
  const wash = layer("launch-wash");
  const card = element("div", "launch-card");
  const icon = layer("launch-icon");
  const splash = layer("launch-splash");
  const tab = element("div", "launch-tab");
  const clip = element("video", "launch-logo");
  Object.assign(clip, {
    muted: true,
    playsInline: true,
    preload: "auto",
    poster: art("launch/wiiu-logo-last.webp"),
  });
  clip.setAttribute("aria-hidden", "true");
  for (const [file, type] of [
    ["wiiu-logo.webm", "video/webm"],
    ["wiiu-logo.mp4", "video/mp4"],
  ]) {
    const source = element("source");
    source.src = art(`launch/${file}`);
    source.type = type;
    clip.append(source);
  }
  tab.append(clip);
  const stage = element("canvas", "launch-pv");
  stage.width = SCREEN.width;
  stage.height = SCREEN.height;
  stage.setAttribute("aria-hidden", "true");
  const note = element("p", "launch-note");
  note.setAttribute("role", "status");
  const homeMenu = element("div", "um-overlay launch-home");
  homeMenu.hidden = true;
  homeMenu.setAttribute("role", "dialog");
  homeMenu.setAttribute("aria-label", "HOME Menu");
  const homeImage = (file) => {
    const node = element("img");
    node.src = art(`home/${file}`);
    node.alt = "";
    node.draggable = false;
    return node;
  };
  const placeAt = (node, left, top, width, height) => {
    Object.assign(node.style, {
      left: `${left}px`,
      top: `${top}px`,
      ...(width ? { width: `${width}px` } : {}),
      ...(height ? { height: `${height}px` } : {}),
    });
    return node;
  };
  const homeUp = element("div", "home-up");
  const homeDown = element("div", "home-down");
  const homeAccount = element("div", "avatar-face home-account");
  placeAt(homeAccount, 20, -6, 112, 112);
  const homeBadge = placeAt(homeImage("network-mark.webp"), 106, 2, 32, 32);
  const homeDate = placeAt(
    element("div", "home-text home-date"),
    127,
    20,
    230,
    64,
  );
  const homeHour = placeAt(
    element("div", "home-text home-time home-hour"),
    276,
    20,
    100,
    64,
  );
  const homeColon = placeAt(
    element("div", "home-text home-time home-colon", ":"),
    377,
    20,
    20,
    64,
  );
  const homeMinute = placeAt(
    element("div", "home-text home-time"),
    398,
    20,
    120,
    64,
  );
  const homeMeridiem = element("span", "home-date-week");
  const homeSettings = placeAt(
    element("div", "home-text home-settings", "Controller\nSettings"),
    1050,
    8,
    200,
    72,
  );
  const homeGuide = placeAt(
    element("div", "home-text home-guide", "Suspended Software"),
    213,
    117,
    854,
    42,
  );
  const homeTitle = placeAt(element("div", "home-title"), 0, 193, 1268, 56);
  homeTitle.append(
    layer("home-app-icon"),
    element("span", "home-text home-app-title", "Project DIVA f 2nd"),
  );
  const buttonSpecs = [
    {
      id: "left",
      file: "button-left",
      label: "Close Software",
      cx: 214.5,
      w: 349,
      h: 123,
    },
    {
      id: "center",
      file: "button-center",
      label: "\ue044 Resume",
      cx: 640,
      w: 437,
      h: 122,
    },
    {
      id: "right",
      file: "button-right",
      label: "Manual",
      cx: 1064.5,
      w: 349,
      h: 122,
    },
  ];
  const homeButtons = {};
  const homeButtonNodes = buttonSpecs.map((spec) => {
    const node = button(
      `home-button home-button-${spec.id}`,
      spec.label.replace("\ue044 ", ""),
    );
    placeAt(
      node,
      spec.cx - spec.w / 2 - 36,
      349 - spec.h / 2 - 39,
      spec.w + 72,
      spec.h + 63,
    );
    node.append(
      homeImage(`${spec.file}.png`),
      placeAt(
        element("span", "home-button-label", spec.label),
        36,
        39,
        spec.w,
        spec.h,
      ),
    );
    if (spec.id === "right")
      node.append(
        placeAt(
          layer("home-button-icon"),
          36 + spec.w / 2 - 102 - 27,
          39 + spec.h / 2 - 27,
          54,
          54,
        ),
      );
    homeButtons[spec.id] = node;
    return node;
  });
  homeUp.append(
    homeImage("home.png"),
    homeAccount,
    homeBadge,
    homeDate,
    homeHour,
    homeColon,
    homeMinute,
    homeSettings,
    homeGuide,
    homeTitle,
    ...homeButtonNodes,
  );
  const homeIcons = [
    ["icon-friends", "Friend List", -521],
    ["icon-miiverse", "Miiverse", -347],
    ["icon-eshop", "Nintendo\neShop", -174],
    ["icon-browser", "Internet\nBrowser", 0],
    ["icon-tvii", "Nintendo TVii", 173],
    ["icon-notifications", "Notifications", 347],
    ["icon-download", "Download\nManagement", 517],
  ];
  for (const [file, label, x] of homeIcons) {
    const entry = element("div", "home-icon");
    entry.setAttribute("aria-hidden", "true");
    placeAt(entry, 640 + x - 98, 562 - 134 + 1, 196, 268);
    entry.append(
      homeImage(`${file}.webp`),
      element("span", "home-icon-label", label),
    );
    homeDown.append(entry);
  }
  homeMenu.append(layer("home-backdrop"), homeUp, homeDown);
  const syncFace = (source) =>
    homeAccount.replaceChildren(
      ...[...source.children].map((child) => child.cloneNode(true)),
    );
  const homeClose = homeButtons.center;
  const wiiuButton = homeButtons.left;
  const homeSound = {};
  const playHome = (name) => {
    homeSound[name] ??= new Audio(art(`home/${name}.ogg`));
    homeSound[name].volume = settings.volume;
    homeSound[name].currentTime = 0;
    homeSound[name].play().catch(() => {});
  };
  card.append(icon, splash);
  view.append(wash, card, stage, tab, note, homeMenu);
  let run = null;

  const rectOf = (from) => {
    const area = root.getBoundingClientRect();
    const box = from.getBoundingClientRect();
    const scale = getScale();
    return {
      left: (box.left - area.left) / scale,
      top: (box.top - area.top) / scale,
      width: box.width / scale,
      height: box.height / scale,
    };
  };

  const px = (box) => ({
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    borderRadius: "18px",
  });
  const full = {
    left: "0px",
    top: "0px",
    width: `${SCREEN.width}px`,
    height: `${SCREEN.height}px`,
    borderRadius: "0px",
  };
  const OPTIONS_BUTTON = 9;
  const BACK_BUTTON = 1;
  const padHeld = new Map();
  let padFrame = 0;

  function watchPad() {
    cancelAnimationFrame(padFrame);
    const pads = () =>
      [...(navigator.getGamepads?.() ?? [])].filter((pad) => pad?.connected);
    for (const pad of pads()) {
      padHeld.set(pad.index, Boolean(pad.buttons[OPTIONS_BUTTON]?.pressed));
      padHeld.set(
        `${pad.index}:back`,
        Boolean(pad.buttons[BACK_BUTTON]?.pressed),
      );
    }
    const poll = () => {
      for (const pad of pads()) {
        const down = Boolean(pad.buttons[OPTIONS_BUTTON]?.pressed);
        const was = padHeld.get(pad.index);
        padHeld.set(pad.index, down);
        if (down && !was) toggleHome();
        const back = Boolean(pad.buttons[BACK_BUTTON]?.pressed);
        const backWas = padHeld.get(`${pad.index}:back`);
        padHeld.set(`${pad.index}:back`, back);
        if (back && !backWas && homeOpen) closeHome();
      }
      padFrame = requestAnimationFrame(poll);
    };
    padFrame = requestAnimationFrame(poll);
  }

  let homeOpen = false;
  let homeTimer = 0;

  function openHome() {
    const mine = run;
    if (!mine?.ready || mine.closing || homeOpen) return;
    homeOpen = true;
    clearTimeout(homeTimer);
    mine.player.pause();
    mine.menu?.setSuspended(true);
    const now = new Date();
    homeDate.replaceChildren(
      element(
        "span",
        "home-date-day",
        `${now.getMonth() + 1}/${now.getDate()}`,
      ),
      element(
        "span",
        "home-date-week",
        ` (${now.toLocaleDateString("en-US", { weekday: "short" })})`,
      ),
    );
    homeHour.textContent = String(now.getHours() % 12 || 12);
    homeMeridiem.textContent = now.getHours() < 12 ? " a.m." : " p.m.";
    homeMinute.replaceChildren(
      String(now.getMinutes()).padStart(2, "0"),
      homeMeridiem,
    );
    homeMenu.hidden = false;
    homeMenu.classList.remove("is-closing");
    homeMenu.classList.add("is-open");
    playHome("appear");
    selectHomeButton(homeClose);
  }

  function closeHome(resume = true) {
    if (!homeOpen) return;
    homeOpen = false;
    playHome(resume ? "disappear" : "decide");
    homeMenu.classList.remove("is-open");
    homeMenu.classList.add("is-closing");
    homeTimer = setTimeout(() => {
      homeMenu.hidden = true;
      homeMenu.classList.remove("is-closing");
    }, 260);
    run?.menu?.setSuspended(false);
    if (resume) run?.player?.resume();
  }

  function toggleHome() {
    if (!run || run.closing) return;
    if (homeOpen) closeHome();
    else openHome();
  }

  const homeOrder = [homeButtons.left, homeButtons.center, homeButtons.right];
  function selectHomeButton(target) {
    for (const node of homeOrder)
      node.classList.toggle("is-selected", node === target);
    target.focus({ preventScroll: true });
  }
  for (const node of homeOrder)
    node.addEventListener("pointerenter", () => selectHomeButton(node));
  window.addEventListener("keydown", (e) => {
    if (!homeOpen || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    const current = homeOrder.findIndex((node) =>
      node.classList.contains("is-selected"),
    );
    selectHomeButton(
      homeOrder[
        Math.max(
          0,
          Math.min(
            homeOrder.length - 1,
            current + (e.key === "ArrowRight" ? 1 : -1),
          ),
        )
      ],
    );
    e.preventDefault();
  });
  homeClose.addEventListener("click", () => closeHome());
  for (const target of [wiiuButton, homeClose])
    target.addEventListener("pointerenter", () => playHome("cursor"));
  wiiuButton.addEventListener("click", () => {
    closeHome(false);
    close();
  });

  async function close() {
    const mine = run;
    if (!mine || mine.closing) return;
    mine.closing = true;
    cancelAnimationFrame(padFrame);
    homeOpen = false;
    homeMenu.hidden = true;
    mine.player?.stop();
    if (prefersStill() || !mine.from) return reset();
    const fade = (target, duration, from = 1, to = 0) =>
      target.animate([{ opacity: from }, { opacity: to }], {
        duration,
        easing: "ease-in",
        fill: "forwards",
      });
    mine.menu?.hide();
    view.querySelectorAll(".launch-pv").forEach((canvas) => fade(canvas, 220));
    await sleep(240);
    if (run !== mine) return;
    fade(splash, 360);
    fade(wash, 440);
    const shrink = card.animate([full, px(rectOf(mine.from))], {
      duration: 460,
      easing: "cubic-bezier(0.3, 0, 0.15, 1)",
      fill: "forwards",
    });
    await shrink.finished.catch(() => {});
    if (run === mine) reset();
  }

  function reset() {
    cancelAnimationFrame(padFrame);
    const { player, menu } = run ?? {};
    run = null;
    player?.dispose();
    menu?.dispose();
    view
      .getAnimations({ subtree: true })
      .forEach((animation) => animation.cancel());
    homeOpen = false;
    homeMenu.hidden = true;
    view.hidden = true;
    root.classList.remove("is-launching");
    view.style.opacity = "";
    stage.style.opacity = "0";
    note.textContent = "";
  }

  async function perform(tile, alive, mine) {
    const base = import.meta.env.BASE_URL;
    const [{ createPvPlayer }, { createStartMenu }] = await Promise.all([
      import("../../pv/pvPlayer.js"),
      import("../../pv/startMenu.js"),
    ]);
    if (!alive()) return;
    const player = createPvPlayer({ base, canvas: stage, song: tile.pv.song });
    mine.player = player;
    const [, menu] = await Promise.all([
      player.load(),
      createStartMenu({ base, host: view }),
    ]);
    if (!alive()) return menu.dispose();
    mine.menu = menu;
    mine.ready = true;
    note.textContent = "";
    const difficulty = await menu.choose();
    if (!alive() || !difficulty) return;
    player.setDifficulty(difficulty);
    stage.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 400,
      fill: "forwards",
    });
    await menu.hide();
    if (!alive()) return;
    mine.playing = true;
    await player.play();
    mine.playing = false;
  }

  async function show(tile, alive, mine) {
    if (!tile.pv) return;
    await perform(tile, alive, mine).catch((error) => {
      console.error("The PV failed to load", error);
      if (alive())
        note.textContent = "Couldn't load the video. Check your connection.";
    });
    if (alive() && note.textContent) await sleep(2600);
  }

  async function start(tile, from) {
    if (run) return;
    const mine = (run = {});
    const alive = () => run === mine && !mine.closing;
    mine.from = from;
    icon.style.backgroundImage =
      from.querySelector(".icon-art")?.style.backgroundImage ?? "";
    splash.style.backgroundImage = `url("${tile.launch}")`;
    root.classList.add("is-launching");
    view.hidden = false;
    view.style.opacity = "1";
    splash.getAnimations().forEach((animation) => animation.cancel());
    splash.style.opacity = "0";
    tab.style.opacity = "0";
    clip.pause();
    clip.currentTime = 0;
    wash.style.opacity = "0";

    watchPad();

    if (prefersStill()) {
      Object.assign(card.style, full);
      splash.style.opacity = "1";
      tab.style.opacity = "1";
      await sleep(1600);
      if (!alive()) return;
      await show(tile, alive, mine);
      if (alive() && !mine.closing) reset();
      return;
    }

    const grow = card.animate([px(rectOf(from)), full], {
      duration: 460,
      easing: "cubic-bezier(0.3, 0, 0.15, 1)",
      fill: "forwards",
    });
    wash.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 420,
      easing: "ease-in",
      fill: "forwards",
    });
    await sleep(240);
    if (!alive()) return;
    splash.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 360,
      easing: "ease-out",
      fill: "forwards",
    });
    await grow.finished.catch(() => {});
    if (!alive()) return;
    tab.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 160,
      fill: "forwards",
    });
    clip.play().catch(() => {});
    await Promise.race([
      new Promise((done) =>
        clip.addEventListener("ended", done, { once: true }),
      ),
      sleep(3200),
    ]);
    await sleep(350);
    if (!alive()) return;
    await tab
      .animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 160,
        fill: "forwards",
      })
      .finished.catch(() => {});
    await sleep(500);
    if (!alive()) return;
    await show(tile, alive, mine);
    if (!alive() || mine.closing) return;
    await view
      .animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 380,
        easing: "ease-in",
        fill: "forwards",
      })
      .finished.catch(() => {});
    if (alive() && !mine.closing) reset();
  }

  return {
    node: view,
    start,
    syncFace,
    cancel() {
      if (!run) return false;
      toggleHome();
      return true;
    },
  };
}

export function createWiiUMenu() {
  const node = element("div", "wiiu");
  node.setAttribute("role", "group");
  node.setAttribute("aria-label", "Wii U menu");
  node.inert = true;
  let scale = 1;
  let dialog = null;
  let current = "home";
  let pending = 0;
  let request;
  let applied = "";
  let keyboard = false;
  const focus = (target) => keyboard && target?.focus({ preventScroll: true });
  window.addEventListener("keydown", () => (keyboard = true), true);
  window.addEventListener("pointerdown", () => (keyboard = false), true);

  const video = element("video", "wiiu-video");
  Object.assign(video, {
    muted: true,
    loop: true,
    playsInline: true,
    preload: "auto",
    autoplay: !prefersStill(),
    poster: art("bg.jpg"),
    src: art("bg.mp4"),
  });
  video.setAttribute("aria-hidden", "true");
  video.setAttribute("disablepictureinpicture", "");

  const home = element("div", "view home-view");
  const folder = element("div", "view folder-view");
  folder.hidden = true;

  function open(overlay, opener) {
    clearTimeout(pending);
    overlay.hidden = false;
    overlay.classList.remove("is-closing");
    overlay.classList.add("is-open");
    dialog = { overlay, opener };
    for (const view of Object.values(views)) view.inert = true;
    focus(overlay.querySelector(".um-close, .pd-back"));
    overlay.refresh?.();
  }

  function shut(immediately) {
    if (!dialog) return;
    const { overlay, opener } = dialog;
    dialog = null;
    for (const view of Object.values(views)) view.inert = false;
    overlay.classList.remove("is-open");
    const gone = () => {
      overlay.hidden = true;
      overlay.classList.remove("is-closing");
    };
    if (immediately) return gone();
    overlay.classList.add("is-closing");
    pending = setTimeout(gone, 260);
    if (keyboard) focus(opener);
    else document.activeElement?.blur();
  }

  function enter(name, from) {
    const root = node.classList;
    const goingIn = name !== "home";
    const finish = () => {
      root.remove("leave-home", "leave-folder");
      node.querySelector(".opening")?.classList.remove("opening");
      current = name;
      for (const [key, view] of Object.entries(views))
        view.hidden = key !== name;
      if (name === "webrings") loadRings();
      focus(
        views[name].querySelector(
          name === "webrings" ? ".um-close" : ".slot button",
        ),
      );
    };
    if (prefersStill()) return finish();
    from.classList.add("opening");
    root.add(goingIn ? "leave-home" : "leave-folder");
    pending = setTimeout(finish, goingIn ? 130 : 260);
  }

  const settings = element("div", "um-overlay");
  settings.hidden = true;
  settings.setAttribute("role", "dialog");
  settings.setAttribute("aria-label", "User settings");
  const shade = layer("um-backdrop");
  const panel = element("div", "um-panel");
  const info = element("div", "um-info");
  const row = element("div", "um-row");
  const column = element("div", "um-col um-col-name");
  const nickname = element("span", "um-value", "Loading");
  column.append(element("span", "um-label", "Nickname"), nickname);
  row.append(column);
  info.append(row);
  const body = element("div", "um-body");
  const scroll = element("div", "um-scroll");
  scroll.tabIndex = 0;
  const list = element("ul", "um-list");
  for (const card of profile.cards) {
    const item = element("li", "um-card");
    const facts = element("dl", "um-facts");
    for (const [name, value] of card.rows)
      facts.append(element("dt", "", name), element("dd", "", value));
    item.append(element("h3", "um-card-title", card.title), facts);
    list.append(item);
  }
  const discord = element("li");
  discord.append(
    link(
      "um-btn",
      `https://discord.com/users/${profile.discordId}`,
      "Discord Profile",
    ),
  );
  list.append(discord);
  scroll.append(list);
  const bar = layer("um-bar");
  const thumb = element("span", "um-thumb");
  thumb.append(element("span", "um-grip"));
  bar.append(element("span", "um-track"), thumb);
  body.append(scroll, bar);
  panel.append(element("h2", "um-title", "User Settings"), info, body);
  const settingsClose = closer(
    "",
    "Close user settings",
    "um-key-x",
    "um-key-b",
  );
  settings.append(shade, panel, settingsClose);
  settings.refresh = scrollbar(settings, scroll, bar, thumb, () => scale);
  shade.addEventListener("click", () => shut());
  settingsClose.addEventListener("click", () => shut());

  const projectDialogs = projects.map((project) => {
    const overlay = element("div", "um-overlay pd-overlay");
    overlay.hidden = true;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", project.label);
    const backdrop = layer("um-backdrop");
    const sheet = element("div", "pd-panel");
    const content = element("div", "pd-body");
    const picture = element("span", "pd-pic");
    picture.style.backgroundImage = `url("${project.image}"), url("${art("icon-checker.png")}")`;
    picture.setAttribute("role", "img");
    picture.setAttribute("aria-label", project.label);
    const words = element("div", "pd-text");
    words.append(element("p", "", project.description));
    if (project.details) {
      const details = element("ul", "pd-details");
      details.append(...project.details.map((line) => element("li", "", line)));
      words.append(details);
    }
    content.append(picture, words);
    const actions = element("div", "pd-actions");
    const back = button("pd-back");
    back.textContent = "Back";
    if (project.href)
      actions.append(link("um-btn pd-btn", project.href, project.linkLabel));
    actions.append(back);
    sheet.append(element("h2", "pd-title", project.label), content, actions);
    overlay.append(backdrop, sheet);
    backdrop.addEventListener("click", () => shut());
    back.addEventListener("click", () => shut());
    return overlay;
  });

  const stage = element("div", "stage");
  const avatar = element("div", "stage-avatar");
  const avatarButton = button("avatar-btn", "Open user settings");
  const face = element("span", "avatar-face");
  const placeholder = layer("");
  placeholder.style.backgroundImage = `url("${art("avatar.png")}")`;
  face.append(placeholder);
  avatarButton.append(face);
  avatar.append(avatarButton);
  avatarButton.addEventListener("click", () => open(settings, avatarButton));
  const main = pager(
    tiles.map((tile) =>
      slot(
        tile,
        tile.opens
          ? (from) => enter(tile.opens, from)
          : tile.launch
            ? (from) => launcher.start(tile, from)
            : null,
      ),
    ),
  );
  const strip = layer("dock");
  strip.append(
    ...dock.map((name) => {
      const icon = element("span", "dock-btn");
      icon.style.backgroundImage = `url("${art(`menu/dock-${name}.png`)}")`;
      return icon;
    }),
  );
  stage.append(avatar, ...main.nodes, strip);
  home.append(stage);

  const shelf = element("div", "stage");
  const inside = pager(
    projects.map((project, i) =>
      slot({ ...project, contain: true, href: null }, (from) =>
        open(projectDialogs[i], from),
      ),
    ),
    "folder-page",
  );
  shelf.append(element("h1", "folder-name", "Projects"), ...inside.nodes);
  const leave = closer(
    " folder-back",
    "Back to the Wii U menu",
    "folder-arrow",
  );
  leave.addEventListener("click", () => enter("home", leave));
  folder.append(layer("folder-bg"), shelf, leave);

  const rings = element("div", "view folder-view rings-view");
  rings.hidden = true;
  const room = element("div", "stage");
  const grid = element("ul", "rings");
  const frames = webrings.map(({ id, name }) => {
    const card = element("li", "ring-card");
    const frame = element("iframe");
    frame.title = name;
    frame.setAttribute(
      "sandbox",
      "allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation",
    );
    frame.addEventListener(
      "pointerenter",
      () => (pointer.style.visibility = "hidden"),
    );
    card.append(element("h2", "", name), frame);
    grid.append(card);
    return { frame, id };
  });
  const loadRings = () => {
    for (const { frame, id } of frames)
      if (!frame.src)
        frame.src = `${import.meta.env.BASE_URL}webring/ring.html?ring=${id}`;
  };
  room.append(grid, element("h1", "folder-name", "Webrings"));
  const out = closer(" folder-back", "Back to the Wii U menu", "folder-arrow");
  out.addEventListener("click", () => enter("home", out));
  rings.append(layer("folder-bg"), room, out);
  const views = { home, projects: folder, webrings: rings };

  const launcher = createLauncher(node, () => scale);
  launcher.syncFace(face);
  const pointer = layer("pointer");
  node.append(
    video,
    home,
    folder,
    rings,
    settings,
    ...projectDialogs,
    launcher.node,
    pointer,
  );

  node.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const area = node.getBoundingClientRect();
    const held = pointer.classList.contains("pointer-hold");
    const [x, y] = held ? [42, 18] : [36, 5];
    node.classList.add("has-pointer");
    pointer.style.visibility = "visible";
    pointer.style.transform = `translate(${(e.clientX - area.left) / scale - x}px, ${(e.clientY - area.top) / scale - y}px)`;
  });
  node.addEventListener(
    "pointerleave",
    () => (pointer.style.visibility = "hidden"),
  );
  thumb.addEventListener("pointerdown", () =>
    pointer.classList.add("pointer-hold"),
  );
  window.addEventListener("pointerup", () =>
    pointer.classList.remove("pointer-hold"),
  );
  window.addEventListener("keydown", (e) => {
    if (
      node.inert ||
      dialog ||
      (e.key !== "ArrowLeft" && e.key !== "ArrowRight")
    )
      return;
    ({ home: main, projects: inside })[current]?.step(
      e.key === "ArrowRight" ? 1 : -1,
    );
  });

  async function refreshUser() {
    request?.abort();
    request = new AbortController();
    try {
      const response = await fetch(
        `https://api.lanyard.rest/v1/users/${profile.discordId}`,
        { signal: request.signal },
      );
      const { data } = await response.json();
      const user = data.discord_user;
      nickname.textContent = user.global_name || user.username;
      if (user.avatar) {
        const base = layer("");
        base.style.backgroundImage = `url("${art("avatar-base.png")}")`;
        const photo = element("img");
        photo.alt = "";
        photo.src = `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=256`;
        const shine = layer("");
        shine.style.backgroundImage = `url("${art("avatar-spec.png")}")`;
        photo.addEventListener("error", () => {
          face.replaceChildren(placeholder);
          launcher.syncFace(face);
        });
        face.replaceChildren(base, photo, shine);
        launcher.syncFace(face);
      }
    } catch (error) {
      if (error.name === "AbortError") return;
      console.error(error);
      if (nickname.textContent === "Loading")
        nickname.textContent = "Unavailable";
    }
  }

  refreshUser();

  return {
    node,
    place(transform, size) {
      node.style.visibility = transform ? "" : "hidden";
      if (!transform) return;
      scale = size;
      if (transform !== applied) node.style.transform = applied = transform;
    },
    power(on) {
      if (node.classList.contains("is-front") === on) return;
      node.classList.toggle("is-front", on);
      node.inert = !on;
      if (on) {
        refreshUser();
        focus(avatarButton);
      } else {
        node.classList.remove("has-pointer");
        pointer.style.visibility = "hidden";
      }
    },
    back() {
      if (launcher.cancel()) return true;
      if (dialog) shut();
      else if (current !== "home")
        enter("home", views[current].querySelector(".um-close"));
      else return false;
      return true;
    },
  };
}
