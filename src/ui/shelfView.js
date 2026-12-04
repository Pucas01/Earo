import * as THREE from "three";
import { consoleInfo } from "../data/consoles.js";
import {
  backButton,
  chip,
  closeOnClickAway,
  element,
  place,
  screenRect,
  touchable,
  union,
} from "./dom.js";

const HOVER_LIFT = 0.16;
const MARGIN = 12;

export function createShelfView({ container, tv, onZoom }) {
  const open = element("button", "shelf-spot");
  open.type = "button";
  open.append(
    chip(
      "Take a closer look",
      '<circle cx="10" cy="10" r="6"/><path d="M14.5 14.5 20 20"/>',
    ),
  );
  let hovering = false;
  let warmth = 0;
  open.addEventListener(
    "pointerenter",
    (e) => (hovering = e.pointerType === "mouse"),
  );
  open.addEventListener("pointerleave", () => (hovering = false));

  const back = backButton();

  const popup = element("div", "aero-popup");
  popup.id = "console-popup";
  popup.setAttribute("role", "tooltip");
  popup.hidden = true;
  const title = element("h2");
  const facts = element("p");
  const credit = element("p", "credit");
  popup.append(title, facts, credit);

  const notice = element("p", "shelf-notice");
  notice.setAttribute("role", "status");
  notice.hidden = true;

  container.append(open, back, popup, notice);

  let zoomed = false;
  let amount = 0;
  let shown = null;
  const spots = [];

  function show(spot) {
    shown = spot;
    if (spot) {
      const info = consoleInfo[spot.id];
      title.textContent = info.name;
      facts.textContent = info.facts;
      credit.textContent = info.credit;
    }
    popup.hidden = !spot;
  }

  function setZoomed(value, moveFocus = true) {
    zoomed = value;
    hovering = false;
    onZoom(value);
    open.hidden = value;
    back.hidden = !value;
    notice.hidden = !value || !notice.textContent;
    for (const spot of spots) spot.button.hidden = !value;
    if (!value) show(null);
    if (moveFocus) (value ? back : open).focus({ preventScroll: true });
  }

  function addSpot({ id, object, standsUp }) {
    const button = element("button", "console-spot");
    button.type = "button";
    button.hidden = !zoomed;
    button.setAttribute("aria-label", consoleInfo[id].name);
    button.setAttribute("aria-describedby", popup.id);
    object.updateWorldMatrix(true, true);
    const inverse = object.matrixWorld.clone().invert();
    const box = new THREE.Box3();
    object.traverse((node) => {
      if (!node.isMesh) return;
      node.geometry.computeBoundingBox();
      box.union(
        node.geometry.boundingBox
          .clone()
          .applyMatrix4(inverse.clone().multiply(node.matrixWorld)),
      );
    });
    const rest = object.position.clone();
    const rise = standsUp ? (box.max.z - box.min.z) / 2 : 0;
    const spot = { id, object, button, box, rest, rise, standsUp, raised: 0 };
    button.addEventListener("pointerenter", () => show(spot));
    button.addEventListener(
      "pointerleave",
      (e) => e.pointerType === "mouse" && shown === spot && show(null),
    );
    button.addEventListener("focus", () => show(spot));
    button.addEventListener("blur", () => shown === spot && show(null));
    button.addEventListener("click", () => show(spot));
    spots.push(spot);
    container.append(button);
  }

  tv.models.forEach((pending) =>
    pending.then(addSpot, (error) => {
      console.error(error);
      notice.textContent =
        "A console didn't load. Reload the page to try again.";
      notice.hidden = !zoomed;
    }),
  );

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

  const shelfBox = new THREE.Box3(
    new THREE.Vector3(-1.03, 0.05, -0.24),
    new THREE.Vector3(1.03, 0.63, 0.24),
  );

  function update({ camera, target, dt, still, width, height, shift }) {
    const wanted = zoomed ? 1 : 0;
    amount = still
      ? wanted
      : amount + (wanted - amount) * (1 - Math.exp(-dt * 4.5));
    const unit = tv.metre;
    tv.furniture.updateWorldMatrix(true, false);
    const scale = tv.furniture.getWorldScale(new THREE.Vector3()).x;
    const centre = new THREE.Vector3(0, 0.35 * unit, 0.05 * unit).applyMatrix4(
      tv.furniture.matrixWorld,
    );
    const facing = new THREE.Vector3(0, 0, 1).transformDirection(
      tv.furniture.matrixWorld,
    );
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = Math.max(
      (2.22 * unit * scale) / (2 * half * camera.aspect),
      (0.95 * unit * scale) / (2 * half),
    );
    const close = centre.clone().addScaledVector(facing, distance);
    close.y += distance * 0.2;

    const look = target.clone().lerp(centre, amount);
    const offset = shift * (1 - amount);
    camera.position.lerp(close, amount);
    camera.lookAt(look);
    camera.setViewOffset(width, height, -offset, 0, width, height);
    camera.updateMatrixWorld();

    for (const spot of spots) {
      const goal = shown === spot ? 1 : 0;
      spot.raised = still
        ? goal
        : spot.raised + (goal - spot.raised) * (1 - Math.exp(-dt * 10));
      spot.object.position.y =
        spot.rest.y + spot.raised * (HOVER_LIFT + spot.rise);
      spot.object.rotation.x = spot.standsUp ? (spot.raised * Math.PI) / 2 : 0;
      spot.object.updateWorldMatrix(true, false);
      if (spot.button.hidden) continue;
      const resting = new THREE.Matrix4()
        .compose(spot.rest, new THREE.Quaternion(), spot.object.scale)
        .premultiply(spot.object.parent.matrixWorld);
      const area = (matrix) =>
        touchable(screenRect(spot.box, matrix, camera, width, height));
      place(spot.button, union(area(resting), area(spot.object.matrixWorld)));
    }

    const wantsGlow =
      !zoomed && (hovering || open.matches(":focus-visible")) ? 1 : 0;
    warmth = still
      ? wantsGlow
      : warmth + (wantsGlow - warmth) * (1 - Math.exp(-dt * 7));
    tv.glow(warmth);

    const box = new THREE.Box3(
      shelfBox.min.clone().multiplyScalar(unit),
      shelfBox.max.clone().multiplyScalar(unit),
    );
    subject = screenRect(box, tv.furniture.matrixWorld, camera, width, height);
    if (!open.hidden) place(open, touchable(subject));

    if (shown) {
      const rect = screenRect(
        shown.box,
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
      const above = rect.top - popup.offsetHeight - 18;
      const below = above < MARGIN;
      popup.classList.toggle("below", below);
      popup.style.left = `${left}px`;
      popup.style.top = `${below ? rect.top + rect.height + 18 : above}px`;
      popup.style.setProperty(
        "--tail",
        `${THREE.MathUtils.clamp(middle - left, 24, popup.offsetWidth - 24)}px`,
      );
    }
    return { look, offset };
  }

  const setAvailable = (value) => (open.hidden = !value || zoomed);

  return { update, setAvailable };
}
