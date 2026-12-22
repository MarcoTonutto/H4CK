import {
  runMidnightCompanyFinance,
  runMidnightEmployeeProductivity,
} from "../economy/entrepeniour.js";
import { runMidnightNationMoneyRecharge } from "../economy/nationMoney.js";
import { runMidnightNationPrefDrift } from "../economy/nationPrefs.js";
import { runMidnightSalarySettlement } from "../economy/salary.js";
import { runMidnightServerUpkeep } from "../economy/serverhub.js";
import { runMidnightNpcStockPrices } from "../economy/stockAndTonicPrice.js";
import { runMidnightVirusSiphons } from "../economy/virusEffects.js";
import { syncWorldNpcCompanyMoney } from "../economy/worldTargetMoney.js";
import { withDistributedLock } from "./distributedLock.js";

const TICK_MS = 60_000;
const LOCK_KEY = "h4ck:lock:midnight-tick";
/** Catch-up settlements can take longer than one interval. */
const LOCK_TTL_MS = 180_000;

/**
 * Lightweight in-process tick: every minute, attempt midnight salary settlement.
 * Idempotent via world_state watermark — safe if the process restarts.
 * Pref drift runs before company finance so same-day income sees drifted prefs.
 * Redis lock prevents two server instances from running the batch together.
 */
export function startSalaryTick(log: {
  info: (obj: unknown, msg?: string) => void;
  warn?: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
}): NodeJS.Timeout {
  const run = () => {
    void withDistributedLock(
      LOCK_KEY,
      LOCK_TTL_MS,
      async () => {
        await Promise.all([
          runMidnightSalarySettlement()
            .then((result) => {
              if (result.settledDay) {
                log.info(result, "Salary midnight settlement ran");
              }
            })
            .catch((err) => {
              log.error({ err }, "Salary midnight settlement failed");
            }),
          runMidnightServerUpkeep()
            .then((result) => {
              if (result.settledDay) {
                log.info(result, "ServerHub upkeep midnight settlement ran");
              }
            })
            .catch((err) => {
              log.error({ err }, "ServerHub upkeep midnight settlement failed");
            }),
          runMidnightEmployeeProductivity()
            .then((result) => {
              if (result.settledDay) {
                log.info(result, "Employee productivity midnight settlement ran");
              }
            })
            .catch((err) => {
              log.error(
                { err },
                "Employee productivity midnight settlement failed",
              );
            }),
          (async () => {
            try {
              const drift = await runMidnightNationPrefDrift();
              if (drift.settledDay) {
                log.info(drift, "Nation preference drift midnight ran");
              }
            } catch (err) {
              log.error({ err }, "Nation preference drift midnight failed");
            }
            try {
              const finance = await runMidnightCompanyFinance();
              if (finance?.settledDay) {
                log.info(finance, "Company finance midnight settlement ran");
              }
            } catch (err) {
              log.error({ err }, "Company finance midnight settlement failed");
            }
            try {
              const recharge = await runMidnightNationMoneyRecharge();
              if (recharge?.settledDay) {
                log.info(recharge, "Nation money recharge midnight ran");
              }
            } catch (err) {
              log.error({ err }, "Nation money recharge midnight failed");
            }
          })(),
          syncWorldNpcCompanyMoney()
            .then((result) => {
              if (result.settledDay) {
                log.info(result, "NPC/company world money synced from Sec");
              }
            })
            .catch((err) => {
              log.error({ err }, "NPC/company world money sync failed");
            }),
          runMidnightNpcStockPrices()
            .then((result) => {
              if (result.settledDay) {
                log.info(result, "Stock&Tonic NPC midnight prices ran");
              }
            })
            .catch((err) => {
              log.error({ err }, "Stock&Tonic NPC midnight prices failed");
            }),
          runMidnightVirusSiphons()
            .then((result) => {
              if (result.settledDay) {
                log.info(result, "Virus daily siphon midnight ran");
              }
            })
            .catch((err) => {
              log.error({ err }, "Virus daily siphon midnight failed");
            }),
        ]);
      },
      log,
    ).catch((err) => {
      log.error({ err }, "Midnight tick failed");
    });
  };

  run();
  return setInterval(run, TICK_MS);
}
