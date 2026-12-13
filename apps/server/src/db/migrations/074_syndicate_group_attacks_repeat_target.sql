-- Allow multiple open group attacks on the same target within one syndicate.
-- Concurrent cap and one-attack-per-member stay enforced in app code.
DROP INDEX IF EXISTS syndicate_group_attacks_one_target_uidx;
