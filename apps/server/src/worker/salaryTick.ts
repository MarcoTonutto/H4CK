import {
  runMidnightCompanyFinance,
  runMidnightEmployeeProductivity,
} from "../economy/entrepeniour.js";
import { runMidnightSalarySettlement } from "../economy/salary.js";

const TICK_MS = 60_000;

/**
 * Lightweight in-process tick: every minute, attempt midnight salary settlement.
 * Idempotent via world_state watermark — safe if the process restarts.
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
    void runMidnightEmployeeProductivity()
      .then((result) => {
        if (result.settledDay) {
          log.info(result, "Employee productivity midnight settlement ran");
        }
      })
      .catch((err) => {
        log.error({ err }, "Employee productivity midnight settlement failed");
      });
    void runMidnightCompanyFinance()
      .then((result) => {
        if (result.settledDay) {
          log.info(result, "Company finance midnight settlement ran");
        }
      })
      .catch((err) => {
        log.error({ err }, "Company finance midnight settlement failed");
      });
  };

  run();
  return setInterval(run, TICK_MS);
}
