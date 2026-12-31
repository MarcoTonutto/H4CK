/**
 * Inventory objects that behave like cards and data:
 * packs and ServerHub components.
 */

import type { AmarketPackKind } from "./amarket.js";
import type { ServerComponentKind } from "./server-components.js";

export type InventoryObjectStatus =
  | "held"
  | "listed"
  | "in_mail"
  | "camouflaging"
  | "consumed"
  | "showcased";

export interface InventoryPackView {
  id: string;
  kind: AmarketPackKind;
  name: string;
  listed: boolean;
  listingId: string | null;
  locked: boolean;
  /** Owner-only: the camouflager sees the mark. */
  infected?: boolean;
}

export interface InventoryComponentView {
  id: string;
  kind: ServerComponentKind;
  name: string;
  level: number;
  listed: boolean;
  listingId: string | null;
  locked: boolean;
  infected?: boolean;
}

export interface InventorySpecialView {
  id: string;
  specialId: string;
  name: string;
  media: "3d" | "2d";
  assetPath: string;
  previewPath: string;
  listed: boolean;
  listingId: string | null;
  locked: boolean;
  infected?: boolean;
}

export interface MarketObjectListingView {
  id: string;
  sellerAccountId: string;
  sellerNick: string;
  objectKind: "pack" | "component" | "special";
  objectId: string;
  name: string;
  packKind?: AmarketPackKind;
  componentKind?: ServerComponentKind;
  componentLevel?: number;
  specialId?: string;
  media?: "3d" | "2d";
  assetPath?: string;
  previewPath?: string;
  price: number;
  status: "active" | "sold" | "expired" | "cancelled";
  createdAt: string;
  expiresAt: string;
  mine: boolean;
  camouflagedVirus?: boolean;
  hasVirus?: boolean;
}

export interface AmarketShopOfferView {
  sku: string;
  category: "card" | "component" | "virus" | "special";
  name: string;
  price: number;
  remaining: number;
  stock: number;
  cardId?: string;
  rarity?: "common" | "uncommon" | "rare" | "ultra";
  imagePath?: string;
  seriesId?: string;
  componentKind?: ServerComponentKind;
  componentLevel?: number;
  virusType?: string;
  specialId?: string;
  media?: "3d" | "2d";
  assetPath?: string;
}

export interface AmarketShopStatusResponse {
  installed: boolean;
  money: number;
  weekStartUtc: string;
  nextRestockOnUtc: string;
  msUntilRestock: number;
  connectedPlayers: number;
  offers: AmarketShopOfferView[];
  gameDayUtc: string;
}

export function packDisplayName(kind: AmarketPackKind): string {
  return kind === "premium" ? "Premium Pack" : "Standard Pack";
}
