import * as THREE from "three";
import { createBoard, LAYOUTS } from "../scene/board.js";
import { createRoad } from "../scene/road.js";
import {
  backButton,
  chip,
  closeOnClickAway,
  edgeTab,
  element,
  place,
  projectSurface,
  screenRect,
  touchable,
} from "./dom.js";
import { createNotes } from "./guestbook/notes.js";
import { paintBoard } from "./guestbook/paint.js";
import { createSongsPanel } from "./songsPanel.js";

const SPOT = new THREE.Vector3(-43, 0, -3);
const YAW = 0.16;
const SECONDS = 1.7;
const POSE = {
  turn: 12,
  drop: 0.14,
  roll: -5,
  height: 6.5,
  wide: { width: 11, height: 14.2 },
  tall: { width: 10.5, height: 23 },
};
const SWAY = { turn: 0.09, lift: 0.025 };
const FILL = {
  wide: { width: 0.94, height: 0.84 },
  tall: { width: 0.95, height: 0.8 },
};
const AREA = {
  wide: { width: 28, height: 23.5, x: 0.8, y: 9, z: 2 },
  tall: { width: 11, height: 27, x: 0, y: 10.5, z: 2 },
};

export function createGuestbookView({ container, scene, reflections, onZoom }) {
  const board = createBoard(reflections);
  board.group.position.copy(SPOT);
  board.group.rotation.y = YAW;
  const road = createRoad();
  scene.add(board.group, road.group);

  const open = edgeTab("Guestbook", "left");
  const home = edgeTab("Home", "right");
  home.classList.add("guest-home");
  const look = element("button", "shelf-spot");
  look.type = "button";
  look.hidden = true;
  look.append(
    chip(
      "Read the guestbook",
      '<circle cx="10" cy="10" r="6"/><path d="M14.5 14.5 20 20"/>',
    ),
  );
  const friendsSpot = element("button", "shelf-spot friends-spot");
  friendsSpot.type = "button";
  friendsSpot.hidden = true;
  friendsSpot.append(
    chip(
      "My fav songs",
      '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    ),
  );
  const songs = createSongsPanel();
  const back = backButton();
  let stale = true;
  const notes = createNotes(container, () => (stale = true));
  container.append(notes.node);
  container.append(look, friendsSpot, open, home, back, songs.node);
  notes.refresh();

  let friends;
  let visiting = false;
  let reading = false;
  let listening = false;
  let suspended = false;
  let pose = 0;
  let clock = 0;
  let company;
  let available = false;
  let elsewhere = false;
  let at = 0;
  let near = 0;
  let layout = "";
  let subject;

  const refresh = () => {
    open.hidden = !available || visiting || at > 0;
    look.hidden = !visiting || reading || listening || suspended || at < 1;
    friendsSpot.hidden = look.hidden || !friends;
  };

  function visit(value) {
    if (value === visiting) return;
    visiting = value;
    home.hidden = !value;
    if (value) {
      notes.refresh();
      if (!elsewhere) {
        elsewhere = true;
        onZoom(true);
      }
    }
    refresh();
    const next = value ? home : open;
    if (!next.hidden) next.focus({ preventScroll: true });
  }

  function listen(value, moveFocus = true) {
    if (value === listening) return;
    listening = value;
    back.hidden = !value;
    back.classList.toggle("about-back", value);
    home.hidden = value;
    songs.reveal(value);
    refresh();
    if (!moveFocus) return;
    if (value) back.focus({ preventScroll: true });
    else if (!friendsSpot.hidden) friendsSpot.focus({ preventScroll: true });
  }

  function read(value, moveFocus = true) {
    if (value === reading) return;
    reading = value;
    back.hidden = !value;
    home.hidden = value;
    if (value) notes.refresh();
    refresh();
    if (!moveFocus) return;
    if (value) back.focus({ preventScroll: true });
    else if (!look.hidden) look.focus({ preventScroll: true });
  }

  open.addEventListener("click", () => visit(true));
  home.addEventListener("click", () => visit(false));
  look.addEventListener("click", () => read(true));
  friendsSpot.addEventListener("click", () => listen(true));
  back.addEventListener("click", () =>
    listening ? listen(false) : read(false),
  );
  window.addEventListener("keydown", (e) => {
    if (
      e.key !== "Escape" ||
      !visiting ||
      suspended ||
      e.defaultPrevented ||
      notes.busy
    )
      return;
    if (reading) read(false);
    else if (listening) listen(false);
    else visit(false);
  });
  closeOnClickAway(
    container,
    () => (reading ? subject : null),
    () => read(false, false),
  );
  closeOnClickAway(
    container,
    () => (listening ? company : null),
    () => listen(false, false),
  );

  function arrange(name) {
    if (name === layout) return;
    layout = name;
    for (const [key, { part }] of Object.entries(board.layouts))
      part.visible = key === name;
    notes.shape(name, LAYOUTS[name].pixels);
    stale = true;
    gather();
  }

  function gather() {
    if (!friends || !layout) return;
    const { x, z, gap } = LAYOUTS[layout].talk;
    friends.group.position.set(x, 0, z);
    board.group.updateWorldMatrix(true, true);
    friends.place(gap);
  }

  function update({
    camera,
    view,
    shore,
    pointer,
    elapsed,
    dt,
    still,
    width,
    height,
  }) {
    arrange(camera.aspect <= 1.2 ? "tall" : "wide");
    const travel = visiting ? 1 : 0;
    at = still
      ? travel
      : THREE.MathUtils.clamp(
          at + Math.sign(travel - at) * (dt / SECONDS),
          0,
          1,
        );
    const wanted = reading ? 1 : 0;
    near = still ? wanted : near + (wanted - near) * (1 - Math.exp(-dt * 4.5));
    if (Math.abs(wanted - near) < 0.001) near = wanted;
    const posing = listening ? 1 : 0;
    pose = still ? posing : pose + (posing - pose) * (1 - Math.exp(-dt * 3.6));
    if (Math.abs(posing - pose) < 0.001) pose = posing;
    if (!still) clock += dt;

    const amount = THREE.MathUtils.smootherstep(at, 0, 1);
    const { surface, corners } = board.layouts[layout];
    const size = LAYOUTS[layout];
    board.group.updateWorldMatrix(true, true);
    const middle = board.group.localToWorld(
      new THREE.Vector3(size.floor.x, 0, size.floor.z),
    );
    road.lay(shore, {
      x: middle.x,
      z: middle.z,
      radius: size.floor.across - 0.2,
    });

    if (amount > 0 || near > 0 || pose > 0) {
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const fit = (span, rise, fill) =>
        Math.max(
          rise / (2 * half * fill.height),
          span / (2 * half * camera.aspect * fill.width),
        );
      const facing = new THREE.Vector3(0, 0, 1).transformDirection(
        surface.matrixWorld,
      );
      const centre = surface.getWorldPosition(new THREE.Vector3());

      const area = AREA[layout];
      const areaFocus = board.group.localToWorld(
        new THREE.Vector3(area.x, area.y, area.z),
      );
      const areaDistance = fit(area.width, area.height, {
        width: 1,
        height: 1,
      });
      const swung = facing
        .clone()
        .applyAxisAngle(camera.up, pointer.x * SWAY.turn);
      const areaClose = areaFocus.clone().addScaledVector(swung, areaDistance);
      areaClose.y += areaDistance * (0.04 - pointer.y * SWAY.lift);

      const boardDistance = fit(size.width, size.height, FILL[layout]);
      centre.y -= boardDistance * half * 0.07;
      const boardClose = centre.clone().addScaledVector(facing, boardDistance);

      const zoom = THREE.MathUtils.smootherstep(near, 0, 1);
      const focus = areaFocus.lerp(centre, zoom);
      const close = areaClose.lerp(boardClose, zoom);
      const shot = THREE.MathUtils.smootherstep(pose, 0, 1);
      let offset = view.offset * (1 - amount);
      let rise = 0;
      if (shot > 0 && friends) {
        const tall = layout === "tall";
        const subjectAt = friends.group
          .getWorldPosition(new THREE.Vector3())
          .add(new THREE.Vector3(0, POSE.height, 0));
        const drift = still ? 0 : Math.sin(clock * 0.33);
        const distance =
          fit(POSE[layout].width, POSE[layout].height, {
            width: 1,
            height: 1,
          }) +
          0.4 * drift;
        const from = facing
          .clone()
          .applyAxisAngle(
            camera.up,
            THREE.MathUtils.degToRad(POSE.turn + 3 * drift + pointer.x * 6),
          );
        const eye = subjectAt.clone().addScaledVector(from, distance);
        eye.y -= distance * (POSE.drop + pointer.y * 0.04);
        focus.lerp(subjectAt, shot);
        close.lerp(eye, shot);
        offset = THREE.MathUtils.lerp(offset, tall ? 0 : -width * 0.25, shot);
        rise = tall ? height * 0.2 * shot : 0;
      }
      const target = view.look.clone().lerp(focus, amount);
      camera.position.lerp(close, amount);
      camera.position.add(
        camera.position
          .clone()
          .sub(target)
          .normalize()
          .multiplyScalar(9 * Math.sin(Math.PI * amount)),
      );
      camera.lookAt(target);
      camera.rotateZ(
        THREE.MathUtils.degToRad(
          layout === "tall" ? POSE.roll * 0.6 : POSE.roll,
        ) *
          shot *
          amount,
      );
      camera.setViewOffset(width, height, -offset, rise, width, height);
    }

    camera.updateMatrixWorld();
    const usable = reading && near > 0.99;
    const projected = usable
      ? projectSurface({
          corners,
          matrix: surface.matrixWorld,
          camera,
          width,
          height,
          pixels: size.pixels,
        })
      : null;
    notes.place(projected?.transform ?? null);
    if (stale && !usable) {
      stale = false;
      const { canvas, texture } = board.layouts[layout];
      paintBoard(canvas, notes.node, size.pixels);
      texture.dispose();
      texture.needsUpdate = true;
    }

    surface.geometry.computeBoundingBox();
    subject = screenRect(
      surface.geometry.boundingBox,
      surface.matrixWorld,
      camera,
      width,
      height,
    );

    if (friends) {
      friends.show(1 - THREE.MathUtils.smoothstep(near, 0.15, 0.7));
      if (at > 0) friends.update(still ? 0 : elapsed);
    }

    if (elsewhere && !visiting && at === 0) {
      elsewhere = false;
      onZoom(false);
    }
    if (friends) {
      const half = LAYOUTS[layout].talk.gap / 2 + 1.6;
      company = screenRect(
        new THREE.Box3(
          new THREE.Vector3(-half, 0, -1.5),
          new THREE.Vector3(half, 11.8, 1.5),
        ),
        friends.group.matrixWorld,
        camera,
        width,
        height,
      );
    }
    refresh();
    if (!look.hidden) place(look, touchable(subject));
    if (!friendsSpot.hidden) place(friendsSpot, touchable(company));
  }

  return {
    update,
    scenery: board.group,
    get idle() {
      return visiting && at === 1 && !reading && !listening;
    },
    suspend(value) {
      suspended = value;
      home.hidden = value || !visiting;
      refresh();
    },
    setFriends(loaded) {
      friends = loaded;
      board.group.add(loaded.group);
      gather();
    },
    setAvailable(value) {
      available = value;
      refresh();
    },
  };
}
