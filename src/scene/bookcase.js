import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { manga } from "../data/manga.js";
import spines from "../data/spines.json";
import { createBackdrop } from "./backdrop.js";
import { createPlatform } from "./environment.js";

const BOOK = { thickness: 0.28, height: 3.0, depth: 2.05 };
const PHOTO_WIDENING = 1.25;
const INNER = 13.8;
const ROW = 3.55;
const BASE = 1.15;
const BOARD = 0.28;
const DEPTH = 2.4;
const GROUP_GAP = 0.45;
const SHELVES = [
  ["Chainsaw Man"],
  ["Dr. Stone", "My Hero Academia", "Dragon Ball Super"],
  ["Dandadan", "Look Back", "Goodbye Eri", "Danganronpa"],
];
const COLOURS = [
  "#d9482b",
  "#2f9e55",
  "#e0a11a",
  "#e8701c",
  "#7048b8",
  "#2f78d0",
  "#d0456a",
  "#a8235a",
];

const sansSerif = '"Open Sans", "Noto Sans", sans-serif';

const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const photoOf = (series, book) =>
  spines[[slug(series.title), book.volume].filter(Boolean).join("-")];
const thicknessOf = (series, book) => {
  const photos = [
    photoOf(series, book),
    ...series.books.map((other) => photoOf(series, other)),
  ].filter(Boolean);
  return photos.length
    ? THREE.MathUtils.clamp(
        BOOK.height * photos[0].aspect * PHOTO_WIDENING,
        0.25,
        1,
      )
    : BOOK.thickness;
};
const address = (path) =>
  /^https?:/.test(path) ? path : `${import.meta.env.BASE_URL}${path}`;

function load(path, use) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.referrerPolicy = "no-referrer";
  image.onload = () => use(image);
  image.src = address(path);
}

function canvasTexture(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const paint = (...args) => {
    draw(ctx, ...args);
    texture.needsUpdate = true;
  };
  return { texture, paint };
}

function wrap(ctx, text, width) {
  const lines = [""];
  for (const word of text.split(" ")) {
    const line = `${lines.at(-1)} ${word}`.trim();
    if (ctx.measureText(line).width > width && lines.at(-1)) lines.push(word);
    else lines[lines.length - 1] = line;
  }
  return lines;
}

function spine(series, book, colour) {
  const photo = photoOf(series, book);
  if (photo)
    return canvasTexture(
      Math.round(900 * photo.aspect * PHOTO_WIDENING),
      900,
      (ctx, image) => {
        if (image?.width) ctx.drawImage(image, 0, 0, ctx.canvas.width, 900);
        else {
          ctx.fillStyle = colour;
          ctx.fillRect(0, 0, ctx.canvas.width, 900);
        }
      },
    );
  const width = Math.round((900 * BOOK.thickness) / BOOK.height);
  const middle = width / 2;
  const words =
    series.title.length > 18 ? series.title.split(" ") : [series.title];
  const title = words[0].toUpperCase();
  const subtitle = words.slice(1).join(" ");
  return canvasTexture(width, 900, (ctx, image) => {
    ctx.fillStyle = "#120d17";
    ctx.fillRect(0, 0, width, 900);
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, width, 22);
    ctx.fillRect(0, 640, width, 260);
    if (image) {
      const slice = Math.min(image.width, (image.height * 0.6 * width) / 260);
      ctx.drawImage(
        image,
        (image.width - slice) / 2,
        image.height * 0.3,
        slice,
        image.height * 0.6,
        0,
        640,
        width,
        260,
      );
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.save();
    ctx.translate(middle, 292);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = "#fff";
    ctx.font = `800 ${Math.round(width * 0.48)}px ${sansSerif}`;
    ctx.fillText(title, 0, subtitle ? -width * 0.16 : 0, 500);
    ctx.fillStyle = "#ff7ab0";
    ctx.font = `700 ${Math.round(width * 0.22)}px ${sansSerif}`;
    ctx.fillText(subtitle, 0, width * 0.27, 500);
    ctx.restore();
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(middle, 592, width * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = `800 ${Math.round(width * 0.46)}px ${sansSerif}`;
    ctx.fillText(book.volume || "1", middle, 595);
  });
}

function cover(series, book, colour) {
  return canvasTexture(400, 600, (ctx, image) => {
    if (image) {
      const scale = Math.max(400 / image.width, 600 / image.height);
      ctx.drawImage(
        image,
        (400 - image.width * scale) / 2,
        (600 - image.height * scale) / 2,
        image.width * scale,
        image.height * scale,
      );
      return;
    }
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, 400, 600);
    ctx.fillStyle = "#fff";
    ctx.fillRect(28, 40, 344, 270);
    ctx.fillStyle = "#10181f";
    ctx.textAlign = "center";
    ctx.font = `800 46px ${sansSerif}`;
    wrap(ctx, series.title, 310).forEach((line, i) =>
      ctx.fillText(line, 200, 115 + i * 54, 320),
    );
    ctx.fillStyle = "#fff";
    ctx.font = `800 170px ${sansSerif}`;
    ctx.fillText(book.volume || "1", 200, 520);
  });
}

