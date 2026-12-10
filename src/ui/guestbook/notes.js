import { dismisser, element } from "../dom.js";
import { pictureAddress, readNotes } from "./api.js";
import { createComposer } from "./compose.js";

const PAPERS = ["lemon", "sky", "leaf", "pearl"];
const TILTS = [-1.6, 1.1, -0.6, 1.8, 0.4, -1.1];
const day = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const seed = (id) =>
  [...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);

function button(className, label, action) {
  const node = element("button", className, label);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}

export function createNotes(container, onChange) {
  const node = element("section", "guest-board");
  node.setAttribute("aria-labelledby", "guest-title");
  node.inert = true;

  const heading = element("div", "guest-heading");
  const title = element("h2", "", "Guestbook");
  title.id = "guest-title";
  const words = element("div");
  words.append(
    title,
    element("p", "", "Leave a message, a doodle or a picture."),
  );
  const composer = createComposer(container);
  heading.append(
    words,
    button("guest-button go", "Leave a note", () => composer.open()),
  );

  const wall = element("ul", "guest-wall");
  wall.tabIndex = 0;
  wall.setAttribute("aria-label", "Notes");
  const state = element("div", "guest-state");
  state.setAttribute("role", "status");
  node.append(heading, state, wall);

  const viewer = element("dialog", "guest-viewer");
  const large = element("img");
  const dismiss = dismisser(viewer);
  viewer.append(large, button("guest-button", "Close", dismiss));
  viewer.addEventListener("click", (e) => e.target === viewer && dismiss());
  container.append(viewer);

  function card(note) {
    const item = element(
      "li",
      `guest-note ${PAPERS[seed(note.id) % PAPERS.length]}`,
    );
    item.style.setProperty(
      "--tilt",
      `${TILTS[seed(note.id) % TILTS.length]}deg`,
    );
    const pin = element("span", "guest-pin");
    pin.setAttribute("aria-hidden", "true");
    item.append(pin);
    if (note.picture) {
      const image = element("img");
      image.src = pictureAddress(note.picture);
      image.alt = `Picture from ${note.name}`;
      image.addEventListener("load", onChange);
      const frame = button("guest-picture", "", () => {
        large.src = image.src;
        large.alt = image.alt;
        viewer.showModal();
      });
      frame.setAttribute("aria-label", `Enlarge the picture from ${note.name}`);
      frame.append(image);
      image.addEventListener("error", () => {
        frame.replaceWith(
          element("p", "guest-missing", "This picture didn't load."),
        );
        onChange();
      });
      item.append(frame);
    }
    if (note.message) item.append(element("p", "guest-message", note.message));
    const signed = element("p", "guest-signed");
    const who = element(note.website ? "a" : "strong", "", note.name);
    if (note.website) {
      who.href = note.website;
      who.target = "_blank";
      who.rel = "noopener noreferrer nofollow ugc";
    }
    const when = element("time", "", day.format(new Date(note.time)));
    when.dateTime = note.time;
    signed.append(who, when);
    item.append(signed);
    if (note.reply) {
      const answer = element("p", "guest-reply");
      answer.append(element("strong", "", "Pucas01: "), note.reply);
      item.append(answer);
    }
    return item;
  }

  let loading = false;
  let cards = [];
  let columns = 0;
  wall.addEventListener("scroll", onChange, { passive: true });

  const columnsWanted = () =>
    Number.parseInt(getComputedStyle(wall).getPropertyValue("--columns")) || 1;

  function arrange() {
    columns = columnsWanted();
    const stacks = Array.from({ length: columns }, () =>
      element("ul", "guest-stack"),
    );
    cards.forEach((item, i) => stacks[i % columns].append(item));
    wall.replaceChildren(
      ...(cards.length
        ? stacks.map((stack) => {
            const column = element("li", "guest-column");
            column.append(stack);
            return column;
          })
        : []),
    );
  }

  new ResizeObserver(() => {
    if (cards.length && columnsWanted() !== columns) {
      arrange();
      onChange();
    }
  }).observe(node);

  async function refresh() {
    if (loading) return;
    loading = true;
    if (!cards.length)
      state.replaceChildren(element("p", "", "Fetching notes..."));
    try {
      const notes = await readNotes();
      cards = notes.map(card);
      arrange();
      state.replaceChildren(
        ...(notes.length
          ? []
          : [element("p", "", "No notes yet. Be the first to pin one.")]),
      );
    } catch (error) {
      cards = [];
      arrange();
      state.replaceChildren(
        element("p", "", error.message),
        button("guest-button", "Try again", refresh),
      );
    }
    loading = false;
    onChange();
  }

  let placed = null;

  return {
    node,
    refresh,
    get busy() {
      return composer.visible || viewer.open;
    },
    shape(name, pixels) {
      node.classList.toggle("tall", name === "tall");
      node.style.width = `${pixels.width}px`;
      node.style.height = `${pixels.height}px`;
    },
    place(transform) {
      node.inert = transform === null;
      node.classList.toggle("is-front", transform !== null);
      if (transform === placed) return;
      placed = transform;
      node.style.transform = transform ?? "none";
    },
  };
}
