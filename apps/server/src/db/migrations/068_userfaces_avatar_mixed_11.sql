-- Mixed gallery grows to 11 portraits (mixed-11). Keep prior avatar_id values.

ALTER TABLE userfaces_profiles
  DROP CONSTRAINT IF EXISTS userfaces_avatar_id_format;

ALTER TABLE userfaces_profiles
  ADD CONSTRAINT userfaces_avatar_id_format
  CHECK (
    avatar_id IS NULL
    OR avatar_id ~ '^(collectible|classic|hacker|office)-[0-9]{2}$'
    OR avatar_id ~ '^mixed-(0[1-9]|1[01])$'
  );
