import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { preloadAppIcons } from "./lib/appIcons";
import { startClientUpdateWatcher } from "./lib/clientUpdate";
import "./styles/os.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Root element #root not found");
}

// autoUpdate → skipWaiting + clients.claim + reload on activated.
// Watcher polls /version.json + registration.update() every minute and on
// foreground so a deploy is picked up without a manual cache clear.
if (!("serviceWorker" in navigator)) {
  startClientUpdateWatcher(undefined);
} else {
  registerSW({
    immediate: true,
    onRegisteredSW(_url, registration) {
      startClientUpdateWatcher(registration);
    },
    onRegisterError() {
      startClientUpdateWatcher(undefined);
    },
  });
}

// Home/store glyphs are core chrome — fetch + decode once at boot and retain.
void preloadAppIcons();

async function boot() {
  const smoke =
    import.meta.env.DEV
      ? new URLSearchParams(window.location.search).get("smoke")
      : null;

  if (smoke === "hack-viz") {
    const { HackJobVizSmoke } = await import("./apps/HackJobVizSmoke");
    createRoot(root!).render(
      <StrictMode>
        <HackJobVizSmoke />
      </StrictMode>,
    );
    return;
  }

  if (smoke === "serverhub-viz") {
    const { ServerAxisVizSmoke } = await import("./apps/ServerAxisVizSmoke");
    createRoot(root!).render(
      <StrictMode>
        <ServerAxisVizSmoke />
      </StrictMode>,
    );
    return;
  }

  if (smoke === "ai-agents-viz") {
    const { AiAgentsVizSmoke } = await import("./apps/AiAgentsVizSmoke");
    createRoot(root!).render(
      <StrictMode>
        <AiAgentsVizSmoke />
      </StrictMode>,
    );
    return;
  }

  if (smoke === "mobile-shell") {
    const { MobileShellSmoke } = await import("./apps/MobileShellSmoke");
    createRoot(root!).render(
      <StrictMode>
        <MobileShellSmoke />
      </StrictMode>,
    );
    return;
  }

  if (smoke === "player-name") {
    const { PlayerNameSmoke } = await import("./apps/PlayerNameSmoke");
    createRoot(root!).render(
      <StrictMode>
        <PlayerNameSmoke />
      </StrictMode>,
    );
    return;
  }

  if (smoke === "chat-layout") {
    const { ChatLayoutSmoke } = await import("./apps/ChatLayoutSmoke");
    createRoot(root!).render(
      <StrictMode>
        <ChatLayoutSmoke />
      </StrictMode>,
    );
    return;
  }

  if (smoke === "bitch-crawler") {
    const { BitchCrawlerVizSmoke } = await import("./apps/BitchCrawlerVizSmoke");
    createRoot(root!).render(
      <StrictMode>
        <BitchCrawlerVizSmoke />
      </StrictMode>,
    );
    return;
  }

  if (smoke === "globalnews23-atlas") {
    const { GlobalNews23AtlasSmoke } = await import(
      "./apps/GlobalNews23AtlasSmoke"
    );
    createRoot(root!).render(
      <StrictMode>
        <GlobalNews23AtlasSmoke />
      </StrictMode>,
    );
    return;
  }

  const { App } = await import("./App");
  createRoot(root!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void boot();
