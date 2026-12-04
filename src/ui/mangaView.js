import * as THREE from "three";
import { createWalkRoute, walkPath } from "../character/walkRoute.js";
import { createPlatform } from "../scene/environment.js";
import { edgeTab, element, place, screenRect } from "./dom.js";

const SPOT = new THREE.Vector3(33, 0, -2.4);
const STANDING = new THREE.Vector3(21.6, 0, 1.2);
const MARGIN = 12;
const STONE = { radius: 0.6, spacing: 1.75, leaving: 4.45, arriving: 2.95 };

function walkway() {
  const group = new THREE.Group();
  const stones = Array.from({ length: 12 }, () => {
    const stone = createPlatform(STONE.radius, 1.1, 0.8, 0);
    stone.visible = false;
    group.add(stone);
    return stone;
  });
  let laid = "";

  function lay(home, homeYaw) {
    if (laid === `${home} ${homeYaw}`) return;
    laid = `${home} ${homeYaw}`;
    const open = [];
    let length = 0;
    let last = null;
    for (let i = 0; i <= 400; i++) {
      const at = walkPath(i / 400, home, homeYaw, STANDING);
      const clear =
        Math.hypot(at.x - home, at.z) > STONE.leaving &&
        Math.hypot(at.x - STANDING.x, at.z - STANDING.z) > STONE.arriving;
      if (clear && last) length += Math.hypot(at.x - last.x, at.z - last.z);
      if (clear) open.push({ ...at, length });
      last = clear ? at : null;
    }
    const count = Math.min(
      stones.length,
      Math.round(length / STONE.spacing) + 1,
    );
    stones.forEach((stone, k) => {
      stone.visible = k < count && open.length > 0;
      if (!stone.visible) return;
      const wanted = count > 1 ? (length * k) / (count - 1) : length / 2;
      const spot = open.find((point) => point.length >= wanted) ?? open.at(-1);
      stone.position.set(spot.x, 0, spot.z);
    });
  }

  return { group, lay };
}

