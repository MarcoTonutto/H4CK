-- Restore AI agent slot upper bound (design roster max = 10; floor 1 remains).

ALTER TABLE ai_agents
  DROP CONSTRAINT IF EXISTS ai_agents_slot_index_check;

ALTER TABLE ai_agents
  ADD CONSTRAINT ai_agents_slot_index_check
  CHECK (slot_index >= 1 AND slot_index <= 10);
