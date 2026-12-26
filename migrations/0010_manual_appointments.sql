-- Manual appointments receive the same confirmation, reminder and review emails as bookings.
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
