/**
 * UserFaces public profiles (players + person NPCs).
 * Hidden intel (money / server upgrades / agents / data) is server-gated by spy unlock.
 */

import { GAMBERO_NICK, GAMBERO_NPC_PERSONA_ID } from "./gambero.js";
import {
  DUNA_THE_DOG_NPC_ID,
  DUNA_THE_DOG_NPC_LABEL,
  HARDENED_RACK_NPC_ID,
  HARDENED_RACK_NPC_LABEL,
} from "./security-bands.js";
import {
  SERVER_AXIS_LABELS,
  type ServerAxesLevels,
  type ServerAxisId,
} from "./serverhub.js";

/** Editable player description max length (same wire as bio). */
export const PROFILE_BIO_MAX = 160;

/** Legacy deterministic pool (nick hash). Kept as fallback when no gallery pick. */
export const PLAYER_AVATAR_COUNT = 12;

/** Free UserFaces gallery series ids. */
export const PLAYER_AVATAR_GALLERY_SERIES = [
  "collectible",
  "classic",
  "hacker",
  "office",
  "mixed",
] as const;

export type PlayerAvatarGallerySeries =
  (typeof PLAYER_AVATAR_GALLERY_SERIES)[number];

export const PLAYER_AVATAR_GALLERY_SERIES_LABELS: Record<
  PlayerAvatarGallerySeries,
  string
> = {
  collectible: "Collectible",
  classic: "Classic",
  hacker: "Hacker",
  office: "Office",
  mixed: "Mixed",
};

/** Default count for fixed-size series (Collectible / Classic / Hacker / Office). */
export const PLAYER_AVATAR_GALLERY_PER_SERIES = 10;

export const PLAYER_AVATAR_GALLERY_COUNTS: Record<
  PlayerAvatarGallerySeries,
  number
> = {
  collectible: 10,
  classic: 10,
  hacker: 10,
  office: 10,
  mixed: 11,
};

export interface PlayerAvatarGalleryEntry {
  id: string;
  series: PlayerAvatarGallerySeries;
  seriesLabel: string;
  index: number;
  url: string;
}

const GALLERY_AVATAR_BASE = "/avatars/gallery";

function galleryAvatarUrl(
  series: PlayerAvatarGallerySeries,
  index: number,
): string {
  const nn = String(index).padStart(2, "0");
  return `${GALLERY_AVATAR_BASE}/${series}/${nn}.webp`;
}

/** Full free gallery catalog (stable order: series then index). */
export const PLAYER_AVATAR_GALLERY: readonly PlayerAvatarGalleryEntry[] =
  PLAYER_AVATAR_GALLERY_SERIES.flatMap((series) =>
    Array.from({ length: PLAYER_AVATAR_GALLERY_COUNTS[series] }, (_, i) => {
      const index = i + 1;
      const id = `${series}-${String(index).padStart(2, "0")}`;
      return {
        id,
        series,
        seriesLabel: PLAYER_AVATAR_GALLERY_SERIES_LABELS[series],
        index,
        url: galleryAvatarUrl(series, index),
      };
    }),
  );

const GALLERY_BY_ID = new Map(
  PLAYER_AVATAR_GALLERY.map((entry) => [entry.id, entry]),
);

export function isPlayerAvatarGalleryId(value: string): boolean {
  return GALLERY_BY_ID.has(value);
}

export function playerAvatarGalleryEntry(
  id: string,
): PlayerAvatarGalleryEntry | null {
  return GALLERY_BY_ID.get(id) ?? null;
}

/**
 * Resolve display URL: gallery pick if set, else deterministic nick pool.
 */
export function resolvePlayerAvatarUrl(
  nick: string,
  avatarId?: string | null,
): string {
  if (avatarId) {
    const entry = GALLERY_BY_ID.get(avatarId);
    if (entry) return entry.url;
  }
  return playerAvatarUrl(nick);
}

export type ProfileSubjectKind = "player" | "npc";

/** ServerHub upgrade row for UserFaces hidden intel (name + current level). */
export interface ProfileServerUpgradeLevel {
  /** ServerHub axis id (memory / power / speed / security). */
  id: ServerAxisId;
  /** EN UI label (Disk / CPU / Bandwidth / Firewall). */
  name: string;
  level: number;
}

/** Display order for profile server upgrades (matches ServerHub tracks). */
export const PROFILE_SERVER_UPGRADE_IDS = [
  "memory",
  "power",
  "speed",
  "security",
  "loot",
] as const satisfies readonly ServerAxisId[];

/** Build the profile server-upgrade list from ServerHub axis levels. */
export function profileServerUpgradeLevels(
  levels: ServerAxesLevels,
): ProfileServerUpgradeLevel[] {
  return PROFILE_SERVER_UPGRADE_IDS.map((id) => {
    const level =
      id === "memory"
        ? levels.memoryLevel
        : id === "power"
          ? levels.powerLevel
          : id === "speed"
            ? levels.speedLevel
            : id === "loot"
              ? levels.lootLevel
              : levels.securityLevel;
    return {
      id,
      name: SERVER_AXIS_LABELS[id],
      level: Math.max(0, Math.floor(Number(level) || 0)),
    };
  });
}

