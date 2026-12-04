const BIRTHDAY = new Date(2006, 9, 11);

function age(today = new Date()) {
  const hadBirthday =
    today >=
    new Date(today.getFullYear(), BIRTHDAY.getMonth(), BIRTHDAY.getDate());
  return today.getFullYear() - BIRTHDAY.getFullYear() - (hadBirthday ? 0 : 1);
}

export const about = {
  title: "About me",
  discordId: "333274561430683649",
  name: "Pucas01",
  tagline: age() + " years old, from the Netherlands",
  paragraphs: [
    "I spend most of my time developing software these days, im part of Linifadomra and work on projects like Courage Reborn (TP PC Port).",
  ],
  facts: [
    { label: "Languages", tags: ["Dutch", "English"] },
    { label: "Experience", tags: ["SysAdmin", "Linux", "Networking"] },
    {
      label: "Likes",
      tags: ["Linux", "Music", "Anime / Manga", "Games", "Retro Consoles"],
    },
  ],
  favourites: {
    heading: "Fav things",
    tiles: [
      {
        image: "ado",
        title: "Ado",
        text: "she's my queen",
        alt: "Ado under the caption: i hope you explode",
      },
      {
        image: "chainsawman",
        title: "Chainsaw Man",
        alt: "Chainsaw Man manga drawing of a girl in a blue cap",
      },
      {
        image: "miku",
        title: "Vocaloid",
        text: "Miku / Teto / Rin / Len / Gumi",
        alt: "Hatsune Miku smiling with her eyes closed",
        wide: true,
      },
      {
        image: "wolf",
        title: "Twilight Princess",
        text: "I own 5 different copies, and work on a PC port",
        alt: "Twilight Princess art of Wolf Link and Link",
        wide: true,
      },
    ],
    footnote: "And much much more",
  },
  skills: {
    heading: "Skills",
    items: [
      "uhhhh coding, Gulp..",
      "Proxmox / Docker",
      "Arch Linux (Hyprland BTW)",
      "Networking stuff (Cisco CLI needs google sometimes)",
      "Video editing (I make tiktoks)",
      "Shitposting on twitter dot com",
    ],
    image: "arch",
    alt: "Manga panel asking: shall I install Arch Linux",
  },
  links: [
    { label: "GitHub", href: "https://github.com/pucas01" },
    { label: "Twitter", href: "https://x.com/Pucas02" },
    { label: "TikTok", href: "https://www.tiktok.com/@pucas02" },
    { label: "Spotify", href: "https://open.spotify.com/user/lucas_v2006" },
    { label: "stats.fm", href: "https://stats.fm/pucas01" },
    { label: "AniList", href: "https://anilist.co/user/pucas01/" },
  ],
};
