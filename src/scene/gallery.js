import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const files = import.meta.glob(
  "../assets/ado/*.{png,jpg,jpeg,webp,gif,PNG,JPG,JPEG,WEBP}",
  { eager: true, query: "?url", import: "default" },
);
const PICTURES = Object.keys(files)
  .sort()
  .map((name) => files[name]);
const SPOTS = [0, 1, 2].flatMap((row) =>
  [0, 3, 1, 2].map((column) => [column, row]),
);
const LAYOUTS = {
  wide: {
    width: 3.55,
    height: 3.2,
    rows: [12.1, 8.7, 5.3],
    boards: [
      { x: -8.55, turn: 0.15, columns: [0, 1] },
      { x: 8.55, turn: -0.15, columns: [2, 3] },
    ],
    columns: [-1.9, 1.9, -1.9, 1.9],
    span: { width: 8.1, low: 3.35, high: 14.1 },
  },
  tall: {
    width: 3.15,
    height: 2.7,
    rows: [22, 19.1, 16.2],
    boards: [{ x: 0, turn: 0, columns: [0, 1, 2, 3] }],
    columns: [-5.1, -1.7, 1.7, 5.1],
    span: { width: 14, low: 14.5, high: 23.7 },
  },
};
const DEPTH = -3.1;
const EMPTY = 6;

function placeholder() {
  const canvas = document.createElement("canvas");
  canvas.width = 430;
  canvas.height = 400;
  const ctx = canvas.getContext("2d");
  const fill = ctx.createLinearGradient(0, 0, 0, 400);
  fill.addColorStop(0, "#f4fdff");
  fill.addColorStop(0.5, "#d3f2fd");
  fill.addColorStop(1, "#a8e2f8");
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 430, 400);
  ctx.strokeStyle = "#2b86b5";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeRect(135, 105, 160, 125);
  ctx.beginPath();
  ctx.moveTo(145, 215);
  ctx.lineTo(195, 165);
  ctx.lineTo(225, 195);
  ctx.lineTo(250, 172);
  ctx.lineTo(285, 210);
  ctx.stroke();
  ctx.fillStyle = "#063f5e";
  ctx.textAlign = "center";
  ctx.font = '600 34px "Open Sans", "Noto Sans", sans-serif';
  ctx.fillText("Picture goes here", 215, 290);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function createGallery(environmentMap) {
  const group = new THREE.Group();
  const glossy = (color, options) =>
    new THREE.MeshStandardMaterial({
      color,
      envMap: environmentMap,
      roughness: 0.18,
      metalness: 0.08,
      envMapIntensity: 0.95,
      ...options,
    });
  const white = glossy("#f2faff");
  const aqua = glossy("#86d3f0", { roughness: 0.1 });
  const chrome = glossy("#dbe7ee", { metalness: 0.9 });
  const pins = ["#ee4f6a", "#ff9d2e", "#2a9ce8", "#52b82c"].map((color) =>
    glossy(color, { roughness: 0.12 }),
  );
  const pin = new THREE.SphereGeometry(0.17, 20, 14);
  const empty = placeholder();
  const loader = new THREE.TextureLoader();

  const frames = Array.from(
    { length: Math.min(PICTURES.length || EMPTY, SPOTS.length) },
    (_, i) => {
      const holder = new THREE.Group();
      const back = new THREE.Mesh(
        new RoundedBoxGeometry(1, 1, 0.14, 3, 0.03),
        white,
      );
      const art = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: empty }),
      );
      art.position.z = 0.09;
      const head = new THREE.Mesh(pin, pins[i % pins.length]);
      holder.add(back, art, head);
      let aspect = 430 / 400;
      let slot = LAYOUTS.wide;
      const size = () => {
        const width = Math.min(slot.width - 0.4, (slot.height - 0.4) * aspect);
        const height = width / aspect;
        art.scale.set(width, height, 1);
        back.scale.set(width + 0.22, height + 0.22, 1);
        head.position.set(0, height / 2 + 0.07, 0.2);
      };
      const fit = (next) => {
        slot = next;
        size();
      };
      const url = PICTURES[i];
      if (url) {
        loader.load(url, (texture) => {
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = 8;
          art.material.map = texture;
          aspect = texture.image.width / texture.image.height;
          size();
        });
      }
      return { holder, art, url, fit };
    },
  );

  function createBoard({ width, low, high }) {
    const board = new THREE.Group();
    const tall = high - low;
    const slab = (material, w, h, d, y, z, radius = 0.14) => {
      const mesh = new THREE.Mesh(
        new RoundedBoxGeometry(w, h, d, 3, radius),
        material,
      );
      mesh.position.set(0, y, z);
      board.add(mesh);
    };
    slab(white, width, tall, 0.34, low + tall / 2, -0.22);
    slab(aqua, width - 0.5, tall - 0.5, 0.1, low + tall / 2, -0.04, 0.04);
    slab(white, width * 0.86, 0.34, 1.5, 0.17, -0.22);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.2, low, 20),
        chrome,
      );
      leg.position.set(side * width * 0.32, low / 2, -0.24);
      board.add(leg);
    }
    return board;
  }

  let mounted = [];
  function arrange(name) {
    const layout = LAYOUTS[name];
    for (const board of mounted) group.remove(board);
    mounted = layout.boards.map(({ x, turn, columns }) => {
      const board = createBoard(layout.span);
      board.position.set(x, 0, DEPTH);
      board.rotation.y = turn;
      frames.forEach(({ holder, fit }, i) => {
        const [column, row] = SPOTS[i];
        if (!columns.includes(column)) return;
        holder.position.set(layout.columns[column], layout.rows[row], 0.1);
        fit(layout);
        board.add(holder);
      });
      group.add(board);
      return board;
    });
    group.traverse(
      (node) =>
        node.isMesh &&
        node.material.isMeshStandardMaterial &&
        (node.castShadow = true),
    );
  }
  arrange("wide");

  return { group, frames, arrange };
}
