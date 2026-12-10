import * as THREE from "three";
import { prefersStill } from "./dom.js";

const SHORTEST_MS = 900;
const SLOW_MS = 25000;
const LEAVE_MS = 750;
const EXPECTED_ITEMS = 120;

export function createLoader(main) {
  const screen = document.querySelector("#status");
  const text = document.querySelector("#status-text");
  const retry = document.querySelector("#retry");
  const bar = screen.querySelector(".boot-bar");
  const fill = bar.firstElementChild;
  const percent = screen.querySelector(".boot-percent");
  const startedAt = performance.now();
  let shown = 0;
  let done = false;

  main.classList.add("loading");
  retry.addEventListener("click", () => location.reload());

  function progress(fraction) {
    shown = Math.max(shown, fraction);
    const value = Math.round(shown * 100);
    fill.style.transform = `scaleX(${shown})`;
    percent.textContent = `${value}%`;
    bar.setAttribute("aria-valuenow", value);
  }

  THREE.DefaultLoadingManager.onProgress = (url, loaded, total) => {
    if (!done)
      progress(Math.min(0.96, loaded / Math.max(total, EXPECTED_ITEMS)));
  };

  const slow = setTimeout(() => {
    text.textContent = "This is taking a while";
    retry.hidden = false;
  }, SLOW_MS);

  function fail(message, error) {
    console.error(error);
    done = true;
    clearTimeout(slow);
    screen.hidden = false;
    screen.classList.remove("leaving");
    screen.classList.add("failed");
    text.textContent = message;
    retry.hidden = false;
  }

  function block(message) {
    done = true;
    clearTimeout(slow);
    screen.hidden = false;
    screen.classList.add("failed");
    text.textContent = message;
    retry.hidden = true;
  }

  function finish() {
    if (done) return;
    done = true;
    clearTimeout(slow);
    progress(1);
    text.textContent = "Ready";
    retry.hidden = true;
    const still = prefersStill();
    setTimeout(
      () => {
        if (screen.classList.contains("failed")) return;
        screen.classList.add("leaving");
        main.classList.remove("loading");
        setTimeout(
          () => (screen.hidden = !screen.classList.contains("failed")),
          still ? 0 : LEAVE_MS,
        );
      },
      Math.max(still ? 0 : 250, SHORTEST_MS - (performance.now() - startedAt)),
    );
  }

  return { block, fail, finish };
}
