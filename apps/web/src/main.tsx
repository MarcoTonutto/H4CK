import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { preloadAppIcons } from "./lib/appIcons";
import "./styles/os.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Root element #root not found");
}

// Home/store glyphs are core chrome — fetch + decode once at boot and retain.
void preloadAppIcons();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
