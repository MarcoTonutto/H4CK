import {
  BACKUP_COST,
  BIG_BLACK_MARKET_PRICE,
  FIRST_SERVER_COST,
  GAMBERO_MISSION_TARGET_LABEL,
  GAMBERO_STEAL_TARGET_LABEL,
  H4CK_PRICE,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  SERVERHUB_PRICE,
  WORKWORKWORK_PRICE,
  gamberoDailyObjectiveLabel,
  type GamberoDailyObjective,
  type GamberoMessageKey,
} from "@h4ck/shared";

const SERVER_ONBOARDING_STIPEND = SERVERHUB_PRICE + FIRST_SERVER_COST;

/**
 * EN placeholder copy; keys match docs/gambero-copy.md.
 * Entity names wrapped in **…** so the client can render them bold.
 */
const EN: Record<GamberoMessageKey, string> = {
  "onb.work.01": `Hi. Don't ask how I found you. The answer is boring and also classified (by me). I dropped ${WORKWORKWORK_PRICE} money in your wallet: enough to unlock WorkWorkWork, nothing else. Open Store, Get WorkWorkWork (${WORKWORKWORK_PRICE}), then take any job. A paycheck is the safe floor of this game: show up, get paid, stay boring on purpose.`,
  "onb.work.02":
    "Congrats on your very legitimate career. Payday lands when you show up. Vanish for a day and the universe pays you in crumbs. I hate crumbs.",
  "onb.server.01": `Before teeth, get a rack. I wired ${SERVER_ONBOARDING_STIPEND} money: enough to Store Get ServerHub (${SERVERHUB_PRICE}) and buy your first server node (${FIRST_SERVER_COST}), nothing more. That rack is memory and speed. Without it you stay small and slow. Buy the node, then wait for my next ping.`,
  "onb.server.02":
    "Hear that? That's the sound of harder targets starting to take you seriously. Also your electricity bill in another life.",
  "onb.hack_app.01": `Cover is cute. Teeth cost ${H4CK_PRICE}. I paid that amount so you can unlock H4CK, nothing else. Store, then Get on H4CK. That app is where you steal and scam, one job at a time. Install it and wait for my next ping.`,
  "onb.hack_app.02":
    "Oh good, you clicked the spooky app because a stranger named after seafood told you to. We're going to get along weirdly. Wait for my next ping.",
  "onb.steal.01": `First bite: Steal data on **${GAMBERO_STEAL_TARGET_LABEL}**. Softest soul on the map: ten seconds, a bark, then data lands in your memory. One hack at a time. Yes, I'm watching. No, I won't say how.`,
  "onb.steal.02":
    "Data! It lives in your memory now, like clingy roommates who also make you stronger. You do not sell it inside H4CK. Next stop is a quiet desk with bad lighting.",
  "onb.market.01": `You have data. Data wants a buyer. I slipped ${BIG_BLACK_MARKET_PRICE} into your wallet: enough to Get BigBlackMarket, nothing else. Store, Get BigBlackMarket (${BIG_BLACK_MARKET_PRICE}). Sell at the quiet NPC counter (${NPC_DATA_SALE_PRICE_PER_UNIT} a unit) and the data becomes money while you free memory. Or list it for other players if you enjoy waiting and suspense. I enjoy suspense.`,
  "onb.market.02":
    "Nice alley. Sell to the quiet NPC counter, or publish a listing. Either way: money moves, disk breathes, I stay mysterious. Keep a little data if you still plan to Scam.",
  "onb.scam.01": `Same sleepy dog: **${GAMBERO_STEAL_TARGET_LABEL}**. Run Scam with data you still hold. A tiny wallet jingles. Success spends that data. Rude and efficient, my favorite combo.`,
  "onb.scam.02":
    "Listen to that wallet jingle. From now on I drop one job a day: good money, mysterious sender, slightly cursed vibes. Don't ghost the shrimp. Empty memory is for people who trust strangers. Wait...",
  // Legacy keys: kept for messages already delivered; mission step is auto-skipped.
  "onb.mission.01": `Ambitious job: Steal data on **${GAMBERO_MISSION_TARGET_LABEL}**. Very hard without server upgrades: you bought one, and it's still a grind. Do this and you're not a tourist anymore.`,
  "onb.mission.02":
    "Paid. From now on I drop one job a day. Good money. Mysterious sender. Slightly cursed vibes. Don't ghost the shrimp.",
  "onb.backup.01": `Plot twist nobody likes: cops. In ServerHub, pay for Backup (${BACKUP_COST}). It freezes the data you hold right now so a raid cannot take those packets. Fresh loot stays naked until you pay again. Expensive on purpose, like a very judgmental insurance.{{backupNeed}}`,
  "onb.backup.02":
    'Snapshot hugged. New data? Still out in the rain. Don\'t confuse "I clicked Backup once" with immortality.',
  "onb.police.01":
    "Fail enough and the Interception bar fills like a bad mood. Full means a police raid: they yoink unprotected data and lock your OS. Chat still works. Romantic, right? Clock keeps ticking. Cool off or enjoy the timeout.",
  "onb.police.02":
    "Map's yours: work, hack, sell in BigBlackMarket, don't paint yourself neon for the police. I'll whisper tomorrow's job. Or I won't. (I will.) Sleep suspicious.",
};

export function gamberoMessage(
  key: GamberoMessageKey,
  vars?: { target?: string; backupNeed?: string },
): string {
  let text = EN[key];
  if (vars?.target) {
    text = text.replaceAll("{{target}}", vars.target);
  }
  if (key === "onb.backup.01") {
    text = text.replaceAll("{{backupNeed}}", vars?.backupNeed ?? "");
  }
  return text;
}

/** Extra sentence for Backup nudge when the wallet is short of {@link BACKUP_COST}. */
export function gamberoBackupNeedLine(money: number): string {
  const need = Math.max(0, BACKUP_COST - Math.max(0, Math.floor(money)));
  if (need <= 0) {
    return " You already have enough money. Pay in ServerHub when ready.";
  }
  return ` You still need ${need} money.`;
}

export function gamberoDailyOfferMessage(opts: {
  objective: GamberoDailyObjective;
  targetLabel: string;
}): string {
  const objective = gamberoDailyObjectiveLabel(opts.objective);
  return `Today's whisper: ${objective} on **${opts.targetLabel}**. Do the thing. I pay when it's done. Questions go unanswered on purpose.`;
}

export function gamberoDailyDoneMessage(rewardMoney: number): string {
  return `Clean-ish. ${rewardMoney} money landed. Don't get heroic before midnight: heroes fill Interception bars.`;
}
