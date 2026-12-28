import version from "../../VERSION?raw";
import { chooseBackend } from "../render/stratusRenderer.js";
import { change, settings } from "../settings.js";
import { element } from "./dom.js";

const GEAR =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M10.12 4.43 L10.52 1.60 L13.48 1.60 L13.88 4.43 L16.02 5.32 L18.30 3.60 L20.40 5.70 L18.68 7.98 L19.57 10.12 L22.40 10.52 L22.40 13.48 L19.57 13.88 L18.68 16.02 L20.40 18.30 L18.30 20.40 L16.02 18.68 L13.88 19.57 L13.48 22.40 L10.52 22.40 L10.12 19.57 L7.98 18.68 L5.70 20.40 L3.60 18.30 L5.32 16.02 L4.43 13.88 L1.60 13.48 L1.60 10.52 L4.43 10.12 L5.32 7.98 L3.60 5.70 L5.70 3.60 L7.98 5.32Z M12 8.6a3.4 3.4 0 1 0 0 6.8a3.4 3.4 0 1 0 0-6.8Z"/></svg>';

function choiceRow(title, name, entries) {
  const row = element("fieldset", "settings-row");
  row.append(element("legend", "settings-label", title));
  const choices = element("div", "settings-choices");
  const inputs = entries.map(([value, text]) => {
    const label = element("label", "settings-choice");
    const input = element("input");
    Object.assign(input, { type: "radio", name, value });
    label.append(input, element("span", "", text));
    choices.append(label);
    return input;
  });
  row.append(choices);
  return { row, inputs };
}

export function createSettingsView({ container, backend, webGpu }) {
  const toggle = element("button", "settings-gear");
  toggle.type = "button";
  toggle.setAttribute("aria-label", "Settings");
  toggle.setAttribute("aria-haspopup", "dialog");
  toggle.setAttribute("aria-expanded", "false");
  toggle.innerHTML = GEAR;

  const panel = element("div", "settings-panel");
  panel.hidden = true;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Settings");

  const volumeId = "settings-volume";
  const volumeRow = element("div", "settings-row");
  const volumeLabel = element("label", "settings-label", "Volume");
  volumeLabel.htmlFor = volumeId;
  const volumeValue = element("output", "settings-value");
  volumeValue.htmlFor = volumeId;
  const volume = element("input", "settings-range");
  Object.assign(volume, {
    id: volumeId,
    type: "range",
    min: 0,
    max: 100,
    step: 1,
  });
  volumeRow.append(volumeLabel, volumeValue, volume);

  const quality = choiceRow("Graphics", "settings-quality", [
    ["high", "Gamer PC"],
    ["low", "Potato"],
  ]);
  const options = quality.inputs;

  const renderers = choiceRow("Renderer", "settings-renderer", [
    ["webgpu", "WebGPU"],
    ["webgl", "WebGL 2"],
  ]);
  for (const input of renderers.inputs) {
    input.checked = input.value === backend;
    input.disabled = input.value === "webgpu" && !webGpu;
    input.addEventListener(
      "change",
      () => input.checked && chooseBackend(input.value),
    );
  }
  if (!webGpu)
    renderers.row.append(
      element("p", "settings-hint", "WebGPU is not available in this browser."),
    );

  panel.append(
    volumeRow,
    quality.row,
    renderers.row,
    element("p", "settings-version", `Version ${version.trim()}`),
  );

  function sync() {
    const percent = Math.round(settings.volume * 100);
    volume.value = percent;
    volume.style.setProperty("--fill", `${percent}%`);
    volumeValue.textContent = `${percent}%`;
    for (const input of options)
      input.checked = input.value === settings.quality;
  }
  sync();

  volume.addEventListener("input", () => {
    change({ volume: Number(volume.value) / 100 });
    sync();
  });
  for (const input of options) {
    input.addEventListener(
      "change",
      () => input.checked && change({ quality: input.value }),
    );
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) volume.focus({ preventScroll: true });
  }
  toggle.addEventListener("click", () => setOpen(panel.hidden));
  window.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || panel.hidden) return;
    setOpen(false);
    toggle.focus();
  });
  window.addEventListener("pointerdown", (event) => {
    if (
      !panel.hidden &&
      !panel.contains(event.target) &&
      !toggle.contains(event.target)
    )
      setOpen(false);
  });

  container.append(toggle, panel);
}
