import {
  runMidnightCompanyFinance,
  runMidnightEmployeeProductivity,
} from "../economy/entrepeniour.js";
import { runMidnightNationMoneyRecharge } from "../economy/nationMoney.js";
import { runMidnightNationPrefDrift } from "../economy/nationPrefs.js";
import { runMidnightSalarySettlement } from "../economy/salary.js";
import { runMidnightServerUpkeep } from "../economy/serverhub.js";
import { syncWorldNpcCompanyMoney } from "../economy/worldTargetMoney.js";

const TICK_MS = 60_000;

/**
 * Lightweight in-process tick: every minute, attempt midnight salary settlement.
 * Idempotent via world_state watermark — safe if the process restarts.
 * Pref drift runs before company finance so same-day income sees drifted prefs.
 */
export function startSalaryTick(log: {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
}): NodeJS.Timeout {
  const run = () => {
    void runMidnightSalarySettlement()
      .then((result) => {
        if (result.settledDay) {
          log.info(result, "Salary midnight settlement ran");
        }
      })
      .catch((err) => {
        log.error({ err }, "Salary midnight settlement failed");
      });
    void runMidnightServerUpkeep()
      .then((result) => {
        if (result.settledDay) {
          log.info(result, "ServerHub upkeep midnight settlement ran");
        }
      })
      .catch((err) => {
        log.error({ err }, "ServerHub upkeep midnight settlement failed");
      });
    void runMidnightEmployeeProductivity()
      .then((result) => {
        if (result.settledDay) {
          log.info(result, "Employee productivity midnight settlement ran");
        }
      })
      .catch((err) => {
        log.error({ err }, "Employee productivity midnight settlement failed");
      });
    void runMidnightNationPrefDrift()
      .then((result) => {
        if (result.settledDay) {
          log.info(result, "Nation preference drift midnight ran");
        }
      })
      .catch((err) => {
        log.error({ err }, "Nation preference drift midnight failed");
      })
      .then(() => runMidnightCompanyFinance())
      .then((result) => {
        if (result?.settledDay) {
          log.info(result, "Company finance midnight settlement ran");
        }
      })
      .catch((err) => {
        log.error({ err }, "Company finance midnight settlement failed");
      })
      .then(() => runMidnightNationMoneyRecharge())
      .then((result) => {
        if (result?.settledDay) {
          log.info(result, "Nation money recharge midnight ran");
        }
      })
      .catch((err) => {
        log.error({ err }, "Nation money recharge midnight failed");
      });
    void syncWorldNpcCompanyMoney()
      .then((result) => {
        if (result.settledDay) {
          log.info(result, "NPC/company world money synced from Sec");
        }
      })
      .catch((err) => {
        log.error({ err }, "NPC/company world money sync failed");
      });
  };

  run();
  return setInterval(run, TICK_MS);
}
