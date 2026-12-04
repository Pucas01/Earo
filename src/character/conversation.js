import * as THREE from "three";
import { loadVocaloid } from "./vocaloid.js";
import { wander } from "./motion.js";

const TURNS = [
  { speaker: 0, talk: "talk_neutral_02", listen: "listen_neutral_01" },
  { speaker: 1, talk: "talk_excited_01", listen: "listen_accept_03" },
  { speaker: 0, talk: "talk_relaxed_02", listen: "listen_neutral_01" },
  { speaker: 1, talk: "talk_relaxed_01", listen: "listen_accept_03" },
];
const FACING = [55, -76];
const HEAD_TURN = 14;
const EASE = 0.7;
const REPLY_AFTER = 2.5;

const { clamp, degToRad, smoothstep } = THREE.MathUtils;
const length = (clip) => (clip.frames.length - 1) * clip.seconds;
const envelope = (at, total) =>
  smoothstep(at, 0, EASE) * smoothstep(total - at, 0, EASE);

function voice(at, total, seed) {
  const phrase =
    envelope(clamp(at - 0.8, 0, total), total - 2) *
    smoothstep(wander(at * 0.6, seed), -0.5, -0.2);
  const syllable =
    Math.abs(Math.sin(at * 12.6 + 1.9 * Math.sin(at * 2.3 + seed))) ** 1.3;
  const loudness = clamp(0.7 + 0.6 * wander(at * 1.9, seed + 1), 0.25, 1);
  return {
    open: phrase * syllable * loudness * 0.55,
    round: phrase * clamp(wander(at * 2.7, seed + 2), 0, 1) * 0.5,
  };
}

async function loadClips(address) {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`Talking animations: ${response.status}`);
  return response.json();
}

export async function loadConversation(base) {
  const [miku, teto, clips] = await Promise.all([
    loadVocaloid(`${base}models/`, "miku", 3),
    loadVocaloid(`${base}models/`, "teto", 11),
    loadClips(`${base}data/talk.json`),
  ]);
  const friends = [miku, teto];
  const total = TURNS.reduce((sum, turn) => sum + length(clips[turn.talk]), 0);
  const group = new THREE.Group();
  group.add(miku.root, teto.root);

  function place(gap) {
    friends.forEach((friend, i) => {
      const side = i ? 1 : -1;
      friend.root.position.set((side * gap) / 2, 0, 0);
      friend.root.rotation.y = degToRad(FACING[i]);
    });
    group.updateWorldMatrix(true, true);
    for (const friend of friends) friend.settle();
  }

  function update(t) {
    let at = t % total;
    const turn =
      TURNS.find((one) => {
        if (at < length(clips[one.talk])) return true;
        at -= length(clips[one.talk]);
        return false;
      }) ?? TURNS[0];
    const whole = length(clips[turn.talk]);
    friends.forEach((friend, i) => {
      const speaking = i === turn.speaker;
      const clip = clips[speaking ? turn.talk : turn.listen];
      const seconds = speaking ? at : at - REPLY_AFTER;
      const span = Math.min(
        length(clip),
        speaking ? whole : whole - REPLY_AFTER,
      );
      friend.update(t, {
        clip,
        seconds,
        amount: envelope(clamp(seconds, 0, span), span),
        ...(speaking ? voice(at, whole, 20 + i * 7) : { open: 0, round: 0 }),
        smile: speaking ? 0.12 : 0.3 * envelope(at, whole),
        turn: (i ? -1 : 1) * HEAD_TURN,
      });
    });
  }

  return {
    group,
    place,
    update,
    show: (amount) => friends.forEach((friend) => friend.show(amount)),
  };
}
