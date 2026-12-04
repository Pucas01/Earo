import { songShelves } from "../data/songs.js";
import { aeroWindow, element, prefersStill, scaleWithScreen } from "./dom.js";

const CLOSE_MS = 430;

function cover(art) {
  const frame = element("span", "song-art");
  const image = element("img");
  image.src = `${import.meta.env.BASE_URL}images/songs/${art}.webp`;
  image.alt = "";
  image.width = image.height = 42;
  image.addEventListener("error", () => image.remove());
  frame.append(image);
  return frame;
}

function row({ title, by, href, art }) {
  const item = element("li");
  const node = element(href ? "a" : "div", "song");
  if (href) {
    node.href = href;
    node.target = "_blank";
    node.rel = "noopener";
  }
  const words = element("span", "song-words");
  words.append(element("strong", "", title));
  if (by) words.append(element("small", "", by));
  node.append(cover(art), words);
  item.append(node);
  return item;
}

export function createSongsPanel(
  shelves = songShelves,
  label = "My fav Miku and Teto songs",
  variant = "",
) {
  const node = element("div", `song-stack ${variant}`.trim());
  node.setAttribute("role", "dialog");
  node.setAttribute("aria-label", label);
  node.hidden = true;
  for (const { heading, tone, songs, note } of shelves) {
    const shelf = aeroWindow(heading, tone);
    if (note) shelf.body.append(element("p", "song-note", note));
    if (songs.length) {
      const list = element("ul", "songs");
      list.append(...songs.map(row));
      shelf.body.append(list);
    } else {
      shelf.body.append(element("p", "", "No songs picked yet."));
    }
    node.append(shelf.node);
  }

  scaleWithScreen(node);

  let closing;
  function reveal(value) {
    clearTimeout(closing);
    node.classList.remove("closing");
    node.inert = false;
    if (value || prefersStill()) {
      node.hidden = !value;
      return;
    }
    node.classList.add("closing");
    node.inert = true;
    closing = setTimeout(() => {
      node.hidden = true;
      node.classList.remove("closing");
    }, CLOSE_MS);
  }

  return { node, reveal };
}
