import {
  WORLD_NATION_LIST,
  WORLD_NATIONS,
  topSectorsForNation,
  type GlobalNews23StatusResponse,
  type GlobalNewsHeadline,
  type GlobalNewsNationCard,
  type WorldNationId,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { isAppInstalled } from "./store.js";

function nationCard(id: WorldNationId): GlobalNewsNationCard {
  const n = WORLD_NATIONS[id];
  return {
    id: n.id,
    name: n.name,
    size: n.size,
    hackDifficulty: n.hackDifficulty,
    bloc: n.bloc,
    axes: n.axes,
    topSectors: topSectorsForNation(n.id, 5),
    friends: n.friends.map((fid) => ({
      id: fid,
      name: WORLD_NATIONS[fid].name,
    })),
    rivals: n.rivals.map((rid) => ({
      id: rid,
      name: WORLD_NATIONS[rid].name,
    })),
  };
}

function buildHeadlines(): GlobalNewsHeadline[] {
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

  for (const n of WORLD_NATION_LIST) {
    const top = topSectorsForNation(n.id, 1)[0];
    if (!top) continue;
    headlines.push({
      id: `affinity-${n.id}`,
      kind: "affinity",
      title: `${n.name} leans ${top.name}`,
      body: `Sector affinity ${(top.affinity * 100).toFixed(0)}% — economy axis “${n.axes.economy}”, power “${n.axes.power}”.`,
      nationIds: [n.id],
    });
  }

  const seenFriend = new Set<string>();
  for (const n of WORLD_NATION_LIST) {
    for (const fid of n.friends) {
      const key = [n.id, fid].sort().join(":");
      if (seenFriend.has(key)) continue;
      seenFriend.add(key);
      headlines.push({
        id: `friend-${key}`,
        kind: "friendship",
        title: `${n.name} ↔ ${WORLD_NATIONS[fid].name}`,
        body: `Friendly channel open. Desk lists both under cooperative traffic.`,
        nationIds: [n.id, fid],
      });
    }
  }

  const seenRival = new Set<string>();
  for (const n of WORLD_NATION_LIST) {
    for (const rid of n.rivals) {
      const key = [n.id, rid].sort().join(":");
      if (seenRival.has(key)) continue;
      seenRival.add(key);
      headlines.push({
        id: `rival-${key}`,
        kind: "rivalry",
        title: `${n.name} vs ${WORLD_NATIONS[rid].name}`,
        body: `Cold copy only — rivalry flagged in the seed graph. No ops desk.`,
        nationIds: [n.id, rid],
      });
    }
  }

  return headlines;
}

const HEADLINES = buildHeadlines();
const NATION_CARDS = WORLD_NATION_LIST.map((n) => nationCard(n.id));

export async function getGlobalNews23Status(
  accountId: string,
): Promise<GlobalNews23StatusResponse> {
  const installed = await isAppInstalled(accountId, "globalnews23");
  const clock = getGlobalClock();
  return {
    installed,
    brand: "GlobalNews23",
    nations: installed ? NATION_CARDS : [],
    headlines: installed ? HEADLINES : [],
    gameDayUtc: clock.gameDayUtc,
    note: "Read-only alpha desk. Map and disinformation land in beta.",
  };
}
