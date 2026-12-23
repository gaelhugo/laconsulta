-- Images for news items, stored inline as base64 (uploads are resized client-side).
CREATE TABLE media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mime TEXT NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  data TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;

ALTER TABLE news ADD COLUMN image INTEGER REFERENCES media(id);
