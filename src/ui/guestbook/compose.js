import { dismisser, element } from "../dom.js";
import { leaveNote } from "./api.js";
import { createDoodle } from "./doodle.js";

const LONGEST_SIDE = 1000;
const LARGEST = 1.9 * 1024 * 1024;

function field(label, input, hint) {
  const node = element("label", "guest-field");
  const name = element("span", "", label);
  if (hint) name.append(element("small", "", hint));
  node.append(name, input);
  return node;
}

function input(tag, name, limit, extra) {
  const node = element(tag);
  Object.assign(node, { name, maxLength: limit, ...extra });
  return node;
}

const asDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

async function shrink(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(
      "That file couldn't be opened as a picture. Try a PNG or JPEG.",
    );
  }
  const scale = Math.min(
    1,
    LONGEST_SIDE / Math.max(bitmap.width, bitmap.height),
  );
  const canvas = element("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.85),
  );
  if (!blob || blob.size > LARGEST)
    throw new Error("That picture is too large, even after shrinking it.");
  return asDataUrl(blob);
}

export function createComposer(container) {
  const dialog = element("dialog", "guest-compose");
  dialog.setAttribute("aria-labelledby", "compose-title");
  const dismiss = dismisser(dialog);
  const form = element("form");
  const title = element("h2", "", "Leave a note");
  title.id = "compose-title";

  const name = input("input", "name", 40, {
    required: true,
    autocomplete: "nickname",
  });
  const website = input("input", "website", 200, {
    inputMode: "url",
    autocomplete: "url",
  });
  const message = input("textarea", "message", 500, { rows: 2 });

  const doodle = createDoodle();
  const file = element("input");
  Object.assign(file, { name: "file", type: "file", accept: "image/*" });
  const preview = element("img", "guest-preview");
  preview.alt = "The picture you attached";
  preview.hidden = true;
  const attach = element("div", "guest-attach");
  const remove = element("button", "guest-button", "Remove picture");
  remove.type = "button";
  remove.hidden = true;
  attach.append(
    field(
      "Choose a picture",
      file,
      "You can also drop or paste one. GIFs become a still.",
    ),
    preview,
    remove,
  );

  const modes = element("fieldset", "guest-modes");
  modes.append(element("legend", "", "Picture"));
  const panels = { none: null, draw: doodle.node, attach };
  const radios = {};
  const choices = element("div", "guest-choices");
  for (const [value, label] of [
    ["none", "None"],
    ["draw", "Draw one"],
    ["attach", "Attach one"],
  ]) {
    const choice = element("label");
    const radio = element("input");
    Object.assign(radio, { type: "radio", name: "mode", value });
    radio.addEventListener("change", () => choose(value));
    radios[value] = radio;
    choice.append(radio, element("span", "", label));
    choices.append(choice);
  }
  modes.append(choices, doodle.node, attach);

  const status = element("p", "guest-status");
  status.setAttribute("role", "alert");
  const send = element("button", "guest-button go", "Pin it");
  send.type = "submit";
  const cancel = element("button", "guest-button", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", dismiss);
  const actions = element("div", "guest-actions");
  actions.append(cancel, send);
  const who = element("div", "guest-who");
  who.append(field("Name", name), field("Website", website, "Optional"));
  const foot = element("div", "guest-foot");
  foot.append(status, actions);
  form.append(title, who, field("Message", message), modes, foot);

  const done = element("div", "guest-done");
  const thanks = element("h2", "", "Note sent");
  thanks.tabIndex = -1;
  const close = element("button", "guest-button go", "Back to the board");
  close.type = "button";
  close.addEventListener("click", dismiss);
  done.append(
    thanks,
    element("p", "", "It appears on the board once Pucas01 approves it."),
    close,
  );
  done.hidden = true;

  dialog.append(form, done);
  container.append(dialog);

  let mode = "none";
  let attached = "";
  let sending = false;

  function choose(value) {
    mode = value;
    radios[value].checked = true;
    for (const [key, panel] of Object.entries(panels))
      if (panel) panel.hidden = key !== value;
    status.textContent = "";
  }

  function show(address) {
    attached = address;
    preview.hidden = remove.hidden = !address;
    if (address) preview.src = address;
    else {
      preview.removeAttribute("src");
      file.value = "";
    }
  }

  async function take(chosen) {
    if (!chosen) return;
    choose("attach");
    try {
      show(await shrink(chosen));
    } catch (error) {
      show("");
      status.textContent = error.message;
    }
  }

  file.addEventListener("change", () => take(file.files[0]));
  remove.addEventListener("click", () => {
    show("");
    file.focus();
  });
  dialog.addEventListener("dragover", (e) => e.preventDefault());
  dialog.addEventListener("drop", (e) => {
    e.preventDefault();
    take(
      [...e.dataTransfer.files].find((entry) =>
        entry.type.startsWith("image/"),
      ),
    );
  });
  dialog.addEventListener("paste", (e) => {
    const image = [...e.clipboardData.files].find((entry) =>
      entry.type.startsWith("image/"),
    );
    if (!image) return;
    e.preventDefault();
    take(image);
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (sending) return;
    const drawn =
      mode === "draw" ? doodle.read() : mode === "attach" ? attached : "";
    if (!name.value.trim()) {
      status.textContent = "Add a name.";
      name.focus();
      return;
    }
    if (!message.value.trim() && !drawn) {
      status.textContent = "Write a message or add a picture.";
      return;
    }
    sending = true;
    send.disabled = true;
    send.textContent = "Sending...";
    status.textContent = "";
    try {
      await leaveNote({
        name: name.value,
        website: website.value,
        message: message.value,
        picture: drawn,
      });
      form.reset();
      doodle.clear();
      show("");
      choose("none");
      form.hidden = true;
      done.hidden = false;
      thanks.focus();
    } catch (error) {
      status.textContent = error.message;
      if (error.message.startsWith("Website")) website.focus();
    }
    sending = false;
    send.disabled = false;
    send.textContent = "Pin it";
  });

  choose("none");

  return {
    get visible() {
      return dialog.open;
    },
    open() {
      form.hidden = false;
      done.hidden = true;
      status.textContent = "";
      dialog.showModal();
      name.focus();
    },
  };
}
