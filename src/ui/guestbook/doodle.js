import { element } from "../dom.js";

const WIDTH = 640;
const HEIGHT = 400;
const PAPER = "#ffffff";
const INKS = [
  ["#14232d", "Black"],
  ["#e0364a", "Red"],
  ["#f08c1c", "Orange"],
  ["#f2cc0c", "Yellow"],
  ["#3a9d2f", "Green"],
  ["#1583d8", "Blue"],
  ["#8a4fd0", "Purple"],
  ["#ec5fa8", "Pink"],
];
const SIZES = [
  [4, "Thin"],
  [10, "Medium"],
  [24, "Thick"],
];

export function createDoodle() {
  const node = element("div", "doodle");
  const canvas = element("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  canvas.setAttribute("role", "img");
  canvas.setAttribute(
    "aria-label",
    "Drawing area. Draw with a mouse, pen or finger.",
  );
  const ctx = canvas.getContext("2d");

  let strokes = [];
  let current = null;
  let ink = INKS[0][0];
  let size = SIZES[1][0];
  let rubbing = false;

  function paint(stroke) {
    ctx.strokeStyle = ctx.fillStyle = stroke.ink;
    ctx.lineWidth = stroke.size;
    ctx.lineCap = ctx.lineJoin = "round";
    const [first, ...rest] = stroke.points;
    if (!rest.length) {
      ctx.beginPath();
      ctx.arc(first[0], first[1], stroke.size / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(...first);
    for (const point of rest) ctx.lineTo(...point);
    ctx.stroke();
  }

  function redraw() {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    strokes.forEach(paint);
    undo.disabled = wipe.disabled = !strokes.length;
  }

  const point = (e) => {
    const box = canvas.getBoundingClientRect();
    return [
      ((e.clientX - box.left - canvas.clientLeft) / canvas.clientWidth) * WIDTH,
      ((e.clientY - box.top - canvas.clientTop) / canvas.clientHeight) * HEIGHT,
    ];
  };

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || current) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    current = {
      id: e.pointerId,
      ink: rubbing ? PAPER : ink,
      size: rubbing ? size * 2 : size,
      points: [point(e)],
    };
    strokes.push(current);
    redraw();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (current?.id !== e.pointerId) return;
    current.points.push(point(e));
    paint({ ...current, points: current.points.slice(-2) });
  });
  const lift = (e) => current?.id === e.pointerId && (current = null);
  canvas.addEventListener("pointerup", lift);
  canvas.addEventListener("pointercancel", lift);
  canvas.addEventListener("lostpointercapture", lift);

  const tools = element("div", "doodle-tools");

  function group(label, entries) {
    const row = element("div", "doodle-group");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", label);
    row.append(...entries);
    tools.append(row);
  }

  function tool(className, label, action) {
    const button = element("button", className);
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.addEventListener("click", action);
    return button;
  }

  const inks = INKS.map(([colour, label]) => {
    const swatch = tool("doodle-ink", label, () => {
      ink = colour;
      rubbing = false;
      press();
    });
    swatch.style.setProperty("--ink", colour);
    swatch.dataset.ink = colour;
    return swatch;
  });
  const widths = SIZES.map(([width, label]) => {
    const dot = tool("doodle-size", `${label} line`, () => {
      size = width;
      press();
    });
    dot.style.setProperty("--size", `${4 + width / 1.6}px`);
    dot.dataset.size = width;
    return dot;
  });
  const eraser = tool("guest-button", "Eraser", () => {
    rubbing = !rubbing;
    press();
  });
  eraser.textContent = "Eraser";
  const undo = tool("guest-button", "Undo", () => {
    strokes.pop();
    redraw();
  });
  undo.textContent = "Undo";
  const wipe = tool("guest-button", "Clear drawing", () => {
    strokes = [];
    redraw();
  });
  wipe.textContent = "Clear";

  function press() {
    for (const swatch of inks)
      swatch.setAttribute(
        "aria-pressed",
        String(!rubbing && swatch.dataset.ink === ink),
      );
    for (const dot of widths)
      dot.setAttribute(
        "aria-pressed",
        String(Number(dot.dataset.size) === size),
      );
    eraser.setAttribute("aria-pressed", String(rubbing));
  }

  group("Colour", inks);
  group("Line size", widths);
  group("Edit", [eraser, undo, wipe]);
  node.append(canvas, tools);
  press();
  redraw();

  return {
    node,
    read: () =>
      strokes.some((stroke) => stroke.ink !== PAPER)
        ? canvas.toDataURL("image/png")
        : "",
    clear() {
      strokes = [];
      current = null;
      redraw();
    },
  };
}
