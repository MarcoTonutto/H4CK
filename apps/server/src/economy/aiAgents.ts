/**
 * AI Agents — paid Store app; up to AI_AGENT_MAX_OWNED bots;
 * prepaid parallel steal/scam runs. 1st agent free; n≥2 = 100k×10^(n−2).
 * Server-authoritative: 1 manual hack + 1 job per active agent.
 */
export {
  AI_AGENTS_UNLOCK_PRICE,
  activateAiAgent,
  buyAiAgent,
  getAiAgentsStatus,
  setAiAgentNotifications,
  stopAiAgent,
} from "./aiAgentsOwned.js";
export { dispatchAgentJob, tickAiAgents } from "./aiAgentsDispatch.js";
export {
  collectAiAgentTargetPool,
  pickScamTarget,
  pickWorldTarget,
  riskBandChanceRanges,
} from "./aiAgentsTargets.js";
