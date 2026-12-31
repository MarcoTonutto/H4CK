import {
  WORLD_NATION_LIST,
  WORLD_NATIONS,
  blockServicesIncomeMultiplier,
  stateWorldTargetId,
  type GlobalNews23StatusResponse,
  type GlobalNewsHeadline,
  type GlobalNewsNationCard,
  type WorldNationId,
  type NationRelationLists,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { listActiveTemporaryEffects } from "../h4ck/temporaryEffects.js";
import {
  ensureNationPrefsSeeded,
  listNationProductPrefs,
  topLiveSectorsForNation,
} from "./nationPrefs.js";
import {
  listNationRelationNews,
  loadLiveNationRelations,
  syncNationRelationsFromPrefs,
} from "./nationRelations.js";
import { getCasynoNewsHeadline } from "./casyno.js";
import { isAppInstalled } from "./store.js";

function namedNations(ids: WorldNationId[]): Array<{
  id: WorldNationId;
  name: string;
}> {
  return ids.map((nid) => ({
    id: nid,
    name: WORLD_NATIONS[nid].name,
  }));
}

async function nationCard(
  id: WorldNationId,
  relations: Map<WorldNationId, NationRelationLists>,
): Promise<GlobalNewsNationCard> {
  const n = WORLD_NATIONS[id];
  const products = await listNationProductPrefs(id);
  const topSectors = await topLiveSectorsForNation(id, 5);
  const lists = relations.get(id) ?? {
    allies: [],
    friends: [],
    indifferent: [],
    enemies: [],
  };
  const nationEffects = await listActiveTemporaryEffects(
    "state",
    stateWorldTargetId(id),
  );
  const blockEffects = nationEffects.filter(
    (e) => e.effectType === "block_services",
  );
  const servicesBlock =
    blockEffects.length > 0
      ? {
          activeCount: blockEffects.length,
          incomeMult: blockServicesIncomeMultiplier(blockEffects),
          expiresAt: blockEffects.map((e) => e.expiresAt).sort()[0] ?? null,
        }
      : null;
  const electoralEffects = nationEffects.filter(
    (e) => e.effectType === "electoral_interference",
  );
  const electoralInterference =
    electoralEffects.length > 0
      ? {
          activeCount: electoralEffects.length,
          expiresAt:
            electoralEffects.map((e) => e.expiresAt).sort()[0] ?? null,
        }
      : null;
  return {
    id: n.id,
    name: n.name,
    size: n.size,
    hackDifficulty: n.hackDifficulty,
    bloc: n.bloc,
    axes: n.axes,
    topSectors,
    products,
    allies: namedNations(lists.allies),
    friends: namedNations(lists.friends),
    indifferent: namedNations(lists.indifferent),
    enemies: namedNations(lists.enemies),
    rivals: namedNations(lists.enemies),
    servicesBlock,
    electoralInterference,
  };
}

async function buildHeadlines(
  cards: GlobalNewsNationCard[],
): Promise<GlobalNewsHeadline[]> {
  const headlines: GlobalNewsHeadline[] = [];

  const blocs = new Map<string, WorldNationId[]>();
  for (const n of WORLD_NATION_LIST) {
    const list = blocs.get(n.bloc) ?? [];
    list.push(n.id);
    blocs.set(n.bloc, list);
  }
  for (const [bloc, ids] of blocs) {
    if (ids.length < 2) continue;
    const names = ids.map((id) => WORLD_NATIONS[id].name);
    headlines.push({
      id: `bloc-${bloc.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      kind: "bloc",
      title: `${bloc}: ${ids.length} capitals on the desk`,
      body: `Wire desk notes alignment across ${names.slice(0, 4).join(", ")}${
        names.length > 4 ? ` and ${names.length - 4} more` : ""
      }.`,
      nationIds: ids,
    });
  }

  for (const card of cards) {
    const top = card.topSectors[0];
    if (!top) continue;
    const pref =
      card.products?.find((p) => p.sectorId === top.sectorId)?.preferencePct ??
      top.affinity * 100;
    headlines.push({
      id: `affinity-${card.id}`,
      kind: "affinity",
      title: `${card.name} leans ${top.name}`,
      body: `Public preference ${pref.toFixed(1)}%. Economy axis “${card.axes.economy}”, power “${card.axes.power}”.`,
      nationIds: [card.id],
    });
  }

  return headlines;
}

export async function getGlobalNews23Status(
  accountId: string,
): Promise<GlobalNews23StatusResponse> {
  const installed = await isAppInstalled(accountId, "globalnews23");
  const clock = getGlobalClock();
  if (!installed) {
    return {
      installed: false,
      brand: "GlobalNews23",
      nations: [],
      headlines: [],
      gameDayUtc: clock.gameDayUtc,
      note: "GlobalNews23 is free. Get it from the Store, then open it from home.",
    };
  }

  await ensureNationPrefsSeeded();
  await syncNationRelationsFromPrefs();
  const relations = await loadLiveNationRelations();
  const nations = await Promise.all(
    WORLD_NATION_LIST.map((n) => nationCard(n.id, relations)),
  );
  const headlines = await buildHeadlines(nations);
  const relationNews = await listNationRelationNews();
  headlines.unshift(...relationNews);
  const jackpotNews = await getCasynoNewsHeadline();
  if (jackpotNews) headlines.unshift(jackpotNews);

  return {
    installed: true,
    brand: "GlobalNews23",
    nations,
    headlines,
    gameDayUtc: clock.gameDayUtc,
    note: "Live product preferences. Disinfo changes show here. Allies, friends, and enemies follow those tastes.",
  };
}
