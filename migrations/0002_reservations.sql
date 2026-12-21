-- All instants are Unix seconds. Local calendar fields stay in Europe/Zurich.
ALTER TABLE agenda ADD COLUMN first_name TEXT;
ALTER TABLE agenda ADD COLUMN last_name TEXT;
ALTER TABLE agenda ADD COLUMN email TEXT;
ALTER TABLE agenda ADD COLUMN phone TEXT;
ALTER TABLE agenda ADD COLUMN lang TEXT NOT NULL DEFAULT 'fr' CHECK(lang IN ('fr','de'));
ALTER TABLE agenda ADD COLUMN price_centimes INTEGER;
ALTER TABLE agenda ADD COLUMN starts_at INTEGER;
ALTER TABLE agenda ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE agenda ADD COLUMN attended INTEGER NOT NULL DEFAULT 0 CHECK(attended IN (0,1));

CREATE INDEX pending_expiry ON agenda(expires_at) WHERE status='pending';
CREATE INDEX upcoming ON agenda(starts_at) WHERE status='confirmed';

CREATE TABLE access_links (
  digest TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK(purpose IN ('login','session','confirm','manage')),
  admin TEXT,
  appointment INTEGER REFERENCES agenda(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
) STRICT;
CREATE INDEX link_expiry ON access_links(expires);

CREATE TABLE throttles (
  bucket TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires INTEGER NOT NULL
) STRICT;
CREATE INDEX throttle_expiry ON throttles(expires);

CREATE TABLE reviews (
  appointment INTEGER PRIMARY KEY REFERENCES agenda(id),
  alias TEXT NOT NULL,
  result INTEGER NOT NULL CHECK(result BETWEEN 1 AND 5),
  atmosphere INTEGER NOT NULL CHECK(atmosphere BETWEEN 1 AND 5),
  welcome INTEGER NOT NULL CHECK(welcome BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  published INTEGER NOT NULL DEFAULT 0 CHECK(published IN (0,1)),
  reply TEXT NOT NULL DEFAULT ''
) STRICT;

-- Jobs contain no addresses or bearer links. Each reschedule invalidates old jobs.
CREATE TABLE outbox (
  id INTEGER PRIMARY KEY,
  appointment INTEGER NOT NULL REFERENCES agenda(id),
  version INTEGER NOT NULL,
  event TEXT NOT NULL,
  due INTEGER NOT NULL,
  until_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  UNIQUE(appointment,version,event)
) STRICT;
CREATE INDEX outbox_due ON outbox(due);

CREATE TRIGGER on_request AFTER INSERT ON agenda
WHEN NEW.kind='booking' AND NEW.status='pending'
BEGIN
  INSERT INTO outbox(appointment,version,event,due,until_at)
    VALUES(NEW.id,NEW.version,'verify',unixepoch(),NEW.expires_at);
END;

CREATE TRIGGER after_booking_change AFTER UPDATE OF version ON agenda
WHEN NEW.kind='booking' AND NEW.version <> OLD.version
BEGIN
  DELETE FROM outbox WHERE appointment=NEW.id;
  INSERT INTO outbox(appointment,version,event,due,until_at)
    SELECT NEW.id,NEW.version,
      CASE WHEN NEW.status='cancelled' THEN 'cancel'
           WHEN OLD.status='pending' THEN 'confirm' ELSE 'move' END,
      unixepoch(),unixepoch()+86400
    WHERE NEW.attended=0 AND (OLD.status='confirmed' OR NEW.status='confirmed');
  INSERT INTO outbox(appointment,version,event,due,until_at)
    SELECT NEW.id,NEW.version,'notify',unixepoch(),unixepoch()+86400
    WHERE NEW.attended=0 AND (OLD.status='confirmed' OR NEW.status='confirmed');
  INSERT INTO outbox(appointment,version,event,due,until_at)
    SELECT NEW.id,NEW.version,'48h',NEW.starts_at-172800,NEW.starts_at-86400
    WHERE NEW.status='confirmed' AND NEW.starts_at > unixepoch()+172800;
  INSERT INTO outbox(appointment,version,event,due,until_at)
    SELECT NEW.id,NEW.version,'24h',NEW.starts_at-86400,NEW.starts_at
    WHERE NEW.status='confirmed' AND NEW.starts_at > unixepoch()+86400;
  INSERT INTO outbox(appointment,version,event,due,until_at)
    SELECT NEW.id,NEW.version,'review',unixepoch(),unixepoch()+604800
    WHERE NEW.attended=1;
END;
