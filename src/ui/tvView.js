import * as THREE from "three";
import {
  backButton,
  chip,
  closeOnClickAway,
  element,
  place,
  projectSurface,
  screenRect,
  touchable,
} from "./dom.js";
import { createWindow } from "../scene/window.js";
import { createWiiUMenu, SCREEN } from "./wiiu/menu.js";

const FILL = { tall: 0.78, wide: 0.94 };

export function createTvView({ container, tv, onZoom }) {
  const screen = tv.furniture.getObjectByName("tv-screen");
  screen.geometry.computeBoundingBox();
  const bounds = screen.geometry.boundingBox;
  const size = bounds.getSize(new THREE.Vector3());
  const corners = [
    [bounds.min.x, bounds.max.y],
    [bounds.max.x, bounds.max.y],
    [bounds.max.x, bounds.min.y],
    [bounds.min.x, bounds.min.y],
  ].map(([x, y]) => new THREE.Vector3(x, y, bounds.max.z));
  const seeThrough = createWindow(screen);

  const open = element("button", "shelf-spot tv-spot");
  open.type = "button";
  open.append(
    chip(
      "Use the Wii U",
      '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>',
    ),
  );
  const back = backButton();
  const menu = createWiiUMenu();
  container.insertBefore(menu.node, container.querySelector("#stage"));
  container.append(open, back);

  let zoomed = false;
  let amount = 0;
  let subject;

  function setZoomed(value, moveFocus = true) {
    if (value === zoomed) return;
    zoomed = value;
    onZoom(value);
    open.hidden = value;
    back.hidden = !value;
    if (!value) menu.power(false);
    if (moveFocus) (value ? back : open).focus({ preventScroll: true });
  }

  open.addEventListener("click", () => setZoomed(true));
  back.addEventListener("click", () => setZoomed(false));
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !zoomed || e.defaultPrevented) return;
    if (!menu.back()) setZoomed(false);
  });
  closeOnClickAway(
    container,
    () => (zoomed ? subject : null),
    () => setZoomed(false, false),
  );

  function update({ camera, view, dt, still, width, height }) {
    const wanted = zoomed ? 1 : 0;
    amount = still
      ? wanted
      : amount + (wanted - amount) * (1 - Math.exp(-dt * 4.5));
    if (Math.abs(wanted - amount) < 0.001) amount = wanted;

    screen.updateWorldMatrix(true, false);
    let next = view;
    if (amount > 0) {
      const centre = screen.getWorldPosition(new THREE.Vector3());
      const scale = screen.getWorldScale(new THREE.Vector3()).x;
      const facing = new THREE.Vector3(0, 0, 1).transformDirection(
        screen.matrixWorld,
      );
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const distance = Math.max(
        (size.y * scale) / (2 * half * FILL.tall),
        (size.x * scale) / (2 * half * camera.aspect * FILL.wide),
      );
      const close = centre.clone().addScaledVector(facing, distance);
      centre.y -= distance * half * 0.07;
      close.y -= distance * half * 0.07;
      const look = view.look.clone().lerp(centre, amount);
      const offset = view.offset * (1 - amount);
      camera.position.lerp(close, amount);
      camera.lookAt(look);
      camera.setViewOffset(width, height, -offset, 0, width, height);
      camera.updateMatrixWorld();
      next = { look, offset };
    }

    subject = screenRect(bounds, screen.matrixWorld, camera, width, height);
    if (!open.hidden) place(open, touchable(subject));
    if (zoomed && amount > 0.99) menu.power(true);
    return next;
  }

  function project({ camera, width, height }) {
    seeThrough(camera);
    camera.updateMatrixWorld();
    screen.updateWorldMatrix(true, false);
    const surface = projectSurface({
      corners,
      matrix: screen.matrixWorld,
      camera,
      width,
      height,
      pixels: SCREEN,
    });
    menu.place(surface?.transform ?? null, surface?.scale);
  }

  const setAvailable = (value) => (open.hidden = !value || zoomed);

  return { update, project, setAvailable };
}
