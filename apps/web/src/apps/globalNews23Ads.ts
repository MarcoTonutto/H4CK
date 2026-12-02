/** Cosmetic fake ads for GlobalNews23 — no tracking, no network calls. */

export type FakeAdKind = "banner" | "popup";

export interface FakeAd {
  id: string;
  brand: string;
  tagline: string;
  cta: string;
  kind: FakeAdKind;
  /** Path under apps/web/public */
  src: string;
}

export const GLOBALNEWS23_ADS: FakeAd[] = [
  {
    id: "netdial-pro",
    brand: "NetDial Pro",
    tagline: "FASTER DIAL-UP!! 56K NOW!!",
    cta: "CLICK HERE",
    kind: "banner",
    src: "/ads/globalnews23/netdial-pro-banner.jpg",
  },
  {
    id: "luckyloot",
    brand: "LuckyLoot Casino",
    tagline: "WIN $$$ TODAY - NO DEPOSIT!!!",
    cta: "PLAY FREE",
    kind: "banner",
    src: "/ads/globalnews23/luckyloot-casino-banner.jpg",
  },
  {
    id: "megapill",
    brand: "MegaPill Vitaminz",
    tagline: "GROW YOUR BRAIN 200% - DOCTORS HATE THIS",
    cta: "ORDER NOW",
    kind: "banner",
    src: "/ads/globalnews23/megapill-banner.jpg",
  },
  {
    id: "mega-sale",
    brand: "MEGA SALE",
    tagline: "EVERYTHING MUST GO!!! 99% OFF TODAY ONLY",
    cta: "SHOP NOW",
    kind: "popup",
    src: "/ads/globalnews23/mega-sale-banner.png",
  },
  {
    id: "adults-only",
    brand: "Adults Only",
    tagline: "18+ CONTENT - ENTER IF YOU DARE!!!",
    cta: "ENTER",
    kind: "popup",
    src: "/ads/globalnews23/adults-only-banner.png",
  },
  {
    id: "pillow-wars",
    brand: "Pillow Wars",
    tagline: "PILLOW FIGHT CHAMPIONSHIP - FREE DOWNLOAD",
    cta: "PLAY FREE",
    kind: "popup",
    src: "/ads/globalnews23/pillow-wars-banner.png",
  },
];

export const BANNER_ADS = GLOBALNEWS23_ADS.filter((a) => a.kind === "banner");

/** Sequential modal chain — closing one immediately opens the next. */
export const POPUP_ADS = GLOBALNEWS23_ADS.filter((a) => a.kind === "popup");

/** Insert a banner after every N headlines (cosmetic interleave). */
export const BANNER_EVERY_N = 3;
