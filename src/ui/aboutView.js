import * as THREE from "three";
import { about } from "../data/about.js";
import { spring } from "../character/motion.js";
import {
  aeroWindow,
  backButton,
  chip,
  closeOnClickAway,
  element,
  place,
  prefersStill,
  scaleWithScreen,
  screenRect,
  touchable,
} from "./dom.js";
import { linkIcons } from "./linkIcons.js";
import { createPresence } from "./presence.js";

const HEIGHT = 8.8;
const FOCUS = new THREE.Vector3(0, 5.55, 0.5);
const SWING = -36;
const LIFT = 7;
const ROLL = 4.5;
const CLOSE_MS = 430;

function artwork(name, alt, className) {
  const frame = element("div", className);
  const image = element("img");
  image.src = `${import.meta.env.BASE_URL}images/about/${name}.webp`;
  image.alt = alt;
  image.addEventListener("error", () =>
    frame.replaceChildren(element("p", "missing", "This picture didn't load.")),
  );
  frame.append(image);
  return frame;
}

function externalLink({ label, href }) {
  const item = element("li");
  const link = element("a", "about-link");
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener";
  const lens = element("span", "lens");
  lens.setAttribute("aria-hidden", "true");
  const mark = linkIcons[label];
  if (mark) {
    lens.style.setProperty("--brand", mark.color);
    lens.innerHTML = `<svg viewBox="0 0 24 24"><path d="${mark.path}"/></svg>`;
  }
  link.append(lens, element("span", "", label));
  item.append(link);
  return item;
}

