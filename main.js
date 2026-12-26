import '@fontsource-variable/dm-sans'
import './style.css'
import room from './home.webp'
import story from './description.fr.txt?raw'
import { hours, clock, durations } from './schedule.js'
import { setupBooking } from './booking.js'

const params = new URLSearchParams(location.search)
const pathDe = location.pathname === '/de' || location.pathname.startsWith('/de/')
const de = params.get('lang') === 'de' || (params.get('lang') !== 'fr' && pathDe)
const t = (fr, german) => de ? german : fr
document.documentElement.lang = t('fr', 'de')
const seo = {
  title: t('La Consulta · Bodhypnosis®, massage & soins énergétiques à Fribourg',
    'La Consulta · Bodhypnosis®, Massage & Energiearbeit in Freiburg (CH)'),
  description: t('Bodhypnosis® (Jean Labbé) à Fribourg, massages holistiques, soins énergétiques & le secret. Seule praticienne Bodhypnosis à Fribourg. Réserve en ligne.',
    'Bodhypnosis® in Freiburg (Schweiz), ganzheitliche & therapeutische Massagen, Energiearbeit & «le secret». Einzige Praktikerin in Freiburg. Online buchen.'),
  url: `https://laconsulta.ch/${de ? 'de/' : ''}`
}
document.title = seo.title
document.querySelector('meta[name=description]').content = seo.description
document.querySelector('link[rel=canonical]').href = seo.url
document.querySelector('meta[property="og:title"]').content = seo.title
document.querySelector('meta[property="og:description"]').content = seo.description
document.querySelector('meta[property="og:url"]').content = seo.url
document.querySelector('meta[name="twitter:title"]').content = seo.title
document.querySelector('meta[name="twitter:description"]').content = seo.description
const phone = '+41791030284'
const services = [
  t('Bodhypnosis 3D music & soin énergétique', 'Bodhypnosis mit 3D-Musik & Energiearbeit'),
  t('Soin à distance « Lune Claire »', 'Fernbehandlung « Lune Claire »'),
  t('Soin de coupe', 'Behandlung « Soin de coupe »'),
  t('Massage intuitif à l’huile douce', 'Intuitive Massage mit sanftem Öl'),
  t('Massage aux pierres Étincelle Cristalline', 'Steinmassage « Étincelle Cristalline »'),
  t('Soin énergétique pour les personnes victimes de violences sexistes et sexuelles',
    'Energiearbeit für Betroffene von sexistischer und sexualisierter Gewalt')
]
const weekdays = t('Dimanche Lundi Mardi Mercredi Jeudi Vendredi Samedi',
  'Sonntag Montag Dienstag Mittwoch Donnerstag Freitag Samstag').split(' ')
const photos = [room, ...[3, 4, 5, 2, 1, 6].map(i => `./photos/${i}.webp`)]
const labels = [
  t('Le cabinet La Consulta à Fribourg', 'Die Praxis La Consulta in Freiburg'), 'Bodhypnosis® — méthode de Jean Labbé',
  t('Massage des mains', 'Handmassage'),
  t('Soin énergétique', 'Energiearbeit'), t('Le cabinet le soir', 'Die Praxis am Abend'),
  t('Julie Hugo, praticienne en soins énergétiques', 'Julie Hugo, Energiearbeit-Therapeutin'), 'Bodhypnosis® Fribourg'
]
const guides = [
  {
    href: t('/bodhypnosis-fribourg/', '/de/bodhypnosis-freiburg/'),
    title: t('Bodhypnosis® à Fribourg', 'Bodhypnosis® in Freiburg (CH)'),
    desc: t('La méthode d’hypnose corporelle de Jean Labbé avec musique 3D vibratoire — unique cabinet certifié à Fribourg.',
      'Die Körperhypnose-Methode nach Jean Labbé mit 3D-Musik — einzige zertifizierte Praxis in Freiburg (Schweiz).')
  },
  {
    href: t('/massage-therapeutique-fribourg/', '/de/therapeutische-massage-freiburg/'),
    title: t('Massage thérapeutique & holistique', 'Therapeutische & ganzheitliche Massage'),
    desc: t('Massage intuitif à l’huile douce, massage aux pierres et approche corporelle pour libérer stress et tensions à Fribourg.',
      'Intuitive Massage mit sanftem Öl, Steinmassage und Körperarbeit zum Lösen von Stress und Verspannungen in Freiburg.')
  },
  {
    href: t('/soins-energetiques-fribourg/', '/de/energiearbeit-freiburg/'),
    title: t('Soins énergétiques & « le secret »', 'Energiearbeit & «le secret»'),
    desc: t('Pratique gratuite du secret, soin à distance « Lune Claire » dans toute la Suisse, soin de coupe et accueil dédié VSS.',
      'Kostenlose Tradition des «Secret», Fernbehandlung «Lune Claire» schweizweit, Soin de coupe und geschützte Begleitung.')
  }
]
const book = t('Prendre rendez-vous', 'Termin buchen')
const care = t('Les soins', 'Behandlungen')
const about = t('Le cabinet', 'Praxis')
const info = t('Infos pratiques', 'Kontakt')
const star = '<span class="star" aria-hidden="true">✦</span>'
const reviews = (n = 0) => n ? t(`${n} avis vérifié${n > 1 ? 's' : ''}`,
  `${n} verifizierte Bewertung${n > 1 ? 'en' : ''}`) : ''
