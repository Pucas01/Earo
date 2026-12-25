import { about } from "./about.js";

const art = (path) => `${import.meta.env.BASE_URL}tairu/${path}`;

export const tiles = [
  { label: "Projects", opens: "projects", color: "grey" },
  { label: "Webrings", opens: "webrings", color: "blue" },
  {
    label: "Project DIVA f 2nd",
    image: art("games/pdf2nd-icon.webp"),
    launch: art("games/pdf2nd-launch.webp"),
    pv: { song: art("games/packaged.mp3") },
  },
];

export const dock = ["mii", "miiverse", "eshop", "browser", "chat", "download"];

export const webrings = [
  { id: "persona", name: "Persona Ring" },
  { id: "sekai", name: "Project Sekai Ring" },
  { id: "vocaring", name: "Vocaring" },
  { id: "gamer", name: "Gamer Ring" },
  { id: "rhythm", name: "Rhythm Game Webring" },
];

export const projects = [
  {
    label: "Stratus",
    description: "My own C++ graphics library. It runs this website.",
    details: ["Vulkan, D3D12, Metal, OpenGL, OpenGL ES and WebGPU"],
    image: art("projects/stratus.svg"),
  },
  {
    label: "Courage Reborn",
    description: "A PC port of The Legend of Zelda: Twilight Princess.",
    image: art("projects/WolfSymbol-512.png"),
    href: "https://github.com/Linifadomra/Courage-Rebirthed/",
    linkLabel: "Open on GitHub",
  },
  {
    label: "ZZAR",
    description: "ZZAR is a ZZZ audio mod manager / creator.",
    details: ["Evolved into XXAR"],
    image: art("projects/ZZAR-Logo2.svg"),
    href: "https://github.com/Pucas01/ZZAR",
    linkLabel: "Open on GitHub",
  },
  {
    label: "Mejedo",
    description:
      "My other website, built with Next.js. The theme is inspired by Futaba from Persona 5.",
    image: art("projects/medjed.png"),
    href: "https://github.com/Pucas01/Mejedo",
    linkLabel: "Open on GitHub",
  },
];

const BORN = new Date(2006, 9, 11);

function uptime(now = new Date()) {
  const months =
    (now.getFullYear() - BORN.getFullYear()) * 12 +
    now.getMonth() -
    BORN.getMonth() -
    (now.getDate() < BORN.getDate() ? 1 : 0);
  const since = new Date(
    BORN.getFullYear(),
    BORN.getMonth() + months,
    BORN.getDate(),
  );
  const days = Math.round(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()) - since) /
      86400000,
  );
  return `${Math.floor(months / 12)}y ${months % 12}m ${days}d`;
}

export const profile = {
  discordId: about.discordId,
  cards: [
    {
      title: "pucas01@PucasArch",
      rows: [
        ["Host", "Pucas01"],
        ["Uptime", uptime()],
        ["Locale", "Netherlands"],
        ["Languages", "Dutch, English"],
        ["Experience", "SysAdmin, Linux, Networking"],
        ["Likes", "Linux, Music, Anime / Manga, Games, Retro Consoles"],
      ],
    },
    {
      title: "System",
      rows: [
        ["OS", "Arch Linux x86_64"],
        ["Terminal", "kitty 0.51.1"],
        ["Shell", "fish 4.9.3"],
        ["WM", "Hyprland 0.57.2 (Wayland)"],
        ["Dots", "Mirai (Quickshell)"],
      ],
    },
  ],
};
