import { createRoot } from "react-dom/client";
import { AmarketPackOpening } from "./apps/AmarketPackOpening";

const cards = [
  {
    cardId: "messy-kitchen-kids-01",
    name: "Grease Gus",
    imagePath: "/amarket/cards/serie-1/01-grease-gus.webp",
    seriesId: "messy-kitchen-kids",
    rarity: "common" as const,
    isNew: true,
  },
  {
    cardId: "laundry-lemons-02",
    name: "Lint Larry",
    imagePath: "/amarket/cards/serie-2/02-lint-larry.webp",
    seriesId: "laundry-lemons",
    rarity: "common" as const,
    isNew: false,
  },
  {
    cardId: "royal-gravy-court-01",
    name: "Duke Drool",
    imagePath: "/amarket/cards/serie-5/01-duke-drool.webp",
    seriesId: "royal-gravy-court",
    rarity: "rare" as const,
    isNew: true,
  },
];

const kind =
  new URLSearchParams(window.location.search).get("kind") === "premium"
    ? ("premium" as const)
    : ("standard" as const);

createRoot(document.getElementById("root")!).render(
  <AmarketPackOpening
    kind={kind}
    cards={cards}
    onClose={() => {
      document.body.dataset.closed = "1";
    }}
    onOpenAnother={() => {
      document.body.dataset.openAnother = "1";
    }}
  />,
);
