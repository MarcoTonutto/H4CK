import { completeAllDueHackJobs } from "../h4ck/service.js";

const TICK_MS = 15_000;

/**
 * Completes hack jobs whose ends_at has passed (server-authoritative).
 */
export function startHackTick(log: {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
}): NodeJS.Timeout {
  const run = () => {
    void completeAllDueHackJobs()
      .then((n) => {
        if (n > 0) {
          log.info({ completed: n }, "Hack jobs completed");
        }
      })
      .catch((err) => {
        log.error({ err }, "Hack tick failed");
      });
  };

  run();
  return setInterval(run, TICK_MS);
}
