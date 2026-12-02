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
    tagline: "WIN $$$ TODAY — NO DEPOSIT!!!",
    cta: "PLAY FREE",
    kind: "banner",
    src: "/ads/globalnews23/luckyloot-casino-banner.jpg",
  },
  {
    id: "megapill",
    brand: "MegaPill Vitaminz",
    tagline: "GROW YOUR BRAIN 200% — DOCTORS HATE THIS",
    cta: "ORDER NOW",
    kind: "banner",
    src: "/ads/globalnews23/megapill-banner.jpg",
  },
  {
    id: "dr-disk",
    brand: "Dr. Disk Cleaner 3000",
    tagline: "YOUR PC IS SLOW!! FREE SCAN",
    cta: "START NOW",
    kind: "popup",
    src: "/ads/globalnews23/dr-disk-cleaner-popup.jpg",
  },
  {
    id: "hotsingles",
    brand: "HotSinglesInYourArea",
    tagline: "HOT SINGLES NEAR YOU!!!",
    cta: "ENTER",
    kind: "popup",
    src: "/ads/globalnews23/hotsingles-popup.jpg",
  },
  {
    id: "freetoolbar",
    brand: "FreeToolbar Download",
    tagline: "INSTALL FREE TOOLBAR!! ONLY 47 TOOLBARS",
    cta: "YES DOWNLOAD",
    kind: "popup",
    src: "/ads/globalnews23/freetoolbar-popup.jpg",
  },
];

export const BANNER_ADS = GLOBALNEWS23_ADS.filter((a) => a.kind === "banner");
export const POPUP_ADS = GLOBALNEWS23_ADS.filter((a) => a.kind === "popup");

/** Insert a banner after every N headlines (cosmetic interleave). */
export const BANNER_EVERY_N = 3;
