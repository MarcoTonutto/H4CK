import {
  FIRST_SERVER_COST,
  GAMBERO_FINAL_MISSION_REWARD,
  GAMBERO_MISSION_TARGET_LABEL,
  GAMBERO_STEAL_TARGET_LABEL,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  formatMoney,
  type GamberoMessageKey,
} from "@h4ck/shared";

/**
 * EN tutorial copy. Keys match historical message ids.
 * Live flow sends one message per step (the .01 of the next task, with a short
 * congrats baked in). Legacy .02 keys stay for rows that already received them.
 * Entity names and key actions use **…** for client bold (richText).
 */
const EN: Record<GamberoMessageKey, string> = {
  "onb.work.01":
    "Hi. I'm **Gambero**.\n\nOpen **Store**. Tap **Get** on **WorkWorkWork** (free from me). Open it and take any job.\n\nWhy: a paycheck is your safe money floor.",
  "onb.work.02":
    "Nice. You have a job. Payday lands when you show up.",
  "onb.server.01": `Good. You clocked in.\n\nOpen **Store**. Tap **Get** on **ServerHub** (free from me). Open **ServerHub** and buy your first server (${formatMoney(FIRST_SERVER_COST)} money: I put that in your wallet).\n\nWhy: Disk space and faster hacks. Without a server you stay small.`,
  "onb.server.02":
    "Server online. Harder targets can take you seriously now.",
  "onb.hack_app.01":
    "Rack is up. Time for teeth.\n\nOpen **Store**. Tap **Get** on **H4CK** (free from me). Open it when it appears on your home.\n\nWhy: **H4CK** is where you Steal and Scam, one job at a time.",
  "onb.hack_app.02":
    "H4CK is installed. Wait for the next ping.",
  "onb.steal.01": `Open **H4CK**. Start **Steal data** on **${GAMBERO_STEAL_TARGET_LABEL}**.\n\nWhy: softest target on the map. About ten seconds, then data lands on your Disk.`,
  "onb.steal.02":
    "Data is on your Disk. You do not sell it inside H4CK.",
  "onb.market.01": `Data needs a buyer.\n\nOpen **Store**. Tap **Get** on **BigBlackMarket** (free from me). Open it and use **Sell** (${formatMoney(NPC_DATA_SALE_PRICE_PER_UNIT)} per data), or list for other players.\n\nWhy: Sell turns data into money and frees Disk space. Keep a little data if you still plan to Scam.`,
  "onb.market.02":
    "Market unlocked. Sell now, or list for players.",
  "onb.scam.01": `Back to **H4CK**. Run **Scam** on **${GAMBERO_STEAL_TARGET_LABEL}** with data you still hold.\n\nWhy: success pulls a slice of their wallet and spends that data. Rude and efficient.`,
  "onb.scam.02":
    "Wallet jingle. Empty Disk is for people who trust strangers.",
  // Legacy keys: kept for messages already delivered; mission step is auto-skipped.
  "onb.mission.01": `Ambitious job: Steal data on **${GAMBERO_MISSION_TARGET_LABEL}**. Very hard without server upgrades.`,
  "onb.mission.02":
    "That gate is closed. Keep following the tutorial pings.",
  "onb.backup.01":
    "Plot twist: cops.\n\nOpen **ServerHub** and tap **Backup**. Your first Backup is free.\n\nWhy: it freezes a safety copy of the data on your Disk. A raid cannot take that frozen copy. New loot stays unprotected until you Backup again (later ones cost money).{{backupNeed}}",
  "onb.backup.02":
    "Snapshot saved. Fresh loot still needs a new Backup.",
  "onb.police.01":
    "Fail enough and the **Interception** bar fills. Full means a police raid: they take unprotected data and lock your OS. Chat still works. Cool off, or wait out the lock.",
  "onb.police.02":
    "You know the loop: work, hack, sell in BigBlackMarket, do not paint yourself neon for the police.",
  "onb.final.01": `Backup done. One last job before I let go.\n\nFail enough and **Interception** fills: a raid can yoink unprotected data and lock your OS (chat still works).\n\nOpen **H4CK**. **Steal data** on **${GAMBERO_STEAL_TARGET_LABEL}** again. Do it and I send **${formatMoney(GAMBERO_FINAL_MISSION_REWARD)}** money.`,
  "onb.final.02": `Clean enough. **${formatMoney(GAMBERO_FINAL_MISSION_REWARD)}** money landed.\n\nMap so far: work, hack, sell in **BigBlackMarket**, Backup before the cops bite. Don't ghost the shrimp.`,
  "onb.missions.01":
    "From now on, missions arrive in the **Missions** app. I put it on your home. Open it for today's jobs and this week's jobs. Finish a whole set and a pack of cards is yours.",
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

/** Extra nudge for Backup when the first free snapshot is still waiting. */
export function gamberoBackupNeedLine(_money: number): string {
  return " Open **ServerHub** and tap **Backup**. No money required this first time.";
}
