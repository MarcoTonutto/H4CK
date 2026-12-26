import { FIGA_RUN_CLEANUP_INTERVAL_MS } from "@h4ck/shared";
import { tickAiAgents } from "../economy/aiAgents.js";
import { tickAiHelpers } from "../economy/aiHelpers.js";
import { tickBitch } from "../economy/bitch.js";
import { cleanupExpiredFigaRuns } from "../economy/figa.js";
import { tickSyndicateGroupAttacks } from "../economy/syndicateGroupAttacks.js";
import { completeDueVirusWork } from "../economy/virus.js";
import { completeDueAntivirusScans } from "../economy/antivirus.js";
import {
  completeAllDueHackJobs,
  expireDueTemporaryEffects,
} from "../h4ck/service.js";
import { withDistributedLock } from "./distributedLock.js";

const TICK_MS = 15_000;
const LOCK_KEY = "h4ck:lock:hack-tick";
/** Slightly above the interval so a slow tick blocks overlap. */
const LOCK_TTL_MS = 45_000;

let lastFigaCleanupAt = 0;

/**
 * Completes hack jobs whose ends_at has passed, then feeds AI agent runs
 * and B.I.T.C.H. scan/delete ticks.
 */
export function startHackTick(log: {
  info: (obj: unknown, msg?: string) => void;
  warn?: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
}): NodeJS.Timeout {
  const run = () => {
    void withDistributedLock(
      LOCK_KEY,
      LOCK_TTL_MS,
      async () => {
        const n = await completeAllDueHackJobs();
        if (n > 0) {
          log.info({ completed: n }, "Hack jobs completed");
        }
        try {
          const expiredEffects = await expireDueTemporaryEffects();
          if (expiredEffects > 0) {
            log.info({ expiredEffects }, "Temporary effects expired");
          }
        } catch (err) {
          log.error({ err }, "Temporary effects expire failed");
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
          const helpers = await tickAiHelpers();
          if (helpers.expired > 0 || helpers.dispatched > 0) {
            log.info(helpers, "AIHelpers tick");
          }
        } catch (err) {
          log.error({ err }, "AIHelpers tick failed");
        }
        try {
          const bitch = await tickBitch();
          if (bitch.deleted > 0 || bitch.expired > 0) {
            log.info(bitch, "B.I.T.C.H. tick");
          }
        } catch (err) {
          log.error({ err }, "B.I.T.C.H. tick failed");
        }
        try {
          const viruses = await completeDueVirusWork();
          if (viruses > 0) {
            log.info({ viruses }, "Virus craft or camouflage completed");
          }
        } catch (err) {
          log.error({ err }, "Virus work tick failed");
        }
        try {
          const scans = await completeDueAntivirusScans();
          if (scans > 0) {
            log.info({ scans }, "Antivirus scans completed");
          }
        } catch (err) {
          log.error({ err }, "Antivirus scan tick failed");
        }
        try {
          const syndicate = await tickSyndicateGroupAttacks();
          if (
            syndicate.started > 0 ||
            syndicate.settled > 0 ||
            syndicate.cancelled > 0
          ) {
            log.info(syndicate, "Syndicate group attacks tick");
          }
        } catch (err) {
          log.error({ err }, "Syndicate group attacks tick failed");
        }
        if (Date.now() - lastFigaCleanupAt >= FIGA_RUN_CLEANUP_INTERVAL_MS) {
          try {
            const cleaned = await cleanupExpiredFigaRuns();
            lastFigaCleanupAt = Date.now();
            if (cleaned > 0) {
              log.info({ cleaned }, "F.I.G.A. expired runs cleaned");
            }
          } catch (err) {
            log.error({ err }, "F.I.G.A. run cleanup failed");
          }
        }
      },
      log,
    ).catch((err) => {
      log.error({ err }, "Hack tick failed");
    });
  };

  run();
  return setInterval(run, TICK_MS);
}
