import { defineConfig } from "vite";
import { createGuestbook } from "./server/guestbook.js";

function guestbook() {
  const handle = createGuestbook();
  const attach = (server) => void server.middlewares.use(handle);
  return {
    name: "guestbook",
    configureServer: attach,
    configurePreviewServer: attach,
  };
}

export default defineConfig({
  plugins: [guestbook()],
  server: {
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/guestbook-data/**",
      ],
    },
    watch: { ignored: ["**/guestbook-data/**"] },
  },
});
