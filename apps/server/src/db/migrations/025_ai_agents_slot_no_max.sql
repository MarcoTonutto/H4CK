-- Drop AI agent slot upper bound (no design roster max; floor 1 remains).
-- Purchase cost soft-refuses only when the price exceeds Number.MAX_SAFE_INTEGER.

ALTER TABLE ai_agents
  DROP CONSTRAINT IF EXISTS ai_agents_slot_index_check;

ALTER TABLE ai_agents
  ADD CONSTRAINT ai_agents_slot_index_check
  CHECK (slot_index >= 1);
