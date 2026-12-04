/**
 * AI Agents — paid Store app; unlimited bots (soft cap on purchase overflow);
 * prepaid parallel steal/scam runs. 1st agent free; n≥2 = 100k×10^(n−2).
 * Server-authoritative: 1 manual hack + 1 job per active agent.
 */
export {
  AI_AGENTS_UNLOCK_PRICE,
  activateAiAgent,
  buyAiAgent,
  getAiAgentsStatus,
  stopAiAgent,
} from "./aiAgentsOwned.js";
export { dispatchAgentJob, tickAiAgents } from "./aiAgentsDispatch.js";
export { riskBandChanceRanges } from "./aiAgentsTargets.js";
