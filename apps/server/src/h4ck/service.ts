/** H4CK service public API — re-exports cohesive modules without changing call sites. */
export { listTargetsFor, searchTargetsFor } from "./targets.js";
export { getH4ckStatus } from "./status.js";
export { listH4ckHistory } from "./history.js";
export {
  startHack,
  cancelHack,
  completeDueJobsForAttacker,
  completeAllDueHackJobs,
  forceCompleteJob,
} from "./jobs.js";
export { buyParallelThreads } from "./parallelThreads.js";
export {
  sellPacketToNpc,
  sellSubjectQtyToNpc,
  sellNpcBatch,
} from "./sell.js";
export { attemptStartAi } from "./aiGate.js";
export { packetToView } from "./packets.js";
export {
  expireDueTemporaryEffects,
  listActiveTemporaryEffects,
  listAllActiveTemporaryEffectsGrouped,
  insertTemporaryEffect,
  cancelActiveTemporaryEffectsOfType,
  applyLoadedTemporaryEffects,
} from "./temporaryEffects.js";
