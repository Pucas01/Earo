import { aeroWindow, element } from "./dom.js";

const REFRESH_MS = 15000;
const STATUS = {
  online: "Online",
  idle: "Idle",
  dnd: "Do Not Disturb",
  offline: "Offline",
};
const SPOTIFY_ID = /^[A-Za-z0-9]+$/;

function avatarUrl(user) {
  return user.avatar
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`
    : null;
}

function picture(className, source) {
  const frame = element("div", className);
  if (source) {
    const image = element("img");
    image.alt = "";
    image.src = source;
    image.addEventListener("error", () => image.remove());
    frame.append(image);
  }
  return frame;
}

function clock(milliseconds) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function createPresence(discordId) {
  const discordWindow = aeroWindow("Discord", "petal");
  const spotifyWindow = aeroWindow("Spotify", "leaf");
  const discord = discordWindow.body;
  const spotify = spotifyWindow.body;
  discord.classList.add("presence-row");
  spotify.classList.add("presence-row");

  let poll;
  let tick;
  let request;
  let loaded = false;
  let track = null;
  let progress = null;

  function message(row, text) {
    row.replaceChildren(element("p", "presence-note", text));
  }

  function showDiscord(data) {
    const user = data.discord_user;
    const state = STATUS[data.discord_status] ? data.discord_status : "offline";
    const text = element("div", "presence-text");
    const status = element("p", "presence-status", STATUS[state]);
    status.dataset.state = state;
    text.append(
      element("p", "presence-name", user.global_name || user.username),
      element("p", "presence-handle", `@${user.username}`),
      status,
    );
    const custom = data.activities?.find(
      (activity) => activity.type === 4,
    )?.state;
    const playing = data.activities?.find(
      (activity) => activity.type === 0,
    )?.name;
    if (custom) text.append(element("p", "presence-detail", custom));
    if (playing)
      text.append(element("p", "presence-detail", `Playing ${playing}`));
    discord.replaceChildren(
      picture("presence-picture round", avatarUrl(user)),
      text,
    );
  }

  function advance() {
    if (!track?.timestamps || !progress) return;
    const { start, end } = track.timestamps;
    const length = end - start;
    const at = Math.min(Date.now() - start, length);
    progress.bar.value = length > 0 ? at / length : 0;
    progress.time.textContent = `${clock(at)} / ${clock(length)}`;
  }

  function showSpotify(data) {
    track = data.listening_to_spotify ? data.spotify : null;
    progress = null;
    if (!track) {
      message(spotify, "Not listening to anything on Spotify right now.");
      return;
    }
    const text = element("div", "presence-text");
    const linked = SPOTIFY_ID.test(track.track_id ?? "");
    const song = element(linked ? "a" : "p", "presence-name", track.song);
    if (linked) {
      song.href = `https://open.spotify.com/track/${track.track_id}`;
      song.target = "_blank";
      song.rel = "noopener";
    }
    text.append(
      element("p", "presence-handle", "Listening now"),
      song,
      element("p", "presence-detail", track.artist.replaceAll(";", ",")),
    );
    if (track.timestamps?.end) {
      const bar = element("progress");
      bar.max = 1;
      bar.setAttribute("aria-label", "Song progress");
      const time = element("p", "presence-time");
      text.append(bar, time);
      progress = { bar, time };
    }
    spotify.replaceChildren(
      picture("presence-picture", track.album_art_url),
      text,
    );
    advance();
  }

  async function refresh() {
    request?.abort();
    request = new AbortController();
    const { signal } = request;
    try {
      const response = await fetch(
        `https://api.lanyard.rest/v1/users/${discordId}`,
        { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) },
      );
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(`Lanyard answered ${response.status}`);
      if (signal.aborted) return;
      showDiscord(result.data);
      showSpotify(result.data);
      loaded = true;
    } catch (error) {
      if (signal.aborted) return;
      console.warn(error);
      track = null;
      loaded = false;
      message(discord, "Discord status didn't load. Trying again shortly.");
      message(spotify, "Spotify status didn't load. Trying again shortly.");
    }
  }

  return {
    windows: [discordWindow.node, spotifyWindow.node],
    start() {
      if (!loaded) {
        message(discord, "Checking Discord");
        message(spotify, "Checking Spotify");
      }
      refresh();
      poll = setInterval(refresh, REFRESH_MS);
      tick = setInterval(advance, 1000);
    },
    stop() {
      clearInterval(poll);
      clearInterval(tick);
      request?.abort();
    },
  };
}
