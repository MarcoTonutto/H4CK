import type { FastifyInstance } from "fastify";
import { getGlobalClock } from "../clock.js";

export async function clockRoutes(app: FastifyInstance) {
  app.get("/api/clock", async () => getGlobalClock());
}
