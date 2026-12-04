import * as THREE from "three";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

export const prefersStill = () => reducedMotion.matches;

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function screenRect(box, matrix, camera, width, height) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  const corner = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    corner.set(
      i & 1 ? box.max.x : box.min.x,
      i & 2 ? box.max.y : box.min.y,
      i & 4 ? box.max.z : box.min.z,
    );
    corner.applyMatrix4(matrix).project(camera);
    const x = ((corner.x + 1) / 2) * width;
    const y = ((1 - corner.y) / 2) * height;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, top, width: right - left, height: bottom - top };
}

export function touchable(rect) {
  const width = Math.max(rect.width, 44);
  const height = Math.max(rect.height, 44);
  return {
    left: rect.left - (width - rect.width) / 2,
    top: rect.top - (height - rect.height) / 2,
    width,
    height,
  };
}

export function union(a, b) {
  const left = Math.min(a.left, b.left);
  const top = Math.min(a.top, b.top);
  return {
    left,
    top,
    width: Math.max(a.left + a.width, b.left + b.width) - left,
    height: Math.max(a.top + a.height, b.top + b.height) - top,
  };
}

export function place(node, rect) {
  Object.assign(node.style, {
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  });
}

export function aeroWindow(title, tone) {
  const node = element("section", `aero-window ${tone}`);
  const heading = element("h2", "", title);
  const body = element("div", "window-content");
  node.append(heading, body);
  return { node, heading, body };
}

export function closeOnClickAway(container, subject, close) {
  container.querySelector("#stage").addEventListener("click", (e) => {
    const area = subject();
    if (!area) return;
    const inside =
      e.clientX >= area.left &&
      e.clientX <= area.left + area.width &&
      e.clientY >= area.top &&
      e.clientY <= area.top + area.height;
    if (!inside) close();
  });
}

export function backButton() {
  const button = element("button", "aero-back");
  button.type = "button";
  button.hidden = true;
  const orb = element("span", "lens");
  orb.setAttribute("aria-hidden", "true");
  orb.innerHTML =
    '<svg viewBox="0 0 24 24"><path d="M19 12H6M11.500 6.500 6 12l5.500 5.500"/></svg>';
  button.append(orb, element("span", "", "Back"));
  return button;
}

export function chip(label, drawing) {
  const node = element("span", "shelf-chip");
  const orb = element("span", "lens");
  orb.setAttribute("aria-hidden", "true");
  orb.innerHTML = `<svg viewBox="0 0 24 24">${drawing}</svg>`;
  node.append(orb, element("span", "", label));
  return node;
}

export function edgeTab(label, side) {
  const button = element(
    "button",
    side === "left" ? "edge-tab left" : "edge-tab",
  );
  button.type = "button";
  button.hidden = true;
  const arrow = element("span", "lens");
  arrow.setAttribute("aria-hidden", "true");
  arrow.innerHTML = `<svg viewBox="0 0 24 24"><path d="${side === "left" ? "M15 5.5 8.5 12 15 18.5" : "M9 5.5 15.5 12 9 18.5"}"/></svg>`;
  button.append(arrow, element("span", "edge-tab-label", label));
  return button;
}

function homography([a, b, c, d], { width, height }) {
  const x1 = b.x - c.x,
    x2 = d.x - c.x,
    x3 = a.x - b.x + c.x - d.x;
  const y1 = b.y - c.y,
    y2 = d.y - c.y,
    y3 = a.y - b.y + c.y - d.y;
  const under = x1 * y2 - x2 * y1;
  const g = (x3 * y2 - x2 * y3) / under;
  const h = (x1 * y3 - x3 * y1) / under;
  return `matrix3d(${[
    (b.x - a.x + g * b.x) / width,
    (b.y - a.y + g * b.y) / width,
    0,
    g / width,
    (d.x - a.x + h * d.x) / height,
    (d.y - a.y + h * d.y) / height,
    0,
    h / height,
    0,
    0,
    1,
    0,
    a.x,
    a.y,
    0,
    1,
  ].join(",")})`;
}

export function projectSurface({
  corners,
  matrix,
  camera,
  width,
  height,
  pixels,
}) {
  const seen = corners.map((corner) =>
    corner.clone().applyMatrix4(matrix).applyMatrix4(camera.matrixWorldInverse),
  );
  if (seen.some((point) => point.z >= -camera.near)) return null;
  const points = seen.map((point) => {
    point.applyMatrix4(camera.projectionMatrix);
    return { x: ((point.x + 1) / 2) * width, y: ((1 - point.y) / 2) * height };
  });
  const outside = ["x", "y"].some(
    (axis) =>
      points.every((p) => p[axis] < 0) ||
      points.every((p) => p[axis] > (axis === "x" ? width : height)),
  );
  return outside
    ? null
    : {
        transform: homography(points, pixels),
        scale: (points[1].x - points[0].x) / pixels.width,
      };
}

const DRAWN_FOR = { width: 1600, height: 900 };
const SMALLEST = 0.8;

export function scaleWithScreen(node) {
  const fit = () =>
    node.style.setProperty(
      "--fit",
      Math.max(
        SMALLEST,
        Math.min(
          window.innerWidth / DRAWN_FOR.width,
          window.innerHeight / DRAWN_FOR.height,
        ),
      ),
    );
  window.addEventListener("resize", fit);
  fit();
}

export function dismisser(dialog) {
  function dismiss() {
    if (!dialog.open || dialog.classList.contains("closing")) return;
    dialog.classList.add("closing");
    Promise.allSettled(
      dialog.getAnimations().map((animation) => animation.finished),
    ).then(() => dialog.close());
  }
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    dismiss();
  });
  dialog.addEventListener("close", () => dialog.classList.remove("closing"));
  return dismiss;
}
