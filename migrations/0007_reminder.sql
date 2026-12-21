-- Single reminder: keep only the 24h mail, drop the 48h one.
DELETE FROM outbox WHERE event='48h';
DROP TRIGGER after_booking_change;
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
