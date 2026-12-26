-- Rename the legacy external-agenda kind and review source to neutral names.
PRAGMA foreign_keys = OFF;
PRAGMA defer_foreign_keys = ON;

DROP TRIGGER manual_created;
DROP TRIGGER manual_changed;
DROP VIEW agenda_conflicts;
DROP VIEW active_agenda;

CREATE TABLE agenda_new (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('block', 'manual', 'booking')),
  first_day TEXT NOT NULL CHECK (date(first_day, '+0 days') IS first_day),
  last_day TEXT NOT NULL CHECK (date(last_day, '+0 days') IS last_day AND last_day >= first_day),
  start_min INTEGER NOT NULL CHECK (start_min >= 0),
  end_min INTEGER NOT NULL CHECK (end_min > start_min AND end_min <= 1440),
  service_id INTEGER REFERENCES services(id),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'pending', 'cancelled')),
  expires_at INTEGER, first_name TEXT, last_name TEXT, email TEXT, phone TEXT, lang TEXT NOT NULL DEFAULT 'fr' CHECK(lang IN ('fr','de')), price_centimes INTEGER, starts_at INTEGER, version INTEGER NOT NULL DEFAULT 0, attended INTEGER NOT NULL DEFAULT 0 CHECK(attended IN (0,1)),
  CHECK (kind = 'block' OR first_day = last_day),
  CHECK (kind <> 'booking' OR (service_id IS NOT NULL AND start_min % 15 = 0)),
  CHECK (status <> 'pending' OR (kind = 'booking' AND expires_at IS NOT NULL))
) STRICT;

INSERT INTO agenda_new
  SELECT id, CASE WHEN kind='salonkee' THEN 'manual' ELSE kind END, first_day, last_day,
    start_min, end_min, service_id, status, expires_at, first_name, last_name, email, phone,
    lang, price_centimes, starts_at, version, attended FROM agenda;

DROP TABLE agenda;
ALTER TABLE agenda_new RENAME TO agenda;

CREATE INDEX agenda_dates ON agenda(last_day, first_day);
CREATE INDEX pending_expiry ON agenda(expires_at) WHERE status='pending';
CREATE INDEX upcoming ON agenda(starts_at) WHERE status='confirmed';

CREATE VIEW active_agenda AS
  SELECT * FROM agenda WHERE status = 'confirmed'
    OR (status = 'pending' AND expires_at > unixepoch());

CREATE VIEW agenda_conflicts AS
  SELECT a.id FROM active_agenda a JOIN active_agenda b
    ON a.id <> b.id AND a.first_day <= b.last_day AND a.last_day >= b.first_day
    AND a.start_min < b.end_min + CASE WHEN 'block' IN (a.kind,b.kind) THEN 0 ELSE 30 END
    AND b.start_min < a.end_min + CASE WHEN 'block' IN (a.kind,b.kind) THEN 0 ELSE 30 END;

CREATE TRIGGER check_new_slot AFTER INSERT ON agenda
WHEN EXISTS (SELECT 1 FROM agenda_conflicts WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'slot_conflict');
END;

CREATE TRIGGER check_changed_slot AFTER UPDATE ON agenda
WHEN EXISTS (SELECT 1 FROM agenda_conflicts WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'slot_conflict');
END;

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
    SELECT NEW.id,NEW.version,'24h',NEW.starts_at-86400,NEW.starts_at
    WHERE NEW.status='confirmed' AND NEW.starts_at > unixepoch()+86400;
  INSERT INTO outbox(appointment,version,event,due,until_at)
    SELECT NEW.id,NEW.version,'review',unixepoch(),unixepoch()+604800
    WHERE NEW.attended=1;
END;

CREATE TRIGGER manual_created AFTER INSERT ON agenda
WHEN NEW.kind='manual' AND NEW.status='confirmed' AND NEW.email IS NOT NULL
BEGIN
  INSERT INTO outbox(appointment,version,event,due,until_at)
    VALUES(NEW.id,NEW.version,'confirm',unixepoch(),unixepoch()+86400);
  INSERT INTO outbox(appointment,version,event,due,until_at)
    SELECT NEW.id,NEW.version,'24h',NEW.starts_at-86400,NEW.starts_at
    WHERE NEW.starts_at > unixepoch()+86400;
END;

CREATE TRIGGER manual_changed AFTER UPDATE OF version ON agenda
WHEN NEW.kind='manual' AND NEW.version <> OLD.version
BEGIN
  -- Keep pending deliveries on a name or language correction without sending again.
  UPDATE outbox SET version=NEW.version WHERE appointment=NEW.id
    AND NEW.email IS OLD.email AND NEW.starts_at IS OLD.starts_at AND NEW.end_min=OLD.end_min
    AND NEW.status=OLD.status AND NEW.attended=OLD.attended;
  DELETE FROM outbox WHERE appointment=NEW.id AND version<>NEW.version;
  INSERT INTO outbox(appointment,version,event,due,until_at)
    SELECT NEW.id,NEW.version,
      CASE WHEN NEW.attended=1 THEN 'review'
           WHEN NEW.status='cancelled' THEN 'cancel'
           WHEN NEW.email IS NOT OLD.email THEN 'confirm' ELSE 'move' END,
      unixepoch(),unixepoch()+CASE WHEN NEW.attended=1 THEN 604800 ELSE 86400 END
    WHERE NEW.email IS NOT NULL AND (NEW.attended<>OLD.attended OR NEW.status<>OLD.status
      OR NEW.email IS NOT OLD.email OR NEW.starts_at IS NOT OLD.starts_at OR NEW.end_min<>OLD.end_min);
  INSERT INTO outbox(appointment,version,event,due,until_at)
    SELECT NEW.id,NEW.version,'24h',NEW.starts_at-86400,NEW.starts_at
    WHERE NEW.email IS NOT NULL AND NEW.status='confirmed' AND NEW.attended=0
      AND NEW.starts_at > unixepoch()+86400
      AND (NEW.email IS NOT OLD.email OR NEW.starts_at IS NOT OLD.starts_at OR NEW.end_min<>OLD.end_min);
END;

UPDATE reviews SET source='import' WHERE source='salonkee';

PRAGMA defer_foreign_keys = OFF;
PRAGMA foreign_keys = ON;
