/**
 * BigBlackMarket fees, listing lifetime, and marketplace API types.
 */

import { BIG_BLACK_MARKET_FEE_RATE } from "./store.js";
import type { TargetKind } from "./hack-types.js";
import type { MemoryStatus } from "./serverhub.js";
import type { VirusTypeId } from "./virus.js";

/** Flat fee each side pays on a BigBlackMarket sale (floor of rate × price). */
export function bigBlackMarketFee(price: number): number {
  const p = Math.max(0, Math.floor(price));
  return Math.floor(p * BIG_BLACK_MARKET_FEE_RATE);
}

/** Total debit from buyer wallet (list price + 2% fee). */
export function bigBlackMarketBuyerTotal(price: number): number {
  const p = Math.max(0, Math.floor(price));
  return p + bigBlackMarketFee(p);
}

/** Credit to seller wallet (list price − 2% fee). */
export function bigBlackMarketSellerPayout(price: number): number {
  const p = Math.max(0, Math.floor(price));
  return p - bigBlackMarketFee(p);
}

/** BigBlackMarket listing lifetime (clock-global) */
export const MARKET_LISTING_TTL_DAYS = 7;

/**
 * Lowest total price of a player listing for data, cards or viruses.
 * Bounties keep their own check and still accept 0.
 */
export const MARKET_LISTING_MIN_PRICE = 1;

export function isValidMarketListingPrice(price: number): boolean {
  return Number.isInteger(price) && price >= MARKET_LISTING_MIN_PRICE;
}

export type MarketListingStatus = "active" | "sold" | "expired" | "cancelled";

export interface MarketListing {
  id: string;
  sellerAccountId: string;
  sellerNick: string;
  packetId: string;
  subjectKind: TargetKind;
  subjectId: string;
  subjectLabel: string;
  dataQty: number;
  price: number;
  status: MarketListingStatus;
  createdAt: string;
  expiresAt: string;
  /** True when the viewer owns this listing */
  mine: boolean;
  /**
   * Seller-only: this data listing is a camouflaged virus.
   * Buyers never receive this field as true.
   */
  camouflagedVirus?: boolean;
  /** Whether the listed data has a virus attached. Sent only to the seller. */
  hasVirus?: boolean;
}

export interface MarketPacketOption {
  id: string;
  subjectLabel: string;
  subjectKind: TargetKind;
  subjectId: string;
  qty: number;
  usableForScamSale: boolean;
  /** Already listed on an active BigBlackMarket announcement */
  listed: boolean;
  camouflaging?: boolean;
  /** Immediate NPC buyer quote (100 × qty) when usable and not listed */
  npcSaleQuote: number;
  /** Camouflager-only mark. Recipients never receive this as true. */
  infected?: boolean;
  /** True when the owner locked this data group from inventory detail. */
  locked?: boolean;
}

export interface MarketStatusResponse {
  installed: boolean;
  listings: MarketListing[];
  /** Active data bounties (buy orders) on the board */
  bounties: MarketBounty[];
  /** Active virus bounties (buy orders) on the board */
  virusBounties: MarketVirusBounty[];
  /** Packets the viewer can list (still in memory; not already listed) */
  listablePackets: MarketPacketOption[];
  money: number;
  memory: MemoryStatus;
  gameDayUtc: string;
  listingTtlDays: number;
  /** Buyer + seller fee rate (e.g. 0.02 = 2% each side) */
  feeRate: number;
  note: string;
}

/** Legacy whole-packet list, or partial qty on that packet. */
export interface CreateMarketListingByPacketRequest {
  packetId: string;
  /** Total listing price in in-game money (integer ≥ MARKET_LISTING_MIN_PRICE) */
  price: number;
  /** When set, list only this many units (split remainder stays unsold) */
  qty?: number;
}

/** List `qty` usable units on a subject (FIFO across packets). */
export interface CreateMarketListingBySubjectRequest {
  subjectKind: TargetKind;
  subjectId: string;
  qty: number;
  /** Total listing price in in-game money (integer ≥ MARKET_LISTING_MIN_PRICE) */
  price: number;
}

export type CreateMarketListingRequest =
  | CreateMarketListingByPacketRequest
  | CreateMarketListingBySubjectRequest;

export interface CancelMarketListingRequest {
  listingId: string;
}

export interface StealDataHookRequest {
  targetId?: string;
}

export interface BuyDataHookRequest {
  listingId: string;
}

/** Bounty subject kinds (player, company, or nation). Person NPCs are out of scope. */
export type MarketBountySubjectKind = Extract<
  TargetKind,
  "player" | "company" | "state"
>;

export type MarketBountyStatus = "active" | "filled" | "expired" | "cancelled";

/**
 * Open buy-order for exact qty of usable data on one subject.
 * Poster escrows buyer total (list price + fee); filler gets seller payout.
 * Same fee rate and TTL as player listings (no new numbers).
 */
export interface MarketBounty {
  id: string;
  posterAccountId: string;
  posterNick: string;
  subjectKind: MarketBountySubjectKind;
  subjectId: string;
  subjectLabel: string;
  dataQty: number;
  /** Total list price (same meaning as MarketListing.price) */
  price: number;
  status: MarketBountyStatus;
  createdAt: string;
  expiresAt: string;
  /** True when the viewer posted this bounty */
  mine: boolean;
  /**
   * How many usable (non-listed) data units the viewer holds on this subject.
   * Used by the UI to enable Fill when ≥ dataQty.
   */
  viewerOwnedQty: number;
}

export interface CreateMarketBountyRequest {
  subjectKind: MarketBountySubjectKind;
  subjectId: string;
  qty: number;
  /** Total list price in in-game money (integer ≥ 0) */
  price: number;
}

/**
 * Open buy-order for exact qty of ready (plain) viruses of one type.
 * Same escrow, fee, lifetime, and all-or-nothing fill as data bounties.
 */
export interface MarketVirusBounty {
  id: string;
  posterAccountId: string;
  posterNick: string;
  virusType: VirusTypeId;
  virusName: string;
  qty: number;
  price: number;
  status: MarketBountyStatus;
  createdAt: string;
  expiresAt: string;
  mine: boolean;
  viewerOwnedQty: number;
}

export interface CreateMarketVirusBountyRequest {
  virusType: VirusTypeId;
  qty: number;
  price: number;
}

export interface CancelMarketBountyRequest {
  bountyId: string;
}

export interface FillMarketBountyRequest {
  bountyId: string;
}

/** One subject line in a bulk NPC sell selection. */
export interface SellNpcBatchLineRequest {
  subjectKind: TargetKind;
  subjectId: string;
  qty: number;
  packetId?: string;
}

/** Body for selling several subjects to the NPC buyer in one call. */
export interface SellNpcBatchRequest {
  lines: SellNpcBatchLineRequest[];
}

/** One subject line in the bulk NPC sell result. */
export interface SellNpcBatchLineResult {
  subjectKind: TargetKind;
  subjectId: string;
  subjectLabel: string;
  qty: number;
  paid: number;
}

/**
 * Bulk immediate NPC sale of a player-chosen selection (qty per subject).
 * Counts as one marketOrder rate-limit action.
 */
export interface SellNpcBatchResponse {
  ok: true;
  paid: number;
  balanceAfter: number;
  qty: number;
  lines: SellNpcBatchLineResult[];
}
