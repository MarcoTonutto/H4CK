import type { Plugin } from "vite";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

/** Long-cache /icons in dev — Vite's default no-cache revalidated every Home remount. */
function cacheAppIcons(): Plugin {
  return {
    name: "h4ck-cache-app-icons",
    configureServer(server) {
      // Pre-middleware: patch setHeader before Vite/sirv writes no-cache.
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith("/icons/")) {
          const setHeader = res.setHeader.bind(res);
          res.setHeader = ((
            name: string,
            value: string | number | readonly string[],
          ) => {
            if (String(name).toLowerCase() === "cache-control") {
              return setHeader(
                "Cache-Control",
                "public, max-age=31536000, immutable",
              );
            }
            return setHeader(name, value);
          }) as typeof res.setHeader;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    cacheAppIcons(),
    VitePWA({
      // Reloads the page when a new service worker claims the client so
      // players do not keep a stale shell after deploy (first-access gates).
      registerType: "autoUpdate",
      // Registration lives in main.tsx (virtual:pwa-register) so updates reload.
      injectRegister: false,
      includeAssets: ["favicon.svg"],
      manifest: {
        name: "Future Hackers",
        short_name: "H4CK",
        description: "Future Hackers - shared MMO OS",
        theme_color: "#0b1220",
        background_color: "#0b1220",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        icons: [
          {
            src: "/pwa-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/pwa-512.png",
            sizes: "512x512",
            type: "image/png",
          },
        ],
      },
      workbox: {
        // Shell/assets only — game state always from network/server
        navigateFallback: "/index.html",
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2}"],
      },
    }),
  ],
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
      "/health": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
      "/ws": {
        target: "ws://localhost:3001",
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
