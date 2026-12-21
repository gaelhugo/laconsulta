-- Reviews gain their own id so imported reviews (e.g. Salonkee) need no appointment.
CREATE TABLE reviews_new (
  id INTEGER PRIMARY KEY,
  appointment INTEGER UNIQUE REFERENCES agenda(id),
  alias TEXT NOT NULL,
  result INTEGER NOT NULL CHECK(result BETWEEN 1 AND 5),
  atmosphere INTEGER NOT NULL CHECK(atmosphere BETWEEN 1 AND 5),
  welcome INTEGER NOT NULL CHECK(welcome BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  published INTEGER NOT NULL DEFAULT 0 CHECK(published IN (0,1)),
  reply TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT ''
) STRICT;
INSERT INTO reviews_new(appointment,alias,result,atmosphere,welcome,comment,created,published,reply)
  SELECT appointment,alias,result,atmosphere,welcome,comment,created,published,reply FROM reviews;
DROP TABLE reviews;
ALTER TABLE reviews_new RENAME TO reviews;

-- 42 verified reviews imported from salonkee.ch/salon/bodhypnosis-lp (public there already).
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Dora',5,5,5,'Je recommande à 100%',1797591600,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Nathalie',5,5,5,'J’ai été très bien accueillie et j’ai passé un très bon moment. J’ai ressenti une grande détente après, une sensation légère. J’y retournerai c’est sûr!',1795172400,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Coline',5,5,5,'',1795172400,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Fanny',5,5,5,'Un moment parfait en tout point comme d’habitude ! Merci 🙏🏻
Julie est l’amour incarné et on le ressent direct à peine entrée dans son univers.
Écoute, bienveillance, douceur, amour et protection sont les mots qui me viennent à l’esprit 
Pour celles et ceux qui n’ont pas encore sauté le pas… lâchez-vous',1788170400,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Johanne',5,5,5,'Super soin et moment passé ensemble 💫 merci encore!',1781690400,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Ana',5,5,5,'Un moment suspendu hors du temps, une séance qui m''a permis d''apprécier le moment présent. Merci pour ton amour Julie 🩷',1776506400,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Anaïs',5,5,5,'Quelle séance! Merci infiniment Julie pour cet accueil, ta douceur, ta bienveillance et ton écoute. Un moment suspendu, un joli cadeau à s''offrir! Merci pour ta magie ! ♥',1775469600,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Joelle',5,5,5,'Découverte de bodhypnosis en vrai, après avoir vu une émission sur ABC talk, c’est extraordinaire, décollage 🚀 garanti tu te trouves dans une autre dimension, le seul point négatif c’est qu’au bout de 60minutes ça s’arrête. Un grand merci pour ce moment de bonheur 🥹',1773486000,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Caroline',5,5,5,'Un moment bouleversant pour le corps et l’esprit. Accueillie avec générosité et bienveillance. Une vague d’amour et des messages qui résonnent fort.',1773399600,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Gilberto',5,5,5,'J’ai bien aimé la séance,',1772276400,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Sandra',5,5,5,'Je recommande vivement ce soin la personne qui le donne est vraiment lumineuse bienvaillante c est un moment juste magique hors du temps Allez y vous ne serez pas déçu 🤗 MERCI JULIE',1770894000,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Anh Thu',5,5,5,'Merci La Patronne pour ce soin !! C’était ma 1ère expérience de massage Reiki et j’en suis ressortie légère, apaisée mais surtout avec des réponses à des questions que je n’avais même pas posées. Pendant le massage, j’avais l’impression de flotter, une sensation incroyable que je recommande vivement !',1770807600,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Fanny',5,5,5,'Une merveille ! Soin  incroyable comme d’habitude, dans l’amour, la douceur et la confiance
Merci Ju 🤍',1769598000,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Chris',5,5,5,'Moment suspendu! Reconnexion à moi même! Merci infiniment pour ce moment dans une bulle de bienveillance et de bien être! Je recommande fortement!!!! Et je reviendrais très vite ! Chris',1761562800,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Constance',5,5,5,'Lieu, personne, soin… Tout à recommander.',1761562800,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Lilou',5,5,5,'Toujours un bain de douceur, d’amour et de lumière chez Bodhypnosis, je recommande sans modération 🤍🙏🏼✨',1761127200,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Daniela',5,5,5,'J’ai vécu une expérience incroyablement relaxante et positive chez La Consulta Bodhypnosis. C’est un lieu idéal pour se reconnecter à soi-même, un vrai moment de bien-être, de douceur et d’amour de soi. On en ressort apaisé(e), recentré(e) et plein(e) d’énergie positive.
Je recommande cet endroit à 100 % — un vrai cadeau à s’offrir pour prendre soin de soi ! 🌿✨',1761127200,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'David',5,5,5,'Super moment passé! Je me suis senti très a l aise et détendu',1758794400,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Hélène',5,5,5,'Repartie allégée et optimiste après un soin de coupe... Merci Julie , soleil bienveillant, chaleureuse  et empathique... ✨️✨️✨️✨️✨️',1757584800,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Steven',5,5,5,'Julie, avec son amour inconditionnel, ouvre en douceur des portes parfois restées trop longtemps fermées. Elle nous aide à mieux vivre et à mieux nous connaître. Un échange magnifique, rempli de lumière. Je recommande vivement:) merci🙏',1755770400,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Carmen',5,5,5,'Merci 🙏 beaucoup pour ce bon moment de détente et partage🫶c’était exceptionnel 💕',1753178400,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Pierre-Antoine',5,5,5,'Venu en pure découverte, j''ai été accueilli par une personne très bienveillante. on a déterminé les intentions, et là ou j''avais "mal".
J''ai passé par la suite un très moment, en stase, totale décroche. 
Recommandé.',1747908000,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Tania',5,5,5,'Julie a des mains magiques! J’ai adoré!!',1741777200,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Julie',5,5,5,'Merci encore Julie pour ce soin dont j’avais tant besoin, pour ton écoute et ta douceur ressourçante.',1741690800,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Alissia',5,5,5,'Vraiment super! Je me sens super bien',1739444400,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Caroline',5,5,5,'Il y a quelque chose de magique dans les séances avec Julie, une deuxième dimension au bien-être mental. 
Grâce à ses pratiques bienveillantes, elle allège la tête, apaise le cœur, et, presque comme par enchantement, une douce sensation de tendresse et d’amour vous enveloppe. Et pourtant, même si elle ne vous touche presque pas physiquement, on a l’impression d’être serré dans des bras réconfortants, comblant ce vide de solitude qu’on peut parfois ressentir.

