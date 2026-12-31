import Fastify from "fastify";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import { config } from "./config.js";
import { isHttpOriginAllowed } from "./auth/origin.js";
import { registerSecurityHeaders } from "./auth/securityHeaders.js";
import { pool } from "./db/pool.js";
import { connectRedis, redis } from "./redis.js";
import { registerWebSocket } from "./realtime/ws.js";
import { healthRoutes } from "./routes/health.js";
import { clockRoutes } from "./routes/clock.js";
import { authRoutes } from "./routes/auth.js";
import { workRoutes } from "./routes/work.js";
import { bankRoutes } from "./routes/bank.js";
import { storeRoutes } from "./routes/store.js";
import { serverHubRoutes } from "./routes/serverhub.js";
import { memoryRoutes } from "./routes/memory.js";
import { marketRoutes } from "./routes/market.js";
import { userFacesRoutes } from "./routes/userfaces.js";
import { h4ckRoutes } from "./routes/h4ck.js";
import { notificationRoutes } from "./routes/notifications.js";
import { gamberoRoutes } from "./routes/gambero.js";
import { missionsRoutes } from "./routes/missions.js";
import { osRoutes } from "./routes/os.js";
import { entrepeniourRoutes } from "./routes/entrepeniour.js";
import { globalNews23Routes } from "./routes/globalnews23.js";
import { aiAgentsRoutes } from "./routes/aiAgents.js";
import { aiHelpersRoutes } from "./routes/aiHelpers.js";
import { casynoRoutes } from "./routes/casyno.js";
import { bitchRoutes } from "./routes/bitch.js";
import { figaRoutes } from "./routes/figa.js";
import { stockAndTonicRoutes } from "./routes/stockAndTonic.js";
import { amarketRoutes } from "./routes/amarket.js";
import { deadDropDonutRoutes } from "./routes/deadDropDonut.js";
import { syndicateRoutes } from "./routes/syndicate.js";
import { companyChatRoutes } from "./routes/companyChat.js";
import { adminRoutes } from "./routes/admin.js";
import { mailRoutes } from "./routes/mail.js";
import { virusRoutes } from "./routes/virus.js";
import { antivirusRoutes } from "./routes/antivirus.js";
import { fakeNewserRoutes } from "./routes/fakenewser.js";
import { ensureNationPrefsSeeded } from "./economy/nationPrefs.js";
import { ensureGamberoSeeded } from "./gambero/service.js";
import { startSalaryTick } from "./worker/salaryTick.js";
import { startHackTick } from "./worker/hackTick.js";
import { startPlayerBotTick } from "./worker/playerBotTick.js";

async function main() {
  const app = Fastify({
    logger: config.nodeEnv !== "test",
    trustProxy: config.trustProxy,
  });

  await registerSecurityHeaders(app);

  await app.register(cors, {
    origin(origin, callback) {
      callback(null, isHttpOriginAllowed(origin, config.corsOrigins));
    },
    credentials: true,
  });

  await app.register(cookie, {
    secret: config.sessionSecret,
  });

  await registerWebSocket(app);

  await app.register(healthRoutes);
  await app.register(clockRoutes);
  await app.register(authRoutes);
  await app.register(workRoutes);
  await app.register(bankRoutes);
  await app.register(storeRoutes);
  await app.register(serverHubRoutes);
  await app.register(memoryRoutes);
  await app.register(marketRoutes);
  await app.register(userFacesRoutes);
  await app.register(h4ckRoutes);
  await app.register(notificationRoutes);
  await app.register(gamberoRoutes);
  await app.register(missionsRoutes);
  await app.register(osRoutes);
  await app.register(entrepeniourRoutes);
  await app.register(globalNews23Routes);
  await app.register(aiAgentsRoutes);
  await app.register(aiHelpersRoutes);
  await app.register(casynoRoutes);
  await app.register(bitchRoutes);
  await app.register(figaRoutes);
  await app.register(stockAndTonicRoutes);
  await app.register(amarketRoutes);
  await app.register(deadDropDonutRoutes);
  await app.register(syndicateRoutes);
  await app.register(companyChatRoutes);
  await app.register(adminRoutes);
  await app.register(mailRoutes);
  await app.register(virusRoutes);
  await app.register(antivirusRoutes);
  await app.register(fakeNewserRoutes);

  // Redis is optional-ready: warn but don't crash if unavailable in early bootstrap
  try {
    await connectRedis();
    app.log.info("Redis connected");
  } catch (err) {
    app.log.warn({ err }, "Redis not available yet — continuing (stub ready)");
  }

  // Fail fast if Postgres is down (authoritative world needs it)
  try {
    await pool.query("SELECT 1");
    app.log.info("Postgres connected");
  } catch (err) {
    app.log.error({ err }, "Postgres connection failed");
    throw err;
  }

  try {
    await ensureGamberoSeeded();
    app.log.info("Gambero NPC mailbox ready");
  } catch (err) {
    app.log.warn({ err }, "Gambero seed skipped — run migrations");
  }

  try {
    await ensureNationPrefsSeeded();
    const { syncNationRelationsFromPrefs } = await import(
      "./economy/nationRelations.js"
    );
    await syncNationRelationsFromPrefs();
    app.log.info("Nation product preferences seeded");
  } catch (err) {
    app.log.warn({ err }, "Nation prefs seed skipped — run migrations");
  }

  const salaryTimer = startSalaryTick(app.log);
  const hackTimer = startHackTick(app.log);
  const playerBotTimer = startPlayerBotTick(app.log);

  await app.listen({ port: config.port, host: "0.0.0.0" });
  app.log.info(`H4CK server listening on :${config.port}`);

  const shutdown = async () => {
    clearInterval(salaryTimer);
    clearInterval(hackTimer);
    clearInterval(playerBotTimer);
    await app.close();
    await pool.end();
    try {
      redis.disconnect();
    } catch {
      /* ignore */
    }
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
