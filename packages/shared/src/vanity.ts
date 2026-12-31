/**
 * Vanity update decided by Marco on 31 December 2026:
 * UserFaces showcase, 50 special Amarket objects, 5 ultra rare cards.
 */

export const VANITY_SPECIAL_DAILY_ONE_IN = 10_000;
export const VANITY_SPECIAL_STOCK = 1;
export const VANITY_SPECIAL_PRICE = 100;

export const VANITY_ULTRA_CARD_CHANCE = 0.0001;
export const VANITY_ULTRA_CARD_STOCK = 1;
export const VANITY_ULTRA_CARD_PRICE = 1_000_000;

export type VanitySpecialMedia = "3d" | "2d";

export interface VanitySpecialDef {
  id: string;
  name: string;
  media: VanitySpecialMedia;
  /** Public path: .glb for 3d, .webp for 2d */
  assetPath: string;
  previewPath: string;
}

export interface VanityUltraCardDef {
  id: string;
  name: string;
  imagePath: string;
  rarity: "ultra";
  seriesId: "ultra-rare";
  seriesName: "Ultra Rare";
}

function special(
  id: string,
  name: string,
  media: VanitySpecialMedia,
): VanitySpecialDef {
  const folder = media === "3d" ? "models" : "images";
  const ext = media === "3d" ? "glb" : "webp";
  return {
    id,
    name,
    media,
    assetPath: `/vanity/specials/${folder}/${id}.${ext}`,
    previewPath: `/vanity/specials/images/${id}.webp`,
  };
}

/** 50 super rare vanity objects. Some 3D, some 2D. */
export const VANITY_SPECIALS: readonly VanitySpecialDef[] = [
  special("midnight-coupe", "Midnight Coupe", "3d"),
  special("chrome-taxi", "Chrome Taxi", "3d"),
  special("rust-van", "Rust Van", "3d"),
  special("gold-limo", "Gold Limo", "3d"),
  special("mini-kart", "Mini Kart", "3d"),
  special("night-scooter", "Night Scooter", "3d"),
  special("pickup-truck", "Pickup Truck", "3d"),
  special("sports-bike", "Sports Bike", "3d"),
  special("hover-sedan", "Hover Sedan", "3d"),
  special("armored-suv", "Armored SUV", "3d"),
  special("gold-rolex", "Gold Rolex", "3d"),
  special("crystal-skull", "Crystal Skull", "3d"),
  special("cursed-amulet", "Cursed Amulet", "3d"),
  special("floating-orb", "Floating Orb", "3d"),
  special("dragon-egg", "Dragon Egg", "3d"),
  special("rubber-chicken", "Rubber Chicken", "3d"),
  special("whoopee-cushion", "Whoopee Cushion", "3d"),
  special("party-dildo", "Party Dildo", "3d"),
  special("pixel-dust-jar", "Pixel Dust Jar", "3d"),
  special("neon-capsule", "Neon Capsule", "3d"),
  special("glow-mushroom-vial", "Glow Mushroom Vial", "3d"),
  special("disco-ball", "Disco Ball", "3d"),
  special("toy-rocket", "Toy Rocket", "3d"),
  special("gold-bar", "Gold Bar", "3d"),
  special("lava-lamp", "Lava Lamp", "3d"),
  special("moon-potion", "Moon Potion", "2d"),
  special("haunted-mirror", "Haunted Mirror", "2d"),
  special("lucky-horseshoe", "Lucky Horseshoe", "2d"),
  special("banana-phone", "Banana Phone", "2d"),
  special("inflatable-flamingo", "Inflatable Flamingo", "2d"),
  special("cursed-floppy", "Cursed Floppy", "2d"),
  special("diamond-grill", "Diamond Grill", "2d"),
  special("wizard-hat", "Wizard Hat", "2d"),
  special("alien-pod", "Alien Pod", "2d"),
  special("gold-rubber-duck", "Gold Rubber Duck", "2d"),
  special("glitter-bomb", "Glitter Bomb", "2d"),
  special("tiny-castle", "Tiny Castle", "2d"),
  special("glow-stick-pack", "Glow Stick Pack", "2d"),
  special("mystery-briefcase", "Mystery Briefcase", "2d"),
  special("cassette-mixtape", "Cassette Mixtape", "2d"),
  special("hollow-mask", "Hollow Mask", "2d"),
  special("lightning-bottle", "Lightning Bottle", "2d"),
  special("unicorn-horn", "Unicorn Horn", "2d"),
  special("pirate-coin", "Pirate Coin", "2d"),
  special("jetpack", "Jetpack", "2d"),
  special("magic-eight-ball", "Magic Eight Ball", "2d"),
  special("neon-sneakers", "Neon Sneakers", "2d"),
  special("trophy-toilet", "Trophy Toilet", "2d"),
  special("cosmic-donut", "Cosmic Donut", "2d"),
  special("diamond-pizza", "Diamond Pizza", "2d"),
];

