/**
 * Secure random card draws for Amarket (login, activity, packs).
 */
import { randomInt } from "node:crypto";
import {
  AMARKET_ACTIVITY_RARITY_WEIGHTS,
  AMARKET_LOGIN_RARITY_WEIGHTS,
  AMARKET_PREMIUM_PACK_RARITY_WEIGHTS,
  AMARKET_SERIES,
  AMARKET_SERIES_BY_ID,
  AMARKET_STANDARD_PACK_RARITY_WEIGHTS,
  amarketSeriesIdsForRarity,
  type AmarketCardDef,
  type AmarketPackKind,
  type AmarketSeriesRarity,
} from "@h4ck/shared";

type WeightTable = Readonly<Record<AmarketSeriesRarity, number>>;

function pickWeightedRarity(weights: WeightTable): AmarketSeriesRarity {
  const total = weights.common + weights.uncommon + weights.rare;
  let roll = randomInt(total);
  if (roll < weights.common) return "common";
  roll -= weights.common;
  if (roll < weights.uncommon) return "uncommon";
  return "rare";
}

function pickCardForRarity(rarity: AmarketSeriesRarity): AmarketCardDef {
  const seriesIds = amarketSeriesIdsForRarity(rarity);
  const seriesId = seriesIds[randomInt(seriesIds.length)]!;
  const series = AMARKET_SERIES_BY_ID.get(seriesId)!;
  return series.cards[randomInt(series.cards.length)]!;
}

export function drawAmarketCard(
  weights: WeightTable,
): { card: AmarketCardDef; rarity: AmarketSeriesRarity } {
  const rarity = pickWeightedRarity(weights);
  return { card: pickCardForRarity(rarity), rarity };
}

export function drawLoginCard(): {
  card: AmarketCardDef;
  rarity: AmarketSeriesRarity;
} {
  return drawAmarketCard(AMARKET_LOGIN_RARITY_WEIGHTS);
}

export function drawActivityCard(): {
  card: AmarketCardDef;
  rarity: AmarketSeriesRarity;
} {
  return drawAmarketCard(AMARKET_ACTIVITY_RARITY_WEIGHTS);
}

export function drawPackCards(
  kind: AmarketPackKind,
  count: number,
): Array<{ card: AmarketCardDef; rarity: AmarketSeriesRarity }> {
  const weights =
    kind === "standard"
      ? AMARKET_STANDARD_PACK_RARITY_WEIGHTS
      : AMARKET_PREMIUM_PACK_RARITY_WEIGHTS;
  const out: Array<{ card: AmarketCardDef; rarity: AmarketSeriesRarity }> = [];
  for (let i = 0; i < count; i++) {
    out.push(drawAmarketCard(weights));
  }
  return out;
}

/** Exposed for tests: every catalog card is reachable */
export function amarketCatalogCardCount(): number {
  return AMARKET_SERIES.reduce((n, s) => n + s.cards.length, 0);
}