function bookFaces(series, book, colour, pages) {
  const back = spine(series, book, colour);
  const front = cover(series, book, colour);
  back.paint(null);
  front.paint(null);
  const photo = photoOf(series, book);
  if (photo) load(photo.file, (image) => back.paint(image));
  if (book.cover) {
    load(book.cover, (image) => {
      front.paint(image);
      if (!photo) back.paint(image);
    });
  }
  const side = new THREE.MeshBasicMaterial({ color: colour });
  const face = new THREE.MeshBasicMaterial({ map: front.texture });
  return [
    face,
    side,
    pages,
    pages,
    new THREE.MeshBasicMaterial({ map: back.texture }),
    pages,
  ];
}

function arrange() {
  const left = [...manga];
  const take = (name) => {
    const i = left.findIndex((series) => series.title.startsWith(name));
    return i < 0 ? [] : left.splice(i, 1);
  };
  const shelves = SHELVES.map((names) => names.flatMap(take));
  const width = (list) =>
    list.reduce(
      (sum, series) =>
        sum +
        series.books.reduce(
          (all, book) => all + thicknessOf(series, book),
          GROUP_GAP,
        ),
      0,
    );
  for (const series of left) {
    let shelf = shelves.find(
      (list) => width(list) + width([series]) < INNER - 0.4,
    );
    if (!shelf) shelves.push((shelf = []));
    shelf.push(series);
  }
  return shelves;
}

export function createBookcase(environmentMap) {
  const group = new THREE.Group();
  const frame = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({
    color: "#e6f2f8",
    roughness: 0.16,
    metalness: 0.08,
    envMap: environmentMap,
    envMapIntensity: 0.85,
  });
  const aqua = new THREE.MeshStandardMaterial({
    color: "#3fb9e4",
    roughness: 0.2,
    metalness: 0.1,
    envMap: environmentMap,
  });
  const pages = new THREE.MeshBasicMaterial({ color: "#efe8d8" });

  const shelves = arrange();
  const height = BASE + shelves.length * ROW + BOARD;

  const box = (material, w, h, d, x, y, z = 0) => {
    const mesh = new THREE.Mesh(
      new RoundedBoxGeometry(w, h, d, 2, 0.02),
      material,
    );
    mesh.position.set(x, y, z);
    frame.add(mesh);
  };
  for (const side of [-1, 1])
    box(
      white,
      BOARD * 1.4,
      height,
      DEPTH,
      (side * (INNER + BOARD * 1.4)) / 2,
      height / 2,
    );
  for (let r = 0; r <= shelves.length; r++)
    box(white, INNER, BOARD, DEPTH, 0, BASE + r * ROW);
  box(white, INNER, BASE - 0.2, DEPTH - 0.2, 0, (BASE - 0.2) / 2, -0.08);
  box(white, INNER + 1.2, 0.34, DEPTH + 0.35, 0, height + 0.17);

  const backdrop = createBackdrop(INNER, shelves.length * ROW);
  backdrop.mesh.position.set(
    0,
    BASE + (shelves.length * ROW) / 2,
    -DEPTH / 2 + 0.04,
  );
  frame.add(backdrop.mesh);

  const books = [];
  let colour = 0;
  shelves.forEach((list, row) => {
    const floor = BASE + (shelves.length - 1 - row) * ROW + BOARD / 2;
    let x = -INNER / 2 + 0.35;
    for (const series of list) {
      const tint = COLOURS[colour++ % COLOURS.length];
      for (const book of series.books) {
        const thickness = thicknessOf(series, book);
        const object = new THREE.Mesh(
          new THREE.BoxGeometry(thickness - 0.025, BOOK.height, BOOK.depth),
          bookFaces(series, book, tint, pages),
        );
        object.position.set(x + thickness / 2, floor + BOOK.height / 2, 0.05);
        frame.add(object);
        books.push({ object, series, book });
        x += thickness;
      }
      x += GROUP_GAP;
    }
    if (INNER / 2 - x > 0.6)
      box(aqua, 0.16, 1.5, 1.5, x - GROUP_GAP + 0.12, floor + 0.75);
  });

  group.add(createPlatform(9.6, 18, 5.5, 0), frame);
  return {
    group,
    frame,
    books,
    update: backdrop.update,
    size: { width: INNER + 1.2, height: height + 0.34 },
  };
}