export const VANITY_SPECIALS_BY_ID: ReadonlyMap<string, VanitySpecialDef> =
  new Map(VANITY_SPECIALS.map((item) => [item.id, item]));

export const VANITY_ULTRA_CARDS: readonly VanityUltraCardDef[] = [
  {
    id: "ultra-midnight-vault",
    name: "Midnight Vault",
    imagePath: "/vanity/cards/ultra-midnight-vault.webp",
    rarity: "ultra",
    seriesId: "ultra-rare",
    seriesName: "Ultra Rare",
  },
  {
    id: "ultra-ghost-ledger",
    name: "Ghost Ledger",
    imagePath: "/vanity/cards/ultra-ghost-ledger.webp",
    rarity: "ultra",
    seriesId: "ultra-rare",
    seriesName: "Ultra Rare",
  },
  {
    id: "ultra-crown-of-static",
    name: "Crown of Static",
    imagePath: "/vanity/cards/ultra-crown-of-static.webp",
    rarity: "ultra",
    seriesId: "ultra-rare",
    seriesName: "Ultra Rare",
  },
  {
    id: "ultra-last-backup",
    name: "Last Backup",
    imagePath: "/vanity/cards/ultra-last-backup.webp",
    rarity: "ultra",
    seriesId: "ultra-rare",
    seriesName: "Ultra Rare",
  },
  {
    id: "ultra-null-saint",
    name: "Null Saint",
    imagePath: "/vanity/cards/ultra-null-saint.webp",
    rarity: "ultra",
    seriesId: "ultra-rare",
    seriesName: "Ultra Rare",
  },
];

export const VANITY_ULTRA_CARDS_BY_ID: ReadonlyMap<string, VanityUltraCardDef> =
  new Map(VANITY_ULTRA_CARDS.map((card) => [card.id, card]));

export function vanitySpecialSku(id: string): string {
  return `special:${id}`;
}

export function vanityUltraCardSku(id: string): string {
  return `card:${id}`;
}

export function isVanityUltraCardId(cardId: string): boolean {
  return VANITY_ULTRA_CARDS_BY_ID.has(cardId);
}

export function vanityDailySpecialRoll(rng: () => number): boolean {
  return rng() < 1 / VANITY_SPECIAL_DAILY_ONE_IN;
}

export function vanityUltraCardRoll(rng: () => number): boolean {
  return rng() < VANITY_ULTRA_CARD_CHANCE;
}

export type ShowcaseItemKind =
  | "data"
  | "card"
  | "virus"
  | "pack"
  | "component"
  | "special";

export interface ShowcaseItemView {
  id: string;
  kind: ShowcaseItemKind;
  name: string;
  imagePath?: string;
  media?: VanitySpecialMedia;
  assetPath?: string;
  rarity?: string;
  locked: true;
}

export interface ShowcaseFeedPostView {
  id: string;
  accountId: string;
  nick: string;
  avatarUrl: string;
  item: ShowcaseItemView;
  heartCount: number;
  heartedByViewer: boolean;
  createdAt: string;
}

export interface ShowcaseInventoryChoice {
  kind: ShowcaseItemKind;
  key: string;
  name: string;
  imagePath?: string;
  /** Data: how much goes to the showcase. Cards: free clean copies, one goes. */
  quantity?: number;
  /** Only the owner receives this. */
  infected?: boolean;
}

/** Same artwork as the data files in BigBlackMarket. */
export function showcaseDataImagePath(subjectKind: string): string {
  const family =
    subjectKind === "company"
      ? "company"
      : subjectKind === "state"
        ? "nation"
        : "person";
  return `/bbm/data-dossier-${family}.jpg`;
}
