import { tickPlayerBots } from "../economy/playerBotActions.js";
import { withDistributedLock } from "./distributedLock.js";

const TICK_MS = 60_000;
const LOCK_KEY = "h4ck:lock:player-bot-tick";
const LOCK_TTL_MS = 90_000;

/** Runs labeled bot turns once a minute under a Redis lock. */
export function startPlayerBotTick(log: {
  info: (obj: unknown, msg?: string) => void;
  warn?: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
}): NodeJS.Timeout {
  const run = () => {
    void withDistributedLock(
      LOCK_KEY,
      LOCK_TTL_MS,
      async () => {
        const result = await tickPlayerBots();
        if (result.acted > 0) {
          log.info(result, "Player bots acted");
        }
      },
      log,
    ).catch((err) => {
      log.error({ err }, "Player bot tick failed");
    });
  };

  run();
  return setInterval(run, TICK_MS);
}
