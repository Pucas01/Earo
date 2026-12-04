import * as THREE from "three";
import { adoShelves } from "../data/ado.js";
import { onChange, settings } from "../settings.js";
import { createGallery } from "../scene/gallery.js";
import { createRoad } from "../scene/road.js";
import {
  backButton,
  chip,
  dismisser,
  edgeTab,
  element,
  place,
  screenRect,
  touchable,
} from "./dom.js";
import { createSongsPanel } from "./songsPanel.js";

const AT = new THREE.Vector3(-84, 0, -1);
const SECONDS = 1.7;
const VIEW = {
  wide: { height: 15.4, width: 25.6, focus: 6.5 },
  tall: { height: 26, width: 14.4, focus: 11.4 },
};
const PLATFORM = 13.8;
const FIGURE = new THREE.Box3(
  new THREE.Vector3(-2.4, 0.6, -1),
  new THREE.Vector3(2.4, 11.4, 1),
);
const CLICK_SLACK = 6;
const { smootherstep, clamp, lerp } = THREE.MathUtils;

export function createAdoView({ container, scene, reflections, onAway }) {
  const open = edgeTab("Ado", "left");
  const home = edgeTab("Guestbook", "right");
  home.classList.add("guest-home");
  const songsButton = element("button", "shelf-spot figure-spot");
  songsButton.type = "button";
  songsButton.hidden = true;
  songsButton.append(
    chip(
      "My fav Ado songs",
      '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    ),
  );
  const panel = createSongsPanel(adoShelves, "My fav Ado songs", "solo");
  const back = backButton();

  const gallery = createGallery(reflections);
  gallery.group.position.copy(AT);
  const road = createRoad();
  road.lay(
    { x: -40.3, z: 1.1, radius: 12.8 },
    { x: AT.x, z: AT.z, radius: PLATFORM },
  );
  scene.add(road.group, gallery.group);

  const squish = element("button", "console-spot plush-spot");
  squish.type = "button";
  squish.hidden = true;
  squish.setAttribute("aria-label", "Play the plush");
  const voice = new Audio(
    `${import.meta.env.BASE_URL}sounds/gyaru-ado-2-seg-version.mp3`,
  );
  voice.preload = "auto";
  voice.volume = settings.volume;
  onChange(() => (voice.volume = settings.volume));
  squish.addEventListener("click", () => {
    voice.currentTime = 0;
    voice
      .play()
      .catch((error) => console.error("The plush sound didn't play", error));
  });

  const viewer = element("dialog", "guest-viewer");
  const large = element("img");
  const close = element("button", "guest-button", "Close");
  close.type = "button";
  const dismiss = dismisser(viewer);
  close.addEventListener("click", dismiss);
  viewer.addEventListener("click", (e) => e.target === viewer && dismiss());
  viewer.append(large, close);

  const spots = gallery.frames.flatMap((frame, i) => {
    if (!frame.url) return [];
    const button = element("button", "console-spot");
    button.type = "button";
    button.hidden = true;
    button.setAttribute("aria-label", `Enlarge picture ${i + 1}`);
    button.addEventListener("click", () => {
      large.src = frame.url;
      large.alt = `Picture ${i + 1}`;
      viewer.showModal();
    });
    return [{ ...frame, button }];
  });

  container.append(
    songsButton,
    squish,
    open,
    home,
    panel.node,
    back,
    viewer,
    ...spots.map((spot) => spot.button),
  );
  const canvas = container.querySelector("#stage");

  let ado;
  let visiting = false;
  let listening = false;
  let reachable = false;
  let at = 0;
  let pose = 0;
  let spin = 0;
  let held = null;
  let figure;
  let layout = "wide";

  const refresh = () => {
    open.hidden = !ado || !reachable || visiting || at > 0;
    songsButton.hidden = !ado || !visiting || listening || at < 1;
    for (const spot of spots)
      spot.button.hidden = !visiting || listening || at < 1;
    squish.hidden = !ado || !visiting || listening || at < 1;
  };

  function visit(value) {
    if (value === visiting) return;
    visiting = value;
    held = null;
    if (!value) {
      voice.pause();
      point(false);
    }
    home.hidden = !value;
    canvas.classList.toggle("turnable", value);
    if (value) onAway(true);
    refresh();
    const next = value ? home : open;
    if (!next.hidden) next.focus({ preventScroll: true });
  }

  function listen(value) {
    if (value === listening) return;
    listening = value;
    canvas.classList.remove("pointing");
    songsButton.classList.remove("hovered");
    back.hidden = !value;
    back.classList.toggle("about-back", value);
    home.hidden = value;
    panel.reveal(value);
    refresh();
    const next = value ? back : songsButton;
    if (!next.hidden) next.focus({ preventScroll: true });
  }

  open.addEventListener("click", () => visit(true));
  home.addEventListener("click", () => visit(false));
  songsButton.addEventListener("click", () => listen(true));
  back.addEventListener("click", () => listen(false));
  window.addEventListener("keydown", (e) => {
    if (!visiting || viewer.open || e.defaultPrevented) return;
    if (e.key === "Escape") {
      if (listening) listen(false);
      else visit(false);
    }
    if (e.key === "ArrowLeft") spin -= 0.25;
    if (e.key === "ArrowRight") spin += 0.25;
  });
  const onHer = (e) =>
    figure &&
    e.clientX >= figure.left &&
    e.clientX <= figure.left + figure.width &&
    e.clientY >= figure.top &&
    e.clientY <= figure.top + figure.height;

  canvas.addEventListener("pointerdown", (e) => {
    if (!visiting || e.button !== 0) return;
    held = {
      id: e.pointerId,
      x: e.clientX,
      from: e.clientX,
      top: e.clientY,
      travelled: 0,
    };
    canvas.setPointerCapture(e.pointerId);
  });
  const point = (over) => {
    canvas.classList.toggle("pointing", over);
    songsButton.classList.toggle("hovered", over);
  };
  canvas.addEventListener("pointerleave", () => point(false));
  canvas.addEventListener("pointermove", (e) => {
    point(
      visiting &&
        !listening &&
        !held &&
        e.pointerType === "mouse" &&
        Boolean(onHer(e)),
    );
    if (held?.id !== e.pointerId) return;
    held.travelled = Math.max(
      held.travelled,
      Math.hypot(e.clientX - held.from, e.clientY - held.top),
    );
    if (held.travelled > CLICK_SLACK) spin += (e.clientX - held.x) * 0.01;
    held.x = e.clientX;
  });
  canvas.addEventListener("pointerup", (e) => {
    if (held?.id !== e.pointerId) return;
    if (held.travelled <= CLICK_SLACK) listen(Boolean(onHer(e)));
    held = null;
  });
  for (const type of ["pointercancel", "lostpointercapture"])
    canvas.addEventListener(type, () => (held = null));

  function update({ camera, pointer, ready, dt, still, width, height }) {
    reachable = ready;
    const wanted = visiting ? 1 : 0;
    const before = at;
    at = still
      ? wanted
      : clamp(at + Math.sign(wanted - at) * (dt / SECONDS), 0, 1);
    const posing = listening ? 1 : 0;
    pose = still ? posing : pose + (posing - pose) * (1 - Math.exp(-dt * 3.6));
    if (Math.abs(posing - pose) < 0.001) pose = posing;
    const amount = smootherstep(at, 0, 1);
    const name = camera.aspect <= 1.2 ? "tall" : "wide";
    if (name !== layout) {
      layout = name;
      gallery.arrange(name);
    }

    if (amount > 0) {
      const size = VIEW[layout];
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const distance = Math.max(
        size.height / (2 * half),
        size.width / (2 * half * camera.aspect),
      );
      const focus = AT.clone().add(
        new THREE.Vector3(0, lerp(size.focus, 6.2, pose), 0),
      );
      const near = distance * (1 - 0.12 * pose);
      const swing = pointer.x * 0.12;
      const eye = focus
        .clone()
        .add(
          new THREE.Vector3(
            Math.sin(swing) * near,
            near * (0.08 - pointer.y * 0.05),
            Math.cos(swing) * near,
          ),
        );
      const look = camera
        .getWorldDirection(new THREE.Vector3())
        .multiplyScalar(camera.position.distanceTo(focus))
        .add(camera.position)
        .lerp(focus, amount);
      camera.position.lerp(eye, amount);
      camera.position.add(
        camera.position
          .clone()
          .sub(look)
          .normalize()
          .multiplyScalar(7 * Math.sin(Math.PI * amount)),
      );
      camera.lookAt(look);
      const tall = layout === "tall";
      camera.setViewOffset(
        width,
        height,
        tall ? 0 : width * 0.2 * pose,
        tall ? height * 0.24 * pose : 0,
        width,
        height,
      );
      camera.updateMatrixWorld();
    }

    if (ado) ado.update(still ? 0 : performance.now() / 1000, spin);

    if (before > 0 && at === 0 && !visiting) {
      spin = 0;
      onAway(false);
    }
    refresh();
    if (ado)
      figure = screenRect(FIGURE, ado.root.matrixWorld, camera, width, height);
    if (!songsButton.hidden) place(songsButton, figure);
    if (!squish.hidden) {
      ado.plush.object.updateWorldMatrix(true, false);
      place(
        squish,
        touchable(
          screenRect(
            ado.plush.box,
            ado.plush.object.matrixWorld,
            camera,
            width,
            height,
          ),
        ),
      );
    }
    for (const spot of spots) {
      if (spot.button.hidden) continue;
      spot.art.updateWorldMatrix(true, false);
      spot.art.geometry.computeBoundingBox();
      place(
        spot.button,
        touchable(
          screenRect(
            spot.art.geometry.boundingBox,
            spot.art.matrixWorld,
            camera,
            width,
            height,
          ),
        ),
      );
    }
  }

  return {
    update,
    scenery: gallery.group,
    setAdo(loaded) {
      ado = loaded;
      loaded.root.position.copy(AT);
      scene.add(loaded.root);
      refresh();
    },
  };
}
