import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const TEMPLATE = {
  webhookUrl: "",
  userId: "",
  enabled: true,
  siteUrl: "http://localhost:5173",
};
const COLOURS = { new: 0x4cc4ee, approved: 0x8fd13c, deleted: 0xe0364a };
const TITLES = {
  new: "New guestbook note",
  approved: "Note approved",
  deleted: "Note deleted",
};

const plain = (value) => value.replace(/[\\`*_~|<>[\]()#]/g, "\\$&");

export function createNotifier({ folder, tokenFor }) {
  const file = path.join(folder, "discord-webhook.json");

  function prepare() {
    if (!existsSync(file))
      writeFileSync(file, `${JSON.stringify(TEMPLATE, null, 2)}\n`, {
        mode: 0o600,
      });
  }

  async function send(event, note) {
    const config = JSON.parse(readFileSync(file, "utf8"));
    if (!config.webhookUrl || config.enabled === false) return;
    const waiting = event === "new";
    const lines = [`**${plain(note.name)}**`];
    if (note.website) lines.push(plain(note.website));
    if (note.message) lines.push("", plain(note.message));
    if (waiting) {
      const site = (config.siteUrl || TEMPLATE.siteUrl).replace(/\/+$/, "");
      lines.push(
        "",
        `**[Review and approve](${site}/admin.html#${note.id}.${tokenFor(note.id)})**`,
      );
    }
    const embed = {
      title: TITLES[event],
      color: COLOURS[event],
      description: lines.join("\n"),
      timestamp: note.time,
    };
    const mention =
      waiting && /^\d+$/.test(config.userId ?? "") ? config.userId : null;
    const payload = {
      content: mention ? `<@${mention}>` : "",
      embeds: [embed],
      allowed_mentions: { parse: [], users: mention ? [mention] : [] },
    };
    const form = new FormData();
    const picture =
      waiting && note.picture && path.join(folder, "pictures", note.picture);
    if (picture && existsSync(picture)) {
      embed.image = { url: `attachment://${note.picture}` };
      form.append("files[0]", new Blob([readFileSync(picture)]), note.picture);
    }
    form.append("payload_json", JSON.stringify(payload));
    const response = await fetch(config.webhookUrl, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Discord answered ${response.status}`);
  }

  return {
    prepare,
    notify(event, note) {
      send(event, note).catch((error) =>
        console.error(
          `Guestbook Discord message failed: ${error.cause?.code ?? error.name}${error.message.startsWith("Discord") ? `, ${error.message}` : ""}`,
        ),
      );
    },
  };
}
