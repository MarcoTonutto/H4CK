import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { preloadAppIcons } from "./lib/appIcons";
import "./styles/os.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Root element #root not found");
}

// Home/store glyphs are core chrome — fetch + decode once at boot and retain.
void preloadAppIcons();

async function boot() {
  const smokeHackViz =
    import.meta.env.DEV &&
    new URLSearchParams(window.location.search).get("smoke") === "hack-viz";

  if (smokeHackViz) {
    const { HackJobVizSmoke } = await import("./apps/HackJobVizSmoke");
    createRoot(root!).render(
      <StrictMode>
        <HackJobVizSmoke />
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
