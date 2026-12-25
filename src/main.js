import * as THREE from "three";
import { createBookcase } from "./scene/bookcase.js";
import { createEnvironment } from "./scene/environment.js";
import { castFrom, createSun } from "./scene/shadows.js";
import { createTvCorner } from "./scene/tvCorner.js";
import { createAboutView } from "./ui/aboutView.js";
import { createAdoView } from "./ui/adoView.js";
import { createGuestbookView } from "./ui/guestbookView.js";
import { createLoader } from "./ui/loader.js";
import { createMangaView } from "./ui/mangaView.js";
import { createPerfOverlay, stratusStats } from "./ui/perfOverlay.js";
import { createStratusRenderer } from "./render/stratusRenderer.js";
import { prefersStill } from "./ui/dom.js";
import { createSettingsView } from "./ui/settingsView.js";
import { createShelfView } from "./ui/shelfView.js";
import { createTvView } from "./ui/tvView.js";
import { loadAdo } from "./character/ado.js";
import { loadNatsuki } from "./character/natsuki.js";
import { loadConversation } from "./character/conversation.js";
import { onChange, settings } from "./settings.js";

const canvas = document.querySelector("#stage");
const loader = createLoader(document.querySelector("main"));

async function start() {
  const renderer = await createStratusRenderer(canvas);
  const pixelRatio = () =>
    settings.quality === "low" ? 1 : Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(pixelRatio());

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.5, 1000);
  const environment = createEnvironment(scene);
  const sunAt = createSun(scene);
  let tvCorner;
  let shift = 0;
  let character;
  let herPlace = 0;
  let shore = { x: 0, z: 0, radius: 3.7 };

  const shot = {
    target: new THREE.Vector3(0.25, 4.55, 0),
    distance: 26,
    height: 1.5,
  };

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const halfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const tall = camera.aspect <= 1.2;
    shot.distance = tall
      ? Math.max(30, 10.5 / (2 * halfFov * camera.aspect))
      : Math.max(28, 24 / (2 * halfFov * camera.aspect));
    shift = tall ? 0 : w * 0.13;
    camera.setViewOffset(w, h, -shift, 0, w, h);
    herPlace = tall ? 0 : 1.6;
    environment.platform.position.x = herPlace;
    if (character) character.seatHome.position.x = herPlace;
    if (tvCorner) {
      tvCorner.position.set(
        tall ? 0.2 : -9.0,
        tall ? 10.4 : 0,
        tall ? -9 : -2.6,
      );
      tvCorner.rotation.y = tall ? 0.16 : 0.34;
      tvCorner.scale.setScalar(tall ? 0.72 : 1);
      shore = tall
        ? { x: herPlace, z: 0, radius: 3.7 }
        : { x: tvCorner.position.x, z: tvCorner.position.z, radius: 7.2 };
    }
  }
  const reflections = renderer.reflections;
  const texturesDone = new Promise((resolve) => {
    THREE.DefaultLoadingManager.onLoad = resolve;
    setTimeout(resolve, 12000);
  });
  const tv = createTvCorner(reflections);
  tvCorner = tv.corner;
  scene.add(tvCorner);
  const updateTv = tv.update;
  const container = document.querySelector("main");
  const bookcase = createBookcase(reflections);
  const others = (self) => (zoomed) =>
    [shelf, screen, me, library, guests]
      .filter((view) => view !== self())
      .forEach((view) => view.setAvailable(!zoomed));
  const shelf = createShelfView({ container, tv, onZoom: others(() => shelf) });
  const screen = createTvView({ container, tv, onZoom: others(() => screen) });
  const me = createAboutView({ container, onZoom: others(() => me) });
  const library = createMangaView({
    container,
    scene,
    bookcase,
    onZoom: others(() => library),
  });
  const guests = createGuestbookView({
    container,
    scene,
    reflections,
    onZoom: others(() => guests),
  });
  const ado = createAdoView({
    container,
    scene,
    reflections,
    onAway: (away) => guests.suspend(away),
  });
  new ResizeObserver(resize).observe(canvas);
  resize();
  createSettingsView({ container });
  onChange(() => {
    renderer.setPixelRatio(pixelRatio());
    resize();
  });

  const pointer = new THREE.Vector2();
  const eased = new THREE.Vector2();
  const centre = new THREE.Vector2();

  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    pointer.set(
      (e.clientX / window.innerWidth) * 2 - 1,
      (e.clientY / window.innerHeight) * 2 - 1,
    );
  });
  const clock = new THREE.Timer();
  clock.connect(document);
  let elapsed = 0;
  const perf = createPerfOverlay({
    canvas,
    stats: stratusStats(renderer),
  });

  renderer.setAnimationLoop((now) => {
    perf.begin();
    clock.update(now);
    const dt = Math.min(clock.getDelta(), 0.05);
    const still = prefersStill();
    if (!still) elapsed += dt;

    const ease = 1 - Math.exp(-dt * 5);
    eased.lerp(still ? centre : pointer, ease);
    const azimuth = eased.x * 0.09;
    camera.position.set(
      shot.target.x + Math.sin(azimuth) * shot.distance,
      shot.target.y + shot.height - eased.y * 0.7,
      shot.target.z + Math.cos(azimuth) * shot.distance,
    );
    const size = { width: canvas.clientWidth, height: canvas.clientHeight };
    let view = shelf.update({
      camera,
      target: shot.target,
      dt,
      still,
      shift,
      ...size,
    });
    view = screen.update({ camera, view, dt, still, ...size });
    library.walk({ dt, still, home: herPlace, homeYaw: character?.yaw ?? 0 });
    me.update({ camera, view, dt, still, ...size });
    library.update({ camera, view, dt, still, ...size });
    guests.update({
      camera,
      view,
      shore,
      pointer: eased,
      elapsed,
      dt,
      still,
      ...size,
    });
    ado.update({
      camera,
      pointer: eased,
      ready: guests.idle,
      dt,
      still,
      ...size,
    });
    screen.project({ camera, ...size });

    environment.update(elapsed);
    updateTv(elapsed);
    bookcase.update(elapsed);
    if (character) {
      character.update(elapsed);
    }
    sunAt(camera.position.x);
    perf.beforeRender();
    renderer.render(scene, camera);
    perf.end();
  });

  loadNatsuki(`${import.meta.env.BASE_URL}models/`, reflections).then(
    (loaded) => {
      character = loaded;
      loaded.root.rotation.y = loaded.yaw;
      loaded.root.position.x = herPlace;
      loaded.seatHome.position.x = herPlace;
      loaded.seatHome.rotation.y = loaded.yaw;
      scene.add(loaded.root, loaded.seatHome);
      me.setCharacter(loaded);
      library.setCharacter(loaded);
      guests.setAvailable(true);
      loadAdo(import.meta.env.BASE_URL).then(
        (figure) => {
          castFrom(figure.root, ado.scenery);
          ado.setAdo(figure);
        },
        (error) => console.error("Ado didn't load", error),
      );
      const friends = loadConversation(import.meta.env.BASE_URL).then(
        guests.setFriends,
        (error) => console.error("Miku and Teto didn't load", error),
      );
      Promise.allSettled([...tv.models, texturesDone, friends])
        .then(() =>
          castFrom(
            tvCorner,
            bookcase.group,
            loaded.root,
            loaded.seatHome,
            guests.scenery,
          ),
        )
        .then(() => renderer.compileAsync(scene, camera))
        .then(() =>
          scene.traverse((node) =>
            [node.material]
              .flat()
              .forEach(
                (material) =>
                  material?.map && renderer.initTexture(material.map),
              ),
          ),
        )
        .finally(loader.finish);
    },
    (error) =>
      loader.fail(
        "Natsuki didn't load. Check your connection and reload.",
        error,
      ),
  );
}

const phone = window.matchMedia(
  "(pointer: coarse) and (hover: none) and (max-width: 900px), (pointer: coarse) and (hover: none) and (max-height: 500px)",
);

function failed(error) {
  const chromium = navigator.userAgentData?.brands.some(
    ({ brand }) => brand === "Chromium",
  );
  loader.fail(
    chromium
      ? "This page needs WebGPU. Open chrome://flags, set these two to Enabled, then click Relaunch:\n#enable-unsafe-webgpu\n#enable-vulkan"
      : "This page needs WebGPU. Try an up to date Chrome or Firefox.",
    error,
  );
}

if (phone.matches) {
  loader.block(
    "This site doesn't work on phones yet. you dont understand how hard that shit is.",
  );
  phone.addEventListener("change", () => location.reload());
} else start().catch(failed);