export function createMangaView({ container, scene, bookcase, onZoom }) {
  bookcase.group.position.copy(SPOT);
  bookcase.group.rotation.y = -0.2;
  const landing = createPlatform(2.2);
  landing.position.copy(STANDING);
  const path = walkway();
  scene.add(bookcase.group, landing, path.group);

  const open = edgeTab("My manga", "right");
  const homeTab = edgeTab("Home", "left");

  const popup = element("div", "aero-popup");
  popup.id = "manga-popup";
  popup.setAttribute("role", "tooltip");
  popup.hidden = true;
  const title = element("h2");
  const facts = element("p");
  const released = element("p", "credit");
  popup.append(title, facts, released);
  container.append(open, homeTab, popup);

  const journey = createWalkRoute(STANDING);
  let character;
  let zoomed = false;
  let available = true;
  let elsewhere = false;
  let shown = null;

  const books = bookcase.books.map(({ object, series, book }) => {
    const button = element("button", "console-spot");
    button.type = "button";
    button.hidden = true;
    const name = book.volume
      ? `${series.title}, volume ${book.volume}`
      : series.title;
    button.setAttribute("aria-label", name);
    button.setAttribute("aria-describedby", popup.id);
    object.geometry.computeBoundingBox();
    const entry = {
      object,
      series,
      book,
      button,
      rest: object.position.clone(),
      out: 0,
    };
    entry.home = new THREE.Matrix4();
    button.addEventListener("pointerenter", () => show(entry));
    button.addEventListener(
      "pointerleave",
      (e) => e.pointerType === "mouse" && shown === entry && show(null),
    );
    button.addEventListener("focus", () => show(entry));
    button.addEventListener("blur", () => shown === entry && show(null));
    button.addEventListener("click", () => show(entry));
    container.append(button);
    return entry;
  });

  function show(entry) {
    shown = entry;
    if (entry) {
      title.textContent = entry.series.title;
      facts.textContent = [
        entry.book.volume && `Volume ${entry.book.volume}`,
        entry.series.author,
      ]
        .filter(Boolean)
        .join(" by ");
      released.textContent = entry.series.released
        ? `First released ${entry.series.released}`
        : "";
    }
    popup.hidden = !entry;
  }

  const refresh = () =>
    (open.hidden = !character || zoomed || !available || journey.away);

  function setZoomed(value) {
    if (value === zoomed) return;
    zoomed = value;
    journey.go(value);
    homeTab.hidden = !value;
    if (!value) show(null);
    else if (!elsewhere) {
      elsewhere = true;
      onZoom(true);
    }
    refresh();
    const next = value ? homeTab : open;
    if (!next.hidden) next.focus({ preventScroll: true });
  }

  open.addEventListener("click", () => setZoomed(true));
  homeTab.addEventListener("click", () => setZoomed(false));
  window.addEventListener(
    "keydown",
    (e) => e.key === "Escape" && zoomed && setZoomed(false),
  );

  function walk({ dt, still, home, homeYaw }) {
    if (!character) return;
    path.lay(home, homeYaw);
    const step = journey.update({
      dt,
      still,
      home,
      homeYaw,
      walking: character.walking,
    });
    character.root.position.set(step.x, 0, step.z);
    character.root.rotation.y = step.yaw;
    character.stride(step);
  }

  function update({ camera, view, dt, still, width, height }) {
    const amount = journey.progress;
    const tall = camera.aspect <= 1.2;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const { size } = bookcase;
    const leftEdge = STANDING.x - 2.8;
    const rightEdge = SPOT.x + size.width / 2 + 0.6;
    const focus = new THREE.Vector3(
      tall ? SPOT.x : (leftEdge + rightEdge) / 2,
      size.height / 2 - 0.35,
      SPOT.z + 1,
    );
    const span = tall ? size.width + 0.8 : rightEdge - leftEdge;
    const distance = Math.max(
      span / (2 * half * camera.aspect),
      (size.height + 3.1) / (2 * half),
    );
    const close = focus
      .clone()
      .add(
        new THREE.Vector3(
          Math.sin(-0.1) * distance,
          distance * 0.05,
          Math.cos(-0.1) * distance,
        ),
      );
    if (amount > 0.001) {
      const look = view.look.clone().lerp(focus, amount);
      camera.position.lerp(close, amount);
      const transit = Math.sin(Math.PI * amount);
      if (character)
        look.x = THREE.MathUtils.lerp(
          look.x,
          character.root.position.x + 2,
          transit * 0.65,
        );
      look.y = THREE.MathUtils.lerp(look.y, 6.3, transit);
      camera.position.x = THREE.MathUtils.lerp(
        camera.position.x,
        look.x,
        transit * 0.65,
      );
      camera.position.add(
        camera.position
          .clone()
          .sub(look)
          .normalize()
          .multiplyScalar(11 * transit),
      );
      camera.lookAt(look);
      camera.setViewOffset(
        width,
        height,
        -view.offset * (1 - amount),
        0,
        width,
        height,
      );
      camera.updateMatrixWorld();
    }

    bookcase.group.updateWorldMatrix(true, true);

    const browsing = zoomed && journey.arrived;
    const { smoothstep } = THREE.MathUtils;
    for (const entry of books) {
      const goal = shown === entry ? 1 : 0;
      entry.out = still
        ? goal
        : THREE.MathUtils.clamp(
            entry.out + Math.sign(goal - entry.out) * dt * 2.6,
            0,
            1,
          );
      const slide = smoothstep(entry.out, 0, 0.55);
      const spin = smoothstep(entry.out, 0.3, 1);
      entry.object.position.set(
        entry.rest.x,
        entry.rest.y + 0.12 * slide,
        entry.rest.z + 2.5 * slide,
      );
      entry.object.rotation.y = -(Math.PI / 2) * spin;
      entry.object.scale.setScalar(1 + 0.14 * spin);
      entry.object.updateWorldMatrix(true, false);
      entry.button.hidden = !browsing;
      if (!browsing) continue;
      entry.home
        .compose(entry.rest, new THREE.Quaternion(), new THREE.Vector3(1, 1, 1))
        .premultiply(bookcase.frame.matrixWorld);
      const front = new THREE.Box3(
        entry.object.geometry.boundingBox.min
          .clone()
          .setZ(entry.object.geometry.boundingBox.max.z),
        entry.object.geometry.boundingBox.max.clone(),
      );
      place(entry.button, screenRect(front, entry.home, camera, width, height));
    }

    if (shown) {
      const rect = screenRect(
        shown.object.geometry.boundingBox,
        shown.object.matrixWorld,
        camera,
        width,
        height,
      );
      const middle = rect.left + rect.width / 2;
      const left = THREE.MathUtils.clamp(
        middle - popup.offsetWidth / 2,
        MARGIN,
        width - popup.offsetWidth - MARGIN,
      );
      const above = rect.top - popup.offsetHeight - 16;
      const below = above < MARGIN;
      popup.classList.toggle("below", below);
      popup.style.left = `${left}px`;
      popup.style.top = `${below ? rect.top + rect.height + 16 : above}px`;
      popup.style.setProperty(
        "--tail",
        `${THREE.MathUtils.clamp(middle - left, 24, popup.offsetWidth - 24)}px`,
      );
    }
    if (elsewhere && !zoomed && !journey.away) {
      elsewhere = false;
      onZoom(false);
    }
    refresh();
  }

  return {
    walk,
    update,
    get active() {
      return zoomed || journey.away;
    },
    setCharacter(loaded) {
      character = loaded;
      refresh();
    },
    setAvailable(value) {
      available = value;
      refresh();
    },
  };
}
