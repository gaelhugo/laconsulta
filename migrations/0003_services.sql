ALTER TABLE services ADD COLUMN title_fr TEXT NOT NULL DEFAULT '';
ALTER TABLE services ADD COLUMN title_de TEXT NOT NULL DEFAULT '';
ALTER TABLE services ADD COLUMN details_fr TEXT NOT NULL DEFAULT '';
ALTER TABLE services ADD COLUMN details_de TEXT NOT NULL DEFAULT '';
ALTER TABLE services ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE services ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
ALTER TABLE services ADD COLUMN photo INTEGER NOT NULL DEFAULT -1;

UPDATE services SET position = id * 10;

UPDATE services SET title_fr = 'Bodhypnosis 3D music & soin énergétique',
  title_de = 'Bodhypnosis mit 3D-Musik & Energiearbeit', photo = 1 WHERE id = 1;
UPDATE services SET title_fr = 'Soin à distance « Lune Claire »',
  title_de = 'Fernbehandlung « Lune Claire »', photo = 4 WHERE id = 2;
UPDATE services SET title_fr = 'Soin de coupe',
  title_de = 'Behandlung « Soin de coupe »', photo = 2 WHERE id = 3;
UPDATE services SET title_fr = 'Massage intuitif à l''huile douce',
  title_de = 'Intuitive Massage mit sanftem Öl', photo = 3 WHERE id = 4;
UPDATE services SET title_fr = 'Massage aux pierres Étincelle Cristalline',
  title_de = 'Steinmassage « Étincelle Cristalline »', photo = 0 WHERE id = 5;
UPDATE services SET title_fr = 'Soin énergétique pour les personnes victimes de violences sexistes et sexuelles',
  title_de = 'Energiearbeit für Betroffene von sexistischer und sexualisierter Gewalt', photo = 6 WHERE id = 6;