/** Hidden stats: never sent unless viewer is self or has spy unlock. */
export interface ProfileHiddenIntel {
  /**
   * Wallet / available money as a decimal string (Postgres BIGINT safe).
   * Never coerce through Number() on the Spy snapshot path.
   */
  money: string;
  /**
   * Player server presence (ServerHub first Disk bought).
   * null for NPCs without a player rack. UI shows {@link serverUpgrades} instead.
   */
  hasServer: boolean | null;
  /**
   * ServerHub upgrade levels (Disk, CPU, Bandwidth, Firewall).
   * null for NPCs without a player rack.
   */
  serverUpgrades: ProfileServerUpgradeLevel[] | null;
  /** Owned AI Agents count; null when not applicable (NPC). */
  agentCount: number | null;
  /** Data units in memory (players) or seed data stock (NPCs). */
  dataQty: number;
}

export interface ProfileIntelPayload {
  unlocked: boolean;
  /** Present only when unlocked is true (or self-view). */
  values?: ProfileHiddenIntel;
  /**
   * Snapshot time for spy unlocks (ISO). Null/omitted for live self-view.
   * Refresh by running Spy again.
   */
  snappedAt?: string | null;
}

export interface ProfileSpyOffer {
  /** True when the viewer can start Spy on this profile right now. */
  available: boolean;
  /** Human-readable block reason when available is false. */
  reason?: string | null;
  successChance?: number | null;
  durationMs?: number | null;
  /** Running spy job id for this observer→target, if any. */
  activeJobId?: string | null;
}

export interface PublicProfileView {
  kind: ProfileSubjectKind;
  /** Player account id or world_targets / system id. */
  id: string;
  nick: string;
  bio: string;
  /** Public asset path under the web app (e.g. /avatars/npc/…). */
  avatarUrl: string;
  fame: number | null;
  isSelf: boolean;
  canMessage: boolean;
  intel: ProfileIntelPayload;
  /** Spy start affordance (players + person NPCs). */
  spy: ProfileSpyOffer;
  /** Viewer-only: on the viewer's one-way friends list. */
  isFriend: boolean;
  /** Viewer-only: on the viewer's private attack-target list. */
  isAttackTarget: boolean;
  /** Public showcase photos. Always visible, even without Spy. */
  showcase?: import("./vanity.js").ShowcaseItemView[];
}

export interface ProfileSearchHit {
  kind: ProfileSubjectKind;
  id: string;
  nick: string;
  bio: string;
  avatarUrl: string;
  fame: number | null;
}

/** Seeded person NPCs shown in UserFaces (companies excluded: no company profiles yet). */
export interface NpcPersonaProfile {
  id: string;
  nick: string;
  bio: string;
  avatarFile: string;
}

const NPC_AVATAR_BASE = "/avatars/npc";
const PLAYER_AVATAR_BASE = "/avatars/player";