Pour moi, chaque séance est un véritable réalignement, mais aussi une source de réconfort un peu comme si j’avais reçu un gros câlin. 
Et ça, c’est la cerise sur le joli gâteau que Julie nous offre. Merci 💜',1738321200,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Natacha',5,5,5,'Julie est amour et transmet toute sa douceur et bienveillance dans ses merveilleux soins.',1736506800,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'wannis',5,5,5,'Je suis arrivé et j''ai pu directement me sentir à l''aise grâce à l''accueil de La Patronne. Tout m''a été expliqué, puis le soin de bodyhypnose s''est déroulé comme elle me l''avait expliqué. Après un échange sur ce qui a été ressenti, je dois avouer que je me suis senti très apaisé et bien dans mon corps, dans tout ce que j''incarne.

Merci beaucoup pour ce moment privilégié et précieux !',1736420400,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Isabelle',5,5,5,'Très belle expérience. Je recommande sans réserve.',1734433200,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Chloé',5,5,5,'Julie, t''es l''incarnation de l''amour ❤️ Merci infiniment pour ce soin! Alleeeeez la voir!!!',1726135200,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Bélinda',5,5,5,'Merveilleuse expérience pleine de douceur, partage et sagesse. Je recommande vivement!',1721210400,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Soraya',5,5,5,'Bonjour

Très belle rencontre avec Julie. Énormément de bienveillance et un soin plein d’amour inconditionnel. Le soin m’a apaisé et m’a amené plus de légèreté dans mon corps et dans ma tête.  À refaire bientôt. Merci Julie 🌷
Soraya',1719482400,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Kristoo',5,5,5,'Julie💚je n ai pas les mots pour te remercier pour ton soin c est juste waouh...je me sens en pleine forme bcp plus légère 
Vraiment incroyable gratitude tu m as touché au profond de mon être...je me réjouis de la prochaine séance 
Avec tout mon amour Kristoo 🥰😍',1717149600,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Stéphanie',5,5,5,'C’était un moment intense et incroyable. Julie m’a bien accompagnée et est tellement bienveillante. Je ne peux que recommander de prendre rendez-vous avec elle.',1716544800,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Isabelle',5,5,5,'Juste parfait 🤩 l accueil et la présence de Julie, le soin, tout est bien!',1713780000,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Magali',5,5,5,'Belle rencontre et échange fructueux!',1706698800,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Celine',5,5,5,'Un moment hors du temps qui fait du bien 🤍',1705402800,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Pascale',5,5,5,'Merci Julie pour ce moment incroyable mais aussi pour ton écoute et ta bienveillance.  Le temps est passé si vite,  trop vite. Au plaisir de te revoir très prochainement.',1705230000,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Mélane',5,5,5,'Une belle découverte du bodhypnosis et une merveilleuse rencontre avec Julie 💜',1703070000,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Joëlle',5,5,5,'Julie est une personne solaire et si bienveillante. Durant le soin on est transporté dans un état méditatif, elle m‘a aidé à faire circuler l’énergie jusqu‘en bas, à m’ancrer, moi qui stocke beaucoup dans la tête. Le Reiki à la fin m‘a donné de l’énergie. Je suis ressortie au début toute chill mais le soir j‘ai eu un regain d’énergie. J‘ai beaucoup aimé l‘échange après le soin. Elle prend le temps et ça c‘est si précieux. C‘était un plaisir et un réel cadeau fait à moi-même.',1702638000,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Laurent',5,5,5,'Merci à Julie pour ce soin qui m''a fait beaucoup de bien, elle m''a donné du courage pour m''ouvrir aux autres et au monde.',1702465200,1,'','salonkee');
INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment,created,published,reply,source) VALUES(NULL,'Anita',4,4,4,'J''ai vécu un bon temps de relaxation intense.
J''ai apprécié la musique et le chant doux de thérapeute ainsi que les tapotements.',1789293600,1,'','salonkee');
