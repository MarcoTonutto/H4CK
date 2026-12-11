import { createRoot } from "react-dom/client";
import { AmarketCard3D } from "./apps/AmarketCard3D";

const params = new URLSearchParams(window.location.search);
const initialFace = params.get("face") === "back" ? "back" : "front";

createRoot(document.getElementById("root")!).render(
  <AmarketCard3D
    name="Grease Gus"
    imagePath="/amarket/cards/serie-1/01-grease-gus.webp"
    rarity="common"
    initialFace={initialFace}
    onClose={() => {
      document.body.dataset.closed = "1";
    }}
  />,
);
