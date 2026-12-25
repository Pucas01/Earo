import { createReadStream, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import { createGuestbook } from "./guestbook.js";

const root = fileURLToPath(new URL("../dist", import.meta.url));
const port = Number(process.env.PORT) || 3000;
const behindProxy = process.env.TRUST_PROXY === "1";
const TYPES = {
  ".css": "text/css; charset=utf-8",
  ".fbx": "application/octet-stream",
  ".gif": "image/gif",
  ".glb": "model/gltf-binary",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".ogg": "audio/ogg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".wav": "audio/wav",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};
const SQUEEZABLE = new Set([
  ".bin",
  ".css",
  ".glb",
  ".html",
  ".js",
  ".json",
  ".obj",
  ".svg",
  ".ttf",
  ".wasm",
]);
const squeezed = new Map();
const brotli = promisify(brotliCompress);
const deflate = promisify(gzip);

async function squeeze(found, encoding) {
  const key = `${found.file}:${found.mtime}:${encoding}`;
  if (!squeezed.has(key)) {
    const body = await readFile(found.file);
    squeezed.set(
      key,
      encoding === "br"
        ? await brotli(body, {
            params: {
              [constants.BROTLI_PARAM_QUALITY]: 9,
              [constants.BROTLI_PARAM_SIZE_HINT]: body.length,
            },
          })
        : await deflate(body, { level: 9 }),
    );
  }
  return squeezed.get(key);
}

function cacheRule(file) {
  if (file.startsWith(path.join(root, "assets") + path.sep))
    return "public, max-age=31536000, immutable";
  if (file.endsWith(".html")) return "no-cache";
  return "public, max-age=86400";
}

function find(pathname) {
  try {
    let file = path.join(root, path.normalize(decodeURIComponent(pathname)));
    if (file !== root && !file.startsWith(root + path.sep)) return null;
    let stats = statSync(file);
    if (stats.isDirectory()) {
      file = path.join(file, "index.html");
      stats = statSync(file);
    }
    return { file, size: stats.size, mtime: stats.mtimeMs };
  } catch {
    return null;
  }
}

async function serve(request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405).end();
    return;
  }
  const found = find(new URL(request.url, "http://localhost").pathname);
  if (!found) {
    response.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
    return;
  }
  const headers = {
    "Content-Type":
      TYPES[path.extname(found.file).toLowerCase()] ??
      "application/octet-stream",
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": cacheRule(found.file),
  };
  const extension = path.extname(found.file).toLowerCase();
  if (SQUEEZABLE.has(extension)) headers.Vary = "Accept-Encoding";
  let status = 200;
  let start = 0;
  let end = found.size - 1;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? "");
  if (range && (range[1] || range[2])) {
    start = range[1]
      ? Number(range[1])
      : Math.max(found.size - Number(range[2]), 0);
    end = range[1] && range[2] ? Math.min(Number(range[2]), end) : end;
    if (start > end) {
      response
        .writeHead(416, { "Content-Range": `bytes */${found.size}` })
        .end();
      return;
    }
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${found.size}`;
  }
  const wanted = request.headers["accept-encoding"] ?? "";
  const encoding =
    status === 200 && SQUEEZABLE.has(extension) && found.size > 1024
      ? /\bbr\b/.test(wanted)
        ? "br"
        : /\bgzip\b/.test(wanted)
          ? "gzip"
          : null
      : null;
  if (encoding) {
    try {
      const body = await squeeze(found, encoding);
      response.writeHead(200, {
        ...headers,
        "Content-Encoding": encoding,
        "Content-Length": body.length,
      });
      response.end(request.method === "HEAD" ? undefined : body);
      return;
    } catch {
      response.destroy();
      return;
    }
  }
  headers["Content-Length"] = end - start + 1;
  response.writeHead(status, headers);
  if (request.method === "HEAD" || !found.size) response.end();
  else
    createReadStream(found.file, { start, end })
      .on("error", () => response.destroy())
      .pipe(response);
}

const guestbook = createGuestbook();
createServer((request, response) => {
  if (behindProxy) {
    if (request.headers["x-forwarded-proto"] === "http") {
      const host = request.headers.host ?? "localhost";
      response
        .writeHead(308, { Location: `https://${host}${request.url}` })
        .end();
      return;
    }
    response.setHeader("Strict-Transport-Security", "max-age=31536000");
  }
  guestbook(request, response, () => serve(request, response));
}).listen(port, () => console.log(`Earo on http://localhost:${port}`));