export function createAboutView({ container, onZoom }) {
  const open = element("button", "shelf-spot me-spot");
  open.type = "button";
  open.hidden = true;
  open.setAttribute("aria-label", about.title);
  open.append(
    chip(
      about.title,
      '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c1-4 4-6 7.5-6s6.5 2 7.5 6"/>',
    ),
  );

  const back = backButton();
  back.classList.add("about-back");

  const card = element("div", "about-stack");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-labelledby", "about-title");
  card.hidden = true;
  scaleWithScreen(card);
  const intro = aeroWindow(about.title, "aqua");
  intro.node.classList.add("intro");
  intro.heading.id = "about-title";
  const { body } = intro;
  const hero = element("div", "hero");
  const words = element("div", "hero-words");
  words.append(
    element("p", "hero-name", about.name),
    element("p", "hero-tagline", about.tagline),
  );
  hero.append(words);

  const facts = element("dl");
  for (const { label, tags } of about.facts) {
    const values = element("dd");
    values.append(...tags.map((tag) => element("span", "tag", tag)));
    facts.append(element("dt", "", label), values);
  }

  const tiles = element("div", "tiles");
  for (const tile of about.favourites.tiles) {
    const figure = element("figure", `tile${tile.wide ? " wide" : ""}`);
    const caption = element("figcaption");
    caption.append(element("strong", "", tile.title));
    if (tile.text) caption.append(element("span", "", tile.text));
    figure.append(artwork(tile.image, tile.alt, "tile-art"), caption);
    tiles.append(figure);
  }

  const skills = element("ul", "skills");
  skills.append(...about.skills.items.map((item) => element("li", "", item)));

  body.append(
    hero,
    ...about.paragraphs.map((text) => element("p", "", text)),
    facts,
    element("h3", "", about.favourites.heading),
    tiles,
    element("p", "footnote", about.favourites.footnote),
    element("h3", "", about.skills.heading),
    skills,
    artwork(about.skills.image, about.skills.alt, "meme"),
  );
  const presence = about.discordId ? createPresence(about.discordId) : null;
  card.append(intro.node, ...(presence?.windows ?? []));
  if (about.links.length) {
    const find = aeroWindow("Stalk me", "aqua");
    const list = element("ul", "about-links");
    list.append(...about.links.map(externalLink));
    find.body.append(list);
    card.append(find.node);
  }
  container.append(open, back, card);

  let character;
  let zoomed = false;
  let available = true;
  let amount = 0;
  let clock = 0;
  const travel = spring(0.85, 0.78);
  const pointer = new THREE.Vector2();
  const eased = new THREE.Vector2();
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse")
      pointer.set(
        (e.clientX / window.innerWidth) * 2 - 1,
        (e.clientY / window.innerHeight) * 2 - 1,
      );
  });

  const refresh = () => (open.hidden = !character || zoomed || !available);

  let closing;
  const leaving = [card, back];

  function reveal(value) {
    clearTimeout(closing);
    for (const node of leaving) {
      node.classList.remove("closing");
      node.inert = false;
    }
    if (value || prefersStill()) {
      for (const node of leaving) node.hidden = !value;
      return;
    }
    for (const node of leaving) {
      node.classList.add("closing");
      node.inert = true;
    }
    closing = setTimeout(() => {
      for (const node of leaving) {
        node.hidden = true;
        node.classList.remove("closing");
      }
    }, CLOSE_MS);
  }

  function setZoomed(value, moveFocus = true) {
    if (value === zoomed) return;
    zoomed = value;
    reveal(value);
    if (value) presence?.start();
    else presence?.stop();
    refresh();
    onZoom(value);
    if (moveFocus) (value ? back : open).focus({ preventScroll: true });
  }

  let subject;
  closeOnClickAway(
    container,
    () => (zoomed ? subject : null),
    () => setZoomed(false, false),
  );
  open.addEventListener("click", () => setZoomed(true));
  back.addEventListener("click", () => setZoomed(false));
  window.addEventListener(
    "keydown",
    (e) => e.key === "Escape" && zoomed && setZoomed(false),
  );

  const bounds = new THREE.Box3(
    new THREE.Vector3(-1.9, 0.2, -1),
    new THREE.Vector3(1.9, HEIGHT, 2),
  );

  function update({ camera, view, dt, still, width, height }) {
    if (!character) return;
    const wanted = zoomed ? 1 : 0;
    if (still) {
      amount = wanted;
      travel.value = wanted;
    } else {
      for (let left = dt; left > 0; left -= 1 / 120)
        travel.step(wanted, Math.min(left, 1 / 120));
      amount = travel.value;
      clock += dt;
      eased.lerp(pointer, 1 - Math.exp(-dt * 4));
    }
    const tall = camera.aspect <= 1.2;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = tall
      ? Math.max(13 / (2 * half), 6 / (2 * half * camera.aspect))
      : Math.max(7.2 / (2 * half), 8 / (2 * half * camera.aspect));
    const focus = character.root.position.clone().add(FOCUS);
    const drift = still ? 0 : Math.sin(clock * 0.33);
    const close = new THREE.Spherical(
      distance + 0.25 * drift,
      THREE.MathUtils.degToRad(90 - LIFT + eased.y * 3),
      THREE.MathUtils.degToRad(
        (tall ? SWING * 0.6 : SWING) + 2.5 * drift + eased.x * 6,
      ),
    );
    const from = new THREE.Spherical().setFromVector3(
      camera.position.clone().sub(focus),
    );
    const mix = (a, b) => THREE.MathUtils.lerp(a, b, amount);
    camera.position
      .setFromSpherical(
        new THREE.Spherical(
          mix(from.radius, close.radius),
          mix(from.phi, close.phi),
          mix(from.theta, close.theta),
        ),
      )
      .add(focus);
    camera.lookAt(view.look.clone().lerp(focus, amount));
    camera.rotateZ(THREE.MathUtils.degToRad(tall ? ROLL * 0.6 : ROLL) * amount);
    const across = mix(view.offset, tall ? 0 : -width * 0.25);
    camera.setViewOffset(
      width,
      height,
      -across,
      tall ? height * 0.2 * amount : 0,
      width,
      height,
    );
    camera.updateMatrixWorld();
    subject = screenRect(
      bounds,
      character.root.matrixWorld,
      camera,
      width,
      height,
    );
    if (!open.hidden) place(open, touchable(subject));
  }

  return {
    update,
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
