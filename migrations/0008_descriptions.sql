-- Only fill missing translations on the original six services.
UPDATE services SET
  details_fr = CASE WHEN trim(details_fr) = '' THEN
    'Je pratique des pressions lentes et régulières, accompagnées d’une musique que j’ai conçue pour ce soin. Les vibrations se diffusent sous ton corps au rythme du massage. La séance associe hypnose corporelle et soin énergétique.'
    ELSE details_fr END,
  details_de = CASE WHEN trim(details_de) = '' THEN
    'Ich arbeite mit langsamen, gleichmässigen Druckbewegungen. Die Musik, die ich für diese Behandlung entwickelt habe, ist im Rhythmus der Massage als Vibration unter deinem Körper spürbar. Die Sitzung verbindet Körperhypnose und Energiearbeit.'
    ELSE details_de END
WHERE slug = 'bodhypnosis';

UPDATE services SET
  details_fr = CASE WHEN trim(details_fr) = '' THEN
    'Installe-toi chez toi, au calme, assis·e ou allongé·e. Je réalise le soin à distance en deux temps : nettoyage énergétique, puis équilibrage et ancrage. Garde quelques minutes pour toi après la séance. Je t’enverrai un message vocal sur WhatsApp.'
    ELSE details_fr END,
  details_de = CASE WHEN trim(details_de) = '' THEN
    'Mach es dir zu Hause an einem ruhigen Ort im Sitzen oder Liegen bequem. Auf die energetische Reinigung folgen Ausgleich und Erdung. Nimm dir danach noch ein paar Minuten für dich. Ich schicke dir eine Sprachnachricht per WhatsApp.'
    ELSE details_de END
WHERE slug = 'lune-claire';

UPDATE services SET
  details_fr = CASE WHEN trim(details_fr) = '' THEN
    'Une relation est terminée, mais tu sens qu’elle occupe encore beaucoup de place ? Ce soin énergétique est un temps pour reconnaître les liens qui te rattachent à ton ex et t’en détacher à ton rythme.'
    ELSE details_fr END,
  details_de = CASE WHEN trim(details_de) = '' THEN
    'Eine Beziehung ist vorbei, nimmt aber noch viel Raum in deinem Leben ein? Diese Energiearbeit gibt dir Zeit, die Bindungen an deine frühere Beziehung wahrzunehmen und dich in deinem eigenen Tempo davon zu lösen.'
    ELSE details_de END
WHERE slug = 'coupe';

UPDATE services SET
  details_fr = CASE WHEN trim(details_fr) = '' THEN
    'Un massage à l’huile douce, sans enchaînement imposé. Je laisse mes gestes et le rythme du massage s’adapter à tes sensations du moment.'
    ELSE details_fr END,
  details_de = CASE WHEN trim(details_de) = '' THEN
    'Eine Massage mit sanftem Öl, ohne festen Ablauf. Meine Bewegungen und das Tempo der Massage richten sich danach, was sich für dich in diesem Moment gut anfühlt.'
    ELSE details_de END
WHERE slug = 'massage-intuitif';

UPDATE services SET
  details_fr = CASE WHEN trim(details_fr) = '' THEN
    'Après un temps d’échange, je te masse avec des pierres naturelles. On commence par la sélénite, puis on passe au quartz rose et au cristal de roche. En fin de séance, on prend un moment pour parler de ton ressenti.'
    ELSE details_fr END,
  details_de = CASE WHEN trim(details_de) = '' THEN
    'Nach einem ersten Gespräch massiere ich dich mit Natursteinen. Wir beginnen mit Selenit, danach folgen Rosenquarz und Bergkristall. Zum Abschluss nehmen wir uns Zeit, über deine Eindrücke zu sprechen.'
    ELSE details_de END
WHERE slug = 'pierres';

UPDATE services SET
  details_fr = CASE WHEN trim(details_fr) = '' THEN
    'Tu n’as pas besoin de raconter ce que tu as vécu. Je t’accueille sans jugement, dans le respect de tes limites, de ton consentement et de ton rythme. Ce soin ne remplace pas un accompagnement médical, psychologique ou psychothérapeutique.'
    ELSE details_fr END,
  details_de = CASE WHEN trim(details_de) = '' THEN
    'Du musst nicht erzählen, was du erlebt hast. Du bestimmst das Tempo und entscheidest, was für dich in Ordnung ist. Ich respektiere deine Grenzen. Diese Behandlung ersetzt keine medizinische, psychologische oder psychotherapeutische Begleitung.'
    ELSE details_de END
WHERE slug = 'soin-energetique';
