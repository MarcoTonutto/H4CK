/**
 * DataCrawlers: paid Store app; up to AI_AGENT_MAX_OWNED crawlers;
 * prepaid parallel easy Steal runs. 1st crawler free; n≥2 = 100k×3^(n−2).
 * Server-authoritative: 1 manual hack + 1 job per active crawler.
 */
export {
  AI_AGENTS_UNLOCK_PRICE,
  activateAiAgent,
  buyAiAgent,
  getAiAgentsStatus,
  setAiAgentNotifications,
  stopAiAgent,
  upgradeAiAgentDataYield,
} from "./aiAgentsOwned.js";
export { dispatchAgentJob, tickAiAgents } from "./aiAgentsDispatch.js";
export {
  collectAiAgentTargetPool,
  pickScamTarget,
  pickWorldTarget,
  riskBandChanceRanges,
} from "./aiAgentsTargets.js";
