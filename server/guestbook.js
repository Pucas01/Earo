import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { createNotifier } from "./discord.js";

const LIMITS = {
  name: 40,
  website: 200,
  message: 500,
  reply: 500,
  picture: 2 * 1024 * 1024,
  body: 3 * 1024 * 1024,
  waiting: 100,
};
const WINDOW = 10 * 60 * 1000;
const TYPES = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function kindOf(bytes) {
  if (
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  )
    return "webp";
  return null;
}

function text(value, limit, label) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string")
    throw new Refusal(400, `${label} has to be text.`);
  const clean = value
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f‪-‮⁦-⁩]/g, "")
    .trim();
  if (clean.length > limit)
    throw new Refusal(400, `${label} can be ${limit} characters at most.`);
  return clean;
}

function link(value) {
  const typed = text(value, LIMITS.website, "Website");
  if (!typed) return "";
  try {
    const url = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`,
    );
    if (
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.hostname.includes(".") &&
      !url.username
    )
      return url.href;
  } catch {}
  throw new Refusal(
    400,
    "Website needs to be an address like example.com. You can also leave it empty.",
  );
}

function picture(value) {
  if (!value) return null;
  const match =
    typeof value === "string" &&
    /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+=*)$/.exec(value);
  if (!match)
    throw new Refusal(400, "The picture has to be a PNG, JPEG or WebP.");
  const bytes = Buffer.from(match[1], "base64");
  if (bytes.length > LIMITS.picture)
    throw new Refusal(413, "That picture is too large.");
  const kind = kindOf(bytes);
  if (!kind)
    throw new Refusal(400, "The picture has to be a PNG, JPEG or WebP.");
  return { bytes, kind };
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json\b/i.test(request.headers["content-type"] ?? ""))
      return reject(new Refusal(415, "Send JSON."));
    const parts = [];
    let size = 0;
    request.on("data", (part) => {
      size += part.length;
      if (size <= LIMITS.body) parts.push(part);
    });
    request.on("error", reject);
    request.on("end", () => {
      if (size > LIMITS.body)
        return reject(new Refusal(413, "That note is too large."));
      try {
        const body = JSON.parse(Buffer.concat(parts).toString("utf8"));
        if (!body || typeof body !== "object") throw new Error();
        resolve(body);
      } catch {
        reject(new Refusal(400, "That note couldn't be read."));
      }
    });
  });
}

function limiter(most) {
  const seen = new Map();
  const recent = (who) =>
    (seen.get(who) ?? []).filter((time) => Date.now() - time < WINDOW);
  return {
    full: (who) => recent(who).length >= most,
    count(who) {
      if (seen.size > 5000) seen.clear();
      seen.set(who, [...recent(who), Date.now()]);
    },
  };
}

export function createGuestbook({
  folder = process.env.EARO_DATA || path.resolve("guestbook-data"),
  trustProxy = process.env.TRUST_PROXY === "1",
} = {}) {
  const pictures = path.join(folder, "pictures");
  const notesFile = path.join(folder, "notes.json");
  const keyFile = path.join(folder, "admin-key");
  const posts = limiter(3);
  const misses = limiter(20);
  let key;
  const tokenFor = (id) =>
    createHmac("sha256", key).update(id).digest("base64url");
  const discord = createNotifier({ folder, tokenFor });

  function prepare() {
    if (key) return;
    mkdirSync(pictures, { recursive: true, mode: 0o700 });
    if (!process.env.EARO_ADMIN_KEY && !existsSync(keyFile)) {
      writeFileSync(keyFile, `${randomBytes(24).toString("base64url")}\n`, {
        mode: 0o600,
      });
      console.log(`Guestbook admin key written to ${keyFile}`);
    }
    discord.prepare();
    key = process.env.EARO_ADMIN_KEY || readFileSync(keyFile, "utf8").trim();
  }

  const load = () =>
    existsSync(notesFile) ? JSON.parse(readFileSync(notesFile, "utf8")) : [];

  function save(notes) {
    writeFileSync(`${notesFile}.new`, JSON.stringify(notes, null, 2), {
      mode: 0o600,
    });
    renameSync(`${notesFile}.new`, notesFile);
  }

  const visitor = (request) =>
    (trustProxy &&
      (request.headers["cf-connecting-ip"] ||
        request.headers["x-forwarded-for"]?.split(",").at(-1).trim())) ||
    request.socket.remoteAddress ||
    "unknown";

  const digest = (value) => createHash("sha256").update(value).digest();
  const carries = (request, secret) =>
    timingSafeEqual(
      digest(request.headers.authorization ?? ""),
      digest(`Bearer ${secret}`),
    );

  function requireOwner(request, id) {
    const who = visitor(request);
    if (misses.full(who))
      throw new Refusal(429, "Too many wrong keys. Try again in ten minutes.");
    if (carries(request, key) || (id && carries(request, tokenFor(id)))) return;
    misses.count(who);
    throw new Refusal(401, "That key isn't right.");
  }

  const shown = ({
    id,
    name,
    website,
    message,
    picture: file,
    reply,
    time,
  }) => ({ id, name, website, message, picture: file, reply, time });

  function reply(response, status, body) {
    response.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(JSON.stringify(body));
  }

  async function route(request, response, parts) {
    const { method } = request;
    const [first, second] = parts;

    if (!first && method === "GET") {
      return reply(
        response,
        200,
        load()
          .filter((note) => note.approved)
          .reverse()
          .map(shown),
      );
    }

    if (!first && method === "POST") {
      const who = visitor(request);
      if (posts.full(who))
        throw new Refusal(
          429,
          "You've left a few notes already. Try again in ten minutes.",
        );
      const body = await readBody(request);
      const name = text(body.name, LIMITS.name, "Name");
      const message = text(body.message, LIMITS.message, "Message");
      const website = link(body.website);
      const image = picture(body.picture);
      if (!name) throw new Refusal(400, "Add a name.");
      if (!message && !image)
        throw new Refusal(400, "Write a message or add a picture.");
      const notes = load();
      if (notes.filter((note) => !note.approved).length >= LIMITS.waiting)
        throw new Refusal(503, "The board isn't taking new notes right now.");
      const id = randomUUID();
      const file = image ? `${id}.${image.kind}` : "";
      if (image)
        writeFileSync(path.join(pictures, file), image.bytes, { mode: 0o600 });
      const note = {
        id,
        name,
        website,
        message,
        picture: file,
        reply: "",
        time: new Date().toISOString(),
        approved: false,
      };
      notes.push(note);
      save(notes);
      posts.count(who);
      discord.notify("new", note);
      return reply(response, 201, { waiting: true });
    }

    if (first === "pictures" && second && method === "GET") {
      const note = load().find((entry) => entry.picture === second);
      if (note && !note.approved) requireOwner(request, note.id);
      const location = note && path.join(pictures, note.picture);
      if (!location || !existsSync(location))
        throw new Refusal(404, "No such picture.");
      response.writeHead(200, {
        "Content-Type": TYPES[path.extname(location).slice(1)],
        "Cache-Control": note.approved ? "public, max-age=3600" : "no-store",
        "Content-Security-Policy": "default-src 'none'",
        "X-Content-Type-Options": "nosniff",
      });
      return response.end(readFileSync(location));
    }

    if (first === "admin" && !second && method === "GET") {
      requireOwner(request);
      return reply(response, 200, load().reverse());
    }

    if (first && !second && ["GET", "PATCH", "DELETE"].includes(method)) {
      requireOwner(request, first);
      const body = method === "PATCH" ? await readBody(request) : null;
      const notes = load();
      const index = notes.findIndex((note) => note.id === first);
      if (index < 0) throw new Refusal(404, "That note is gone.");
      const note = notes[index];
      if (method === "GET") return reply(response, 200, note);
      if (method === "DELETE") {
        notes.splice(index, 1);
        save(notes);
        discord.notify("deleted", note);
        if (note.picture) {
          try {
            unlinkSync(path.join(pictures, note.picture));
          } catch (error) {
            if (error.code !== "ENOENT") throw error;
          }
        }
        return reply(response, 200, {});
      }
      const approving = body.approved === true && !note.approved;
      if (typeof body.approved === "boolean") note.approved = body.approved;
      if (body.reply !== undefined)
        note.reply = text(body.reply, LIMITS.reply, "Reply");
      save(notes);
      if (approving) discord.notify("approved", note);
      return reply(response, 200, note);
    }

    throw new Refusal(404, "Nothing here.");
  }

  return function guestbook(request, response, next) {
    const { pathname } = new URL(request.url, "http://localhost");
    const match = /^\/api\/guestbook(?:\/(.*))?$/.exec(pathname);
    if (!match) return next();
    Promise.resolve()
      .then(() => {
        prepare();
        return route(
          request,
          response,
          (match[1] ?? "").split("/").filter(Boolean),
        );
      })
      .catch((error) => {
        if (!(error instanceof Refusal)) console.error(error);
        if (response.headersSent) return response.end();
        reply(response, error.status ?? 500, {
          error:
            error instanceof Refusal
              ? error.message
              : "The guestbook hit a problem.",
        });
      });
  };
}
