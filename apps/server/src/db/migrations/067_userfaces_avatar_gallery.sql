-- UserFaces free avatar gallery pick (stored id; assets under /avatars/gallery).

ALTER TABLE userfaces_profiles
  ADD COLUMN IF NOT EXISTS avatar_id TEXT;

ALTER TABLE userfaces_profiles
  DROP CONSTRAINT IF EXISTS userfaces_avatar_id_format;

ALTER TABLE userfaces_profiles
  ADD CONSTRAINT userfaces_avatar_id_format
  CHECK (
    avatar_id IS NULL
    OR avatar_id ~ '^(collectible|classic|hacker|office|mixed)-[0-9]{2}$'
  );
