-- Editable public settings (donation IBAN and future keys), managed from the admin.
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
) STRICT;
INSERT INTO settings VALUES('donation_iban','');
INSERT INTO settings VALUES('donation_text_fr','');
INSERT INTO settings VALUES('donation_text_de','');
