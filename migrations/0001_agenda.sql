CREATE TABLE services (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  duration INTEGER NOT NULL CHECK (duration > 0 AND duration <= 1440),
  price_centimes INTEGER NOT NULL CHECK (price_centimes >= 0)
) STRICT;

INSERT INTO services VALUES
  (1, 'bodhypnosis', 60, 12000),
  (2, 'lune-claire', 60, 12000),
  (3, 'coupe', 50, 12000),
  (4, 'massage-intuitif', 40, 12000),
  (5, 'pierres', 60, 12000),
  (6, 'soin-energetique', 70, 12000);

-- Week starts on Sunday (0). Times are minutes after midnight in Europe/Zurich.
CREATE TABLE opening_hours (
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_min INTEGER NOT NULL CHECK (start_min >= 0 AND start_min % 15 = 0),
  end_min INTEGER NOT NULL CHECK (end_min > start_min AND end_min <= 1440),
  PRIMARY KEY (weekday, start_min)
) STRICT;

INSERT INTO opening_hours VALUES
  (2, 480, 705), (2, 810, 960), (3, 420, 1200), (5, 600, 1020), (6, 480, 1020);

CREATE TABLE agenda (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('block', 'salonkee', 'booking')),
  first_day TEXT NOT NULL CHECK (date(first_day, '+0 days') IS first_day),
  last_day TEXT NOT NULL CHECK (date(last_day, '+0 days') IS last_day AND last_day >= first_day),
  start_min INTEGER NOT NULL CHECK (start_min >= 0),
  end_min INTEGER NOT NULL CHECK (end_min > start_min AND end_min <= 1440),
  service_id INTEGER REFERENCES services(id),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'pending', 'cancelled')),
  expires_at INTEGER,
  CHECK (kind = 'block' OR first_day = last_day),
  CHECK (kind <> 'booking' OR (service_id IS NOT NULL AND start_min % 15 = 0)),
  CHECK (status <> 'pending' OR (kind = 'booking' AND expires_at IS NOT NULL))
) STRICT;

CREATE INDEX agenda_dates ON agenda(last_day, first_day);

CREATE VIEW active_agenda AS
  SELECT * FROM agenda WHERE status = 'confirmed'
    OR (status = 'pending' AND expires_at > unixepoch());

-- Check the final state inside the write, not just when showing available slots.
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
