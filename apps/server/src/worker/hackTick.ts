import { tickAiAgents } from "../economy/aiAgents.js";
import { tickBitch } from "../economy/bitch.js";
import { completeAllDueHackJobs } from "../h4ck/service.js";

const TICK_MS = 15_000;

/**
 * Completes hack jobs whose ends_at has passed, then feeds AI agent runs
 * and B.I.T.C.H. scan/delete ticks.
 */
export function startHackTick(log: {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
}): NodeJS.Timeout {
  const run = () => {
    void completeAllDueHackJobs()
      .then(async (n) => {
        if (n > 0) {
          log.info({ completed: n }, "Hack jobs completed");
        }
        try {
          const agents = await tickAiAgents();
          if (agents.expired > 0 || agents.dispatched > 0) {
            log.info(agents, "AI agents tick");
          }
        } catch (err) {
          log.error({ err }, "AI agents tick failed");
        }
        try {
          const bitch = await tickBitch();
          if (bitch.deleted > 0 || bitch.billed > 0) {
            log.info(bitch, "B.I.T.C.H. tick");
          }
        } catch (err) {
          log.error({ err }, "B.I.T.C.H. tick failed");
        }
      })
      .catch((err) => {
        log.error({ err }, "Hack tick failed");
      });
  };

  run();
  return setInterval(run, TICK_MS);
}