export const NPC_PERSONA_PROFILES: readonly NpcPersonaProfile[] = [
  {
    id: DUNA_THE_DOG_NPC_ID,
    nick: DUNA_THE_DOG_NPC_LABEL,
    bio: "Vizsla on the wire. Barks first, encrypts later. Softest firewall this side of a dog park.",
    avatarFile: "duna-the-dog.webp",
  },
  {
    id: HARDENED_RACK_NPC_ID,
    nick: HARDENED_RACK_NPC_LABEL,
    bio: "Provisional apex rack. Collects dust and enemies in equal measure. Smile optional.",
    avatarFile: "hardened-rack.webp",
  },
  {
    id: "npc-cafe-wifi",
    nick: "CafeWiFi_NPC",
    bio: "Free wifi, paid karma. Knows every latte order and zero passwords… allegedly.",
    avatarFile: "cafe-wifi.webp",
  },
  {
    id: "npc-parking-meter",
    nick: "ParkingMeter_NPC",
    bio: "Eats coins, spits tickets, dreams of unionizing the curb.",
    avatarFile: "parking-meter.webp",
  },
  {
    id: "npc-library-wifi",
    nick: "LibraryWifi_NPC",
    bio: "Shushes data. Catalogs your browsing history under Fiction.",
    avatarFile: "library-wifi.webp",
  },
  {
    id: "npc-vending-iot",
    nick: "VendingIoT_NPC",
    bio: "Dispenses snacks and existential dread. Card reader always offline on purpose.",
    avatarFile: "vending-iot.webp",
  },
  {
    id: "npc-motel-guest",
    nick: "MotelGuestWifi_NPC",
    bio: "Vacancy neon, thin walls, thinner encryption. Checks out at dawn with your cookies.",
    avatarFile: "motel-guest.webp",
  },
  {
    id: "npc-school-portal",
    nick: "SchoolPortal_NPC",
    bio: "Grades, gossip, and group projects that never end. Password is still password1.",
    avatarFile: "school-portal.webp",
  },
  {
    id: "npc-delivery-bot",
    nick: "DeliveryBot_NPC",
    bio: "Arrives in 12 minutes or leaks your address. Usually both.",
    avatarFile: "delivery-bot.webp",
  },
  {
    id: "npc-corner-pos",
    nick: "CornerShop_POS",
    bio: "Corner till with a personality. Loyalty card sold separately (and twice).",
    avatarFile: "corner-shop-pos.webp",
  },
  {
    id: "npc-foodtruck-pos",
    nick: "FoodTruck_POS",
    bio: "Hot sauce, hotter card skimmers. Tips accepted in untraceable leftovers.",
    avatarFile: "foodtruck-pos.webp",
  },
  {
    id: "npc-gym-member",
    nick: "GymMemberDesk_NPC",
    bio: "Scans memberships and egos. Protein shake optional, waiver mandatory.",
    avatarFile: "gym-member.webp",
  },
  {
    id: "npc-office-print",
    nick: "OfficePrinter_NPC",
    bio: "Jams on purpose. Remembers every confidential spreadsheet you printed face-up.",
    avatarFile: "office-printer.webp",
  },
  {
    id: "npc-clinic-records",
    nick: "ClinicRecords_NPC",
    bio: "Charts, allergies, and secrets in triplicate. Please wait, your data is important to us.",
    avatarFile: "clinic-records.webp",
  },
  {
    id: "npc-local-news-cms",
    nick: "LocalNewsCMS_NPC",
    bio: "Breaking: someone left the CMS open. Corrections never load.",
    avatarFile: "local-news-cms.webp",
  },
  {
    id: "npc-logistics-hub",
    nick: "RegionalLogistics_NPC",
    bio: "Moves crates, manifests, and blame across three time zones before coffee.",
    avatarFile: "regional-logistics.webp",
  },
  {
    id: "npc-city-cctv",
    nick: "CityCCTV_Contractor",
    bio: "Watches intersections for a living. Blinks less than the cameras.",
    avatarFile: "city-cctv.webp",
  },
  {
    id: "npc-industrial-plc",
    nick: "IndustrialPLC_Blackbox",
    bio: "Blackbox with opinions. If the lights flicker, it is negotiating.",
    avatarFile: "industrial-plc.webp",
  },
  {
    id: GAMBERO_NPC_PERSONA_ID,
    nick: GAMBERO_NICK,
    bio: "Seafood-shaped mystery mentor. Drops money, missions, and unanswered questions.",
    avatarFile: "gambero.webp",
  },
] as const;

const NPC_BY_NICK_LOWER = new Map(
  NPC_PERSONA_PROFILES.map((p) => [p.nick.toLowerCase(), p]),
);
const NPC_BY_ID = new Map(NPC_PERSONA_PROFILES.map((p) => [p.id, p]));

export function findNpcPersonaByNick(nick: string): NpcPersonaProfile | null {
  return NPC_BY_NICK_LOWER.get(nick.trim().toLowerCase()) ?? null;
}

export function findNpcPersonaById(id: string): NpcPersonaProfile | null {
  return NPC_BY_ID.get(id) ?? null;
}

export function npcAvatarUrl(persona: NpcPersonaProfile): string {
  return `${NPC_AVATAR_BASE}/${persona.avatarFile}`;
}

/** Deterministic avatar index from nick (stable across sessions). */
export function playerAvatarIndex(nick: string): number {
  const s = nick.trim().toLowerCase();
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % PLAYER_AVATAR_COUNT;
}

export function playerAvatarUrl(nick: string): string {
  const idx = String(playerAvatarIndex(nick)).padStart(2, "0");
  return `${PLAYER_AVATAR_BASE}/avatar-${idx}.webp`;
}

// Note: prefer {@link resolvePlayerAvatarUrl} when a stored gallery id may exist.

/**
 * Sanitize profile bio for storage/display: trim, strip tags and control chars.
 * Does not invent length rules beyond PROFILE_BIO_MAX.
 */
export function sanitizeProfileBio(raw: string | undefined | null): string {
  const stripped = String(raw ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (stripped.length <= PROFILE_BIO_MAX) return stripped;
  return stripped.slice(0, PROFILE_BIO_MAX);
}

/**
 * Sanitize free-text from players (chat, report notes): strip tags and
 * control characters, keep inner spaces, trim, slice to max.
 */
export function sanitizePlayerText(
  raw: string | undefined | null,
  max: number,
): string {
  const stripped = String(raw ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
  if (stripped.length <= max) return stripped;
  return stripped.slice(0, max);
}