const appointment = index => `<a class="pill" data-service="${index}" href="#book">${t('Choisir ↗','Wählen ↗')}</a>`

document.querySelector('main').innerHTML = `
  <header>
    <a class="brand" href="${de ? '/de/' : '/'}">LA<br>CONSULTA</a>
    <nav><a href="#actualites" hidden>News</a><a href="#soins">${care}</a><a href="#approches">${t('Guides', 'Details')}</a><a href="#cabinet">${about}</a><a href="#contact">${info}</a></nav>
    <div class="langs"><a href="/" aria-current="${!de}">FR</a> / <a href="/de/" aria-current="${de}">DE</a></div>
    <a class="pill don-link" href="#don" hidden>${t('Un don pour le secret','Eine Spende für «le secret»')}</a>
  </header>
  <section class="hero">
    <div class="intro">
      <div class="aura">${star}${star}${star}</div>
      <small>Fribourg · ${t('Suisse', 'Schweiz')}</small>
      <h1>LA<br>CONSULTA</h1>
      <p>${t('Bodhypnosis® & soins énergétiques', 'Bodhypnosis® & Energiearbeit')}</p>
      <a class="pill primary" href="#soins">${book} <span>↗</span></a>
    </div>
    <div class="gallery">
      <img id="photo" src="${room}" alt="${labels[0]}">
      <div class="controls"><button aria-label="${t('Précédente','Zurück')}">←</button>
        <output aria-live="polite">01 / 07</output>
        <button aria-label="${t('Suivante','Weiter')}">→</button></div>
    </div>
  </section>
  <section id="actualites" class="wrap" hidden>
    <div class="heading"><h2>${star} News</h2></div>
    <div id="news-list"></div>
  </section>
  <section id="soins" class="wrap">
    <div class="heading"><h2>${star} ${care}</h2></div>
    <div id="service-list">${services.map((name, i) => `<article>
      <h3>${name}</h3><span>${durations[i]} min</span><strong>120 CHF</strong>${appointment(i)}
    </article>`).join('')}</div>
    <p>${t('Paiement sur place en espèces ou par TWINT. Toute annulation à moins de 48 h du rendez-vous est facturée intégralement.',
      'Bezahlung vor Ort in bar oder per TWINT. Bei Absage weniger als 48 Stunden vor dem Termin wird der volle Betrag fällig.')}</p>
  </section>
  <section id="approches" class="wrap">
    <div class="heading"><h2>${star} ${t('Découvrir nos approches', 'Unsere Behandlungen im Detail')}</h2></div>
    <div class="guide-grid">${guides.map(g => `<a class="guide-card" href="${g.href}">
      <h3>${g.title}</h3><p>${g.desc}</p><span class="more">${t('En savoir plus →', 'Mehr erfahren →')}</span>
    </a>`).join('')}</div>
  </section>
  <section id="cabinet" class="wrap columns">
    <img src="./photos/1.webp" alt="${labels[5]}" loading="lazy">
    <div><small>${about}</small><h2>${t('On est ensemble !', 'Wir sind miteinander verbunden!')}</h2>
    <p>${t('Bienvenue dans mon cabinet de Bodhypnosis®.','Willkommen in meiner Bodhypnosis®-Praxis.')}</p>
    <details><summary>${t('Lire la suite', 'Weiterlesen')}</summary><p id="story"></p></details>
    <a href="https://youtu.be/JoQQ8Nhv9-o">${t('Voir la vidéo', 'Video ansehen')} ↗</a></div>
  </section>
  <section id="avis" class="wrap">
    <div class="heading"><h2>${star} ${t('Vos avis','Bewertungen')}</h2><div><span id="review-count"></span>
      <a class="greview" href="https://g.page/r/CUPmy1QOYONnEBM/review" target="_blank" rel="noopener">${t('Laisser un avis Google','Google-Bewertung schreiben')} ↗</a></div></div>
    <div id="verified"></div>
  </section>
  <footer id="contact"><div class="wrap columns">
    <div><h2>${info}</h2>
    <a href="https://maps.google.com/?q=Impasse+des+Dentellières+3+1700+Fribourg">La Maison Bleue ↗<br>Impasse des Dentellières 3, 1700 Fribourg</a>
    <p>${t('Bus 2 ou 6, arrêt Beauregard · À 2 min à pied de la gare','Bus 2 oder 6, Haltestelle Beauregard · 2 Min. zu Fuss vom Bahnhof')}</p>
    <a href="tel:+41791030284">+41 79 103 02 84</a><br>
    <a href="mailto:reservation@laconsulta.ch">reservation@laconsulta.ch</a><br>
    <a href="https://www.instagram.com/bodhypnosis_patronne">Instagram ↗</a>
    <p>CHE-368.762.780 ${t('TVA','MWST')}</p>
    <button id="privacy">${t('Confidentialité', 'Datenschutz')}</button></div>
    <div><h2>${t('Horaires', 'Öffnungszeiten')}</h2>
    ${[1,2,3,4,5,6,0].map(i => `<div class="row">${weekdays[i]}<span>${hours[i].map(pair => pair.map(clock).join(' – ')).join(' / ') || t('Fermé','Geschlossen')}</span></div>`).join('')}
    <nav class="footer-guides" aria-label="${t('Pages thématiques', 'Themenseiten')}">${guides.map(g => `<a href="${g.href}">${g.title}</a>`).join('')}</nav></div>
    </div></footer>`

