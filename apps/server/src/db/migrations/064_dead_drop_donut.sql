-- Dead Drop Donut: permanent Interception mitigation levels per account.
-- Effects stay active after uninstall; buying more levels requires the app.
-- Cost curve and keep-factor live in packages/shared (dead-drop-donut.ts).

ALTER TABLE player_state
  ADD COLUMN IF NOT EXISTS dead_drop_quiet_keys_level INT NOT NULL DEFAULT 0
    CHECK (
      dead_drop_quiet_keys_level >= 0
      AND dead_drop_quiet_keys_level <= 5
    ),
  ADD COLUMN IF NOT EXISTS dead_drop_bot_blanket_level INT NOT NULL DEFAULT 0
    CHECK (
      dead_drop_bot_blanket_level >= 0
      AND dead_drop_bot_blanket_level <= 5
    ),
  ADD COLUMN IF NOT EXISTS dead_drop_quick_cool_level INT NOT NULL DEFAULT 0
    CHECK (
      dead_drop_quick_cool_level >= 0
      AND dead_drop_quick_cool_level <= 5
    ),
  ADD COLUMN IF NOT EXISTS dead_drop_soft_restart_level INT NOT NULL DEFAULT 0
    CHECK (
      dead_drop_soft_restart_level >= 0
      AND dead_drop_soft_restart_level <= 5
    );
