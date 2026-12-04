const ROOT = "api/guestbook";
const form = document.querySelector("#sign-in");
const field = document.querySelector("#key");
const status = document.querySelector("#status");
const list = document.querySelector("#notes");
const [single, token] = location.hash.slice(1).split(".");
let key = token ?? "";

if (!key) {
  try {
    key = sessionStorage.getItem("guestbook-key") ?? "";
  } catch {}
}

function remember(value) {
  key = value;
  if (token) return;
  try {
    sessionStorage.setItem("guestbook-key", value);
  } catch {}
}

async function call(path, method = "GET", body) {
  const headers = { Authorization: `Bearer ${key}` };
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch(`${ROOT}${path}`, {
    method,
    headers,
    body: body && JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) {
      remember("");
      list.replaceChildren();
      form.hidden = Boolean(token);
      if (token) throw new Error("This link isn't valid any more.");
    }
    throw new Error(result?.error ?? "The guestbook isn't answering.");
  }
  return result;
}

function make(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function action(label, run, className) {
  const button = make("button", label, className);
  button.type = "button";
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      const result = await run();
      if (result !== false) {
        if (token && !result.id) {
          list.replaceChildren();
          status.textContent = "Note deleted.";
        } else await show();
      }
    } catch (error) {
      status.textContent = error.message;
    }
    button.disabled = false;
  });
  return button;
}

async function picture(image, file) {
  const response = await fetch(`${ROOT}/pictures/${encodeURIComponent(file)}`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!response.ok) {
    image.replaceWith(make("p", "This picture didn't load."));
    return;
  }
  image.src = URL.createObjectURL(await response.blob());
  image.addEventListener("load", () => URL.revokeObjectURL(image.src), {
    once: true,
  });
}

function card(note) {
  const item = make("li");
  item.append(
    make(
      "p",
      `${note.approved ? "On the board" : "Waiting"} · ${note.name} · ${new Date(note.time).toLocaleString()}`,
      "meta",
    ),
  );
  if (note.website) item.append(make("p", note.website, "meta"));
  if (note.message) item.append(make("p", note.message, "message"));
  if (note.picture) {
    const image = make("img");
    image.alt = `Picture from ${note.name}`;
    item.append(image);
    picture(image, note.picture);
  }
  const answer = make("input");
  answer.value = note.reply;
  answer.maxLength = 500;
  answer.setAttribute("aria-label", `Reply to ${note.name}`);
  answer.placeholder = "Reply";
  const row = make("div", "", "row");
  row.append(
    action(
      note.approved ? "Take down" : "Approve",
      () => call(`/${note.id}`, "PATCH", { approved: !note.approved }),
      note.approved ? "" : "go",
    ),
    action("Save reply", () =>
      call(`/${note.id}`, "PATCH", { reply: answer.value }),
    ),
    action(
      "Delete",
      () =>
        confirm(`Delete the note from ${note.name}?`) &&
        call(`/${note.id}`, "DELETE"),
      "danger",
    ),
  );
  item.append(answer, row);
  return item;
}

async function show() {
  const notes = token
    ? [await call(`/${encodeURIComponent(single)}`)]
    : await call("/admin");
  notes.sort((a, b) => Number(a.approved) - Number(b.approved));
  form.hidden = true;
  status.textContent = notes.length ? "" : "No notes yet.";
  list.replaceChildren(...notes.map(card));
}

const start = () =>
  show().catch((error) => (status.textContent = error.message));

form.addEventListener("submit", (e) => {
  e.preventDefault();
  remember(field.value.trim());
  field.value = "";
  status.textContent = "";
  start();
});

form.hidden = Boolean(token);
window.addEventListener("hashchange", () => location.reload());

if (key) start();