document.querySelector('#story').textContent = t(story.slice(story.indexOf('\n')).trim(),
  `Bei La Consulta arbeiten wir mit Herz. Wir zeigen unsere Liebe und teilen sie. Jede Begegnung ist einzigartig.

In Fribourg praktiziere ich die Körperhypnose nach Jean Labbé. Bodhypnosis® arbeitet mit körperlichen Empfindungen statt mit visuellen, akustischen oder sprachlichen Anleitungen. Während der Sitzung werden keine Suggestionen eingesetzt.

Langsame, gleichmässige Druckbewegungen und das anschliessende Loslassen laden dazu ein, zur Ruhe zu kommen. Manche Menschen beschreiben ein Gefühl der Schwerelosigkeit, eine veränderte Zeitwahrnehmung und mehr Abstand zu den Schwierigkeiten des Alltags.

Als Berufsmusikerin habe ich eine eigene 3D-Musik entwickelt. Ihre Schwingungen breiten sich unter deinem Körper aus und begleiten jede Bewegung der Massage. So erlebst du sie auch von innen.

Je nach Wunsch und mit deiner Zustimmung ergänze ich die Sitzung mit Reiki, der Tradition des «Secret» oder persönlichen Botschaften. Auf Wunsch schenke ich dir eine kleine Kartenlesung.

Ich freue mich auf unsere Begegnung!`)
let current = 0
document.querySelectorAll('.controls button').forEach((button, i) => {
  button.onclick = () => {
    current = (current + (i ? 1 : -1) + photos.length) % photos.length
    const img = document.querySelector('#photo')
    img.src = photos[current]
    img.alt = labels[current]
    document.querySelector('output').textContent = `0${current + 1} / 07`
  }
})
setupBooking({ t, weekdays, phone, reviews })
