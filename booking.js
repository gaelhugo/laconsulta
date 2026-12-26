import { clock, earliest } from './schedule.js'
import { setupAdmin } from './admin.js'

const html = value => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const dialog = document.querySelector('dialog')
const q = selector => dialog.querySelector(selector)
const money = cents => `${Number((cents / 100).toFixed(2))} CHF`
const values = form => Object.fromEntries(new FormData(form))
const local = ['127.0.0.1','localhost'].includes(location.hostname)
const hosted = local || location.hostname.endsWith('.workers.dev')
const origin = hosted ? location.origin : import.meta.env.VITE_BOOKING_ORIGIN
const hash = new URLSearchParams(location.hash.slice(1))
addEventListener('hashchange', () => {
  if (/^#(admin|don|book|login|confirm|manage)(=|&|$)/.test(location.hash)) location.reload()
})
if (['login','confirm','manage'].some(key => hash.has(key))) {
  history.replaceState(null, '', location.pathname + location.search + (hash.has('login') ? '#admin' : ''))
}

const TOKEN_KEYS = { preview: 'consulta-preview', admin: 'consulta-admin' }
// Storage can be disabled by browser privacy settings. Keep this tab usable.
const transient = new Map()
function readToken(scope) {
  if (transient.has(scope)) return transient.get(scope)
  try { return localStorage.getItem(TOKEN_KEYS[scope]) } catch { return null }
}
function setToken(scope, token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEYS[scope], token)
    else localStorage.removeItem(TOKEN_KEYS[scope])
    transient.delete(scope)
  } catch { transient.set(scope, token) }
}
async function api(path, body, scope = 'preview') {
  const headers = {}
  if (body) headers['Content-Type'] = 'application/json'
  const source = scope === 'preview' && !readToken('preview') ? 'admin' : scope
  const token = readToken(source)
  if (token) headers['Authorization'] = `Bearer ${token}`
  const response = await fetch(`${origin}/api/${path}`, body ? {
    method: 'POST', headers, body: JSON.stringify(body)
  } : { headers })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401 && path !== 'preview') {
      if (token && readToken(source) === token) setToken(source, null)
      if (path === 'catalog' && source === 'preview' && readToken('admin')) {
        return api(path, body, 'admin')
      }
    }
    const error = new Error(data.error || 'offline')
    error.status = response.status
    throw error
  }
  return data
}

export async function setupBooking({ t, weekdays, phone, reviews }) {
  const lang = document.documentElement.lang
  const errors = {
    invalid: t('Vérifie les champs du formulaire.', 'Bitte überprüfe deine Eingaben.'),
    slot_conflict: t('Ce créneau a changé ou est occupé. Actualise la date.', 'Der Termin ist nicht mehr verfügbar. Bitte Datum neu wählen.'),
    expired: t('Lien expiré ou déjà utilisé.', 'Dieser Link ist abgelaufen oder wurde bereits verwendet.'),
    late: t('Moins de 48 h : appelle le cabinet.', 'Weniger als 48 Stunden: Bitte ruf uns an.'),
    rate_limit: t('Trop de demandes. Réessaie dans 15 min.', 'Zu viele Anfragen. Bitte in 15 Minuten erneut versuchen.'),
    offline: t('Les réservations directes sont momentanément indisponibles.', 'Direktbuchung momentan nicht möglich.')
  }
  function show(title, body) {
    dialog.classList.remove('wide', 'planner')
    dialog.innerHTML = `<div class="heading"><small>La Consulta · Fribourg</small>
      <button id="close" aria-label="${t('Fermer','Schliessen')}">✕</button></div>
      <h2>${html(title)}</h2>${body}<p role="alert"></p>`
    q('#close').onclick = () => dialog.close()
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
  }
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    if (['#admin','#don'].includes(location.hash) && q('#close')) history.replaceState(null, '', location.pathname + location.search)
    dialog.replaceChildren()
  })
  function fail(error) {
    const message = errors[error.message] || t('Service indisponible, réessaie plus tard.', 'Dienst nicht verfügbar. Bitte später erneut versuchen.')
    if (q('[role=alert]') && dialog.open) q('[role=alert]').textContent = message
    else show('La Consulta', `<p>${message}</p><a href="tel:${phone}">${t('Appeler le cabinet','Praxis anrufen')} ↗</a>`)
  }
  function submit(handler) {
    const form = q('form')
    form.onsubmit = async event => {
      event.preventDefault()
      const button = event.submitter || form.querySelector('[type=submit]')
      if (button.disabled) return
      button.disabled = true
      try { await handler(values(form)) } catch (error) { fail(error) }
      finally { button.disabled = false }
    }
  }
  const privacy = t(
    'La Consulta, Impasse des Dentellières 3, 1700 Fribourg, utilise ton nom, ton téléphone, ton e-mail et le soin choisi pour organiser ton rendez-vous et ses rappels. Cloudflare traite la réservation (base D1 dans l’UE) et Infomaniak les e-mails. Les demandes non confirmées expirent après 15 minutes. Les avis sont facultatifs et publiés sous le nom choisi après modération. Ne communique pas de données médicales. Pour consulter, corriger ou supprimer tes données : reservation@laconsulta.ch.',
    'La Consulta, Impasse des Dentellières 3, 1700 Fribourg, verwendet Name, Telefonnummer, E-Mail und Behandlung für deinen Termin und Erinnerungen. Cloudflare verarbeitet Buchungen (D1 in der EU), Infomaniak die E-Mails. Unbestätigte Anfragen verfallen nach 15 Minuten. Bewertungen sind freiwillig und werden nach Prüfung unter deinem gewählten Namen veröffentlicht. Keine medizinischen Angaben. Auskunft, Berichtigung oder Löschung: reservation@laconsulta.ch.')
  const privacyTitle = t('Confidentialité', 'Datenschutz')
  document.querySelector('#privacy').onclick = () => show(privacyTitle, `<p>${privacy}</p>`)
  if (!origin) return

  function previewLogin() {
    return new Promise(resolve => {
      show(t('Accès privé', 'Privater Zugang'), `<form>
        <label>${t('Identifiant', 'Benutzername')}<input name="username" autocomplete="username" maxlength="64" required></label>
        <label>${t('Mot de passe', 'Passwort')}<input name="password" type="password" autocomplete="current-password" maxlength="256" required></label>
        <button type="submit" class="pill primary">${t('Se connecter', 'Anmelden')}</button></form>`)
      q('#close').remove()
      dialog.oncancel = event => event.preventDefault()
      const form = q('form')
      form.onsubmit = async event => {
        event.preventDefault()
        const button = form.querySelector('button')
        if (button.disabled) return
        button.disabled = true
        const data = Object.fromEntries(new FormData(form))
        try {
          const result = await api('preview', data)
          setToken('preview', result.token)
          dialog.oncancel = null
          resolve()
        } catch (error) {
          button.disabled = false
          q('[role=alert]').textContent = error.status === 429
            ? t('Trop de tentatives. Réessaie en 15 minutes.', 'Zu viele Versuche. In 15 Minuten erneut versuchen.')
            : error.status === 401 ? t('Identifiant ou mot de passe incorrect.', 'Falsche Daten.')
            : t('Connexion impossible. Réessaie.', 'Verbindung fehlgeschlagen. Bitte erneut versuchen.')
        }
      }
    })
  }

  const titleOf = s => s ? t(s.title_fr, s.title_de || s.title_fr) : t('Prestation', 'Behandlung')
  const detailOf = s => t(s.details_fr, s.details_de || s.details_fr)
  let catalog
  try {
    catalog = await api('catalog')
  } catch (error) {
    if (error.status === 401 && error.message === 'preview') {
      await previewLogin()
      dialog.close()
      try {
        catalog = await api('catalog')
      } catch (e2) {
        fail(e2)
        return
      }
    } else {
      if (hash.has('book') || hash.has('admin') || hash.has('login') || hash.has('manage') || hash.has('confirm')) fail(new Error('offline'))
      return
    }
  }
  let reviewPage = 0
  function renderCatalog(data) {
    catalog = data
    const list = document.querySelector('#service-list')
    list.innerHTML = data.services.map(service => `<article>
      <div><h3>${html(titleOf(service))}</h3>${detailOf(service) ? `<p class="service-desc">${html(detailOf(service))}</p>` : ''}</div>
      <span>${service.duration} min</span><strong>${money(service.price_centimes)}</strong>
      <a class="pill" data-service="${service.slug}" href="?lang=${lang}#book=${service.slug}">${t('Choisir ↗','Wählen ↗')}</a>
    </article>`).join('')
    list.querySelectorAll('[data-service]').forEach(link => {
      link.onclick = e => {
        e.preventDefault()
        choose(catalog.services.find(s => s.slug === link.dataset.service))
      }
    })
    document.querySelectorAll('footer .row span').forEach((row, index) => {
      row.textContent = data.hours.filter(h => h.weekday === (index + 1) % 7)
        .map(h => `${clock(h.start_min)} – ${clock(h.end_min)}`).join(' / ') || t('Fermé','Geschlossen')
    })
    if (data.config && 'guides' in data.config) {
      let cards = []
      try { cards = JSON.parse(data.config.guides || '[]') } catch { cards = [] }
      const field = (g, f) => html(lang === 'de' && g[f + '_de'] ? g[f + '_de'] : g[f + '_fr'])
      document.querySelector('#approches').hidden = !cards.length
      document.querySelector('a[href="#approches"]').hidden = !cards.length
      document.querySelector('.guide-grid').innerHTML = cards.map(g => `<a class="guide-card" href="${field(g, 'href')}">
        <h3>${field(g, 'title')}</h3><p>${field(g, 'desc')}</p><span class="more">${t('En savoir plus →', 'Mehr erfahren →')}</span>
      </a>`).join('')
      document.querySelector('.footer-guides').innerHTML = cards.map(g =>
        `<a href="${field(g, 'href')}">${field(g, 'title')}</a>`).join('')
    }
    const verified = document.querySelector('#verified')
    document.querySelectorAll('.don-link')
      .forEach(link => { link.hidden = !data.config?.donation_iban })
    const news = data.news || []
    document.querySelector('#actualites').hidden = !news.length
    document.querySelector('a[href="#actualites"]').hidden = !news.length
    const date = new Intl.DateTimeFormat(lang, { dateStyle:'long', timeZone:'UTC' })
    document.querySelector('#news-list').innerHTML = news.map(item => `<article>
      <time datetime="${html(item.day)}">${date.format(new Date(item.day))}</time>
      <div lang="${lang === 'de' && item.title_de ? 'de' : 'fr'}">
        <h3>${html(t(item.title_fr, item.title_de || item.title_fr))}</h3>
        ${item.image ? `<img class="news-photo" data-media="${item.image}" alt="${html(t(item.title_fr, item.title_de || item.title_fr))}" loading="lazy">` : ''}
        <p>${html(t(item.body_fr, item.body_de || item.body_fr))}</p>
      </div></article>`).join('')
    document.querySelectorAll('.news-photo').forEach(img => {
      api('media/' + img.dataset.media).then(m => { img.src = `data:${m.mime};base64,${m.data}` })
        .catch(() => img.remove())
    })
    document.querySelector('#review-count').textContent = reviews(data.reviews.length)
    const stars = score => `<span class="stars"><i style="width:${score / 5 * 100}%">★★★★★</i>★★★★★</span>`
    const per = 12
    const pages = Math.ceil(data.reviews.length / per) || 1
    reviewPage = Math.min(reviewPage, pages - 1)
    const page = data.reviews.slice(reviewPage * per, reviewPage * per + per)
    verified.innerHTML = page.map(r => `<blockquote>
      <strong>${html(r.alias)} · ${stars((r.result + r.atmosphere + r.welcome) / 3)}</strong>
      <small>${r.source === 'import' ? '' : t('Séance vérifiée','Verifizierter Besuch') + ' · '}${new Date(r.created*1000).toLocaleDateString(lang)}</small>
      <p>${html(r.comment)}</p>${r.reply ? `<p class="reply"><span>La Consulta</span>${html(r.reply)}</p>` : ''}</blockquote>`).join('')
      || `<p>${t('Après ta séance, tu recevras un lien pour partager ton expérience ici.',
        'Nach deiner Sitzung erhältst du einen Link, um hier deine Erfahrung zu teilen.')}</p>`
    if (pages > 1) {
      verified.insertAdjacentHTML('beforeend', `<nav class="pager">
        <button type="button" data-p="-1" ${reviewPage === 0 ? 'disabled' : ''}
          aria-label="${t('Avis précédents','Vorherige Bewertungen')}">←</button>
        <span>${reviewPage + 1} / ${pages}</span>
        <button type="button" data-p="1" ${reviewPage >= pages - 1 ? 'disabled' : ''}
          aria-label="${t('Avis suivants','Weitere Bewertungen')}">→</button></nav>`)
      verified.querySelectorAll('.pager button').forEach(b => b.onclick = () => {
        reviewPage += Number(b.dataset.p)
        renderCatalog(catalog)
        document.querySelector('#avis').scrollIntoView({ behavior:'smooth' })
      })
    }
  }
  renderCatalog(catalog)
  if (hash.has('actualites')) document.querySelector('#actualites').scrollIntoView()
  if (!catalog.adminReady) {
    if (location.hash) fail(new Error('offline'))
    return
  }
  async function adminApi(path, body) {
    if (path === 'admin') {
      try {
        const result = await api(path, body, 'admin')
        if (body.action === 'logout') setToken('admin', null)
        return result
      } catch (error) {
        if (error.status === 401) throw new Error('login')
        throw error
      }
    }
    try { return await api(path, body) } catch (error) {
      if (error.message !== 'preview') throw error
      await previewLogin()
      try { return await api(path, body) } catch (retryError) {
        adminLogin()
        throw retryError
      }
    }
  }
  const { open: admin, login: adminLogin } = setupAdmin({ api, adminApi, t, weekdays, html, q, show, submit, fail, renderCatalog, errors })
  const manage = (action, data) => api('manage', { token: hash.get('manage'), action, ...data })
  const finish = (title, message) => show(title, `<p>${message}</p>`)
  const changed = () => finish(t('Rendez-vous modifié','Termin geändert'), t('Tu recevras un e-mail.', 'Du erhältst eine E-Mail.'))
  const serviceById = id => catalog.services.find(s => s.id === id)
  const serviceBySlug = slug => catalog.services.find(s => s.slug === slug)
  function choose(service, existing, date = earliest().slice(0, 10)) {
    show(titleOf(service), `<p>${service.duration} min · ${money(service.price_centimes)} · Europe/Zurich</p>
      <label>${t('Date du soin','Datum')}<input type="date" min="${earliest().slice(0,10)}" value="${date}"></label>
      <div class="slots" aria-live="polite"></div>
      <button id="next">${t('Jour suivant','Nächster Tag')} →</button>`)
    const field = q('input')
    const grid = q('.slots')
    async function refresh() {
      const day = field.value
      grid.textContent = '…'
      if (!day || !field.validity.valid) { grid.textContent = errors.invalid; return }
      try {
        const result = existing ? await manage('slots', { date: day })
          : await api(`availability?date=${day}&service=${service.slug}`)
        if (field.value !== day || !grid.isConnected) return
        grid.textContent = ''
        if (!result.slots.length) grid.innerHTML = `<p>${t('Aucune disponibilité ce jour-là.', 'An diesem Tag ist kein Termin frei.')}</p>`
        for (const time of result.slots) {
          const button = document.createElement('button')
          button.textContent = time
          button.onclick = () => details(service, day, time, existing)
          grid.append(button)
        }
      } catch (error) { fail(error) }
    }
    field.onchange = refresh
    q('#next').onclick = () => { field.stepUp(); refresh() }
    refresh()
  }

  function details(service, date, time, existing) {
    show(titleOf(service), `<button id="back">← ${date} · ${time}</button>
      <p>${money(service.price_centimes)} · ${t('Espèces ou TWINT', 'Bar oder TWINT')}</p>
      <form>${existing ? '' : `
        <label>${t('Prénom','Vorname')}<input autocomplete="given-name" name="first" required maxlength="80"></label>
        <label>${t('Nom','Nachname')}<input autocomplete="family-name" name="last" required maxlength="80"></label>
        <label>E-mail<input autocomplete="email" name="email" type="email" required maxlength="254"></label>
        <label>${t('Téléphone','Telefon')}<input name="phone" autocomplete="tel" type="tel" minlength="7" maxlength="32" required></label>
        <details><summary>${privacyTitle}</summary><p>${privacy}</p></details>`}
        <label><input type="checkbox" required> ${t('J’accepte que toute annulation à moins de 48 h soit facturée intégralement.',
          'Bei Absage weniger als 48 Stunden vorher akzeptiere ich die volle Gebühr.')}</label>
        <button type="submit" class="pill primary">${existing ? t('Déplacer le rendez-vous','Termin verschieben') : t('Recevoir le lien par e-mail','Link per E-Mail erhalten')}</button>
      </form>`)
    q('#back').onclick = () => choose(service, existing, date)
    submit(async data => {
      if (existing) {
        await manage('move', { date, time, version: existing.version })
        return changed()
      }
      await api('book', { ...data, lang, time, date, service: service.id, accept: true })
      finish(t('Vérifie tes e-mails','Prüfe deine E-Mails'), t('Le créneau est réservé pendant 15 minutes. Ouvre le lien pour confirmer.',
        'Der Termin bleibt 15 Minuten reserviert. Öffne den Link zur Bestätigung.'))
    })
  }
  function review() {
    show(t('Ton avis','Deine Bewertung'), `<form>
      ${['result','atmosphere','welcome'].map((key,i) => `<label>${[t('Résultat','Ergebnis'),t('Ambiance','Atmosphäre'),t('Accueil','Empfang')][i]}
      <select name="${key}" required><option value="">—</option>${[5,4,3,2,1].map(n => `<option value="${n}">${n} / 5</option>`).join('')}</select></label>`).join('')}
      <label>${t('Prénom ou pseudo','Name oder Alias')}<input name="alias" required maxlength="40"></label>
      <label>${t('Commentaire sans donnée médicale','Kommentar ohne medizinische Angaben')}<input name="comment" maxlength="1000" required></label>
      <label><input type="checkbox" required> ${t('J’accepte la publication de mon avis.', 'Ich stimme der Veröffentlichung zu.')}</label>
      <button type="submit" class="pill">${t('Envoyer','Senden')}</button></form>`)
    submit(async data => {
      await manage('review', { ...data, consent:true, result:+data.result, atmosphere:+data.atmosphere, welcome:+data.welcome })
      navigator.clipboard?.writeText(data.comment).catch(() => {})
      show(t('Merci !','Danke!'), `<p>${t('Ton avis sera relu avant publication.','Deine Bewertung wird vor der Veröffentlichung geprüft.')}</p>
        <p>${t('Tu peux aussi le publier sur Google — ton texte est déjà copié, colle-le dans le formulaire.',
          'Du kannst ihn auch auf Google veröffentlichen — dein Text ist kopiert, füge ihn im Formular ein.')}</p>
        <a class="pill primary" href="https://g.page/r/CUPmy1QOYONnEBM/review" target="_blank" rel="noopener">
          ${t('Publier aussi sur Google','Auch auf Google veröffentlichen')} ↗</a>`)
    })
  }
  try {
    if (hash.has('don')) {
      const iban = catalog.config?.donation_iban
      const intro = t(catalog.config?.donation_text_fr, catalog.config?.donation_text_de) ||
        t('Si ces soins t’ont fait du bien, tu peux soutenir La Consulta par un versement sur ce compte :',
          'Wenn dir diese Behandlungen guttaten, kannst du La Consulta mit einer Überweisung auf dieses Konto unterstützen:')
      return show(t('Un don pour le secret','Eine Spende für «le secret»'), iban
        ? `<p>${html(intro)}</p><p class="iban"><code>${html(iban)}</code></p>`
        : `<p>${t('Les dons ne sont pas encore configurés.','Spenden sind noch nicht eingerichtet.')}</p>`)
    }
    if (hash.has('admin')) return (readToken('admin') || hosted) ? admin() : adminLogin()
    if (catalog.ready && hash.has('book')) {
      const service = serviceBySlug(hash.get('book'))
      if (service) choose(service)
    }
    if (hash.has('login') || hash.has('confirm')) {
      const login = hash.has('login')
      show(login ? 'Administration' : t('Ton rendez-vous','Dein Termin'), `<form><button type="submit" class="pill primary">
        ${login ? t('Se connecter','Anmelden') : t('Confirmer mon rendez-vous', 'Termin bestätigen')}</button></form>`)
      submit(async () => {
        if (login) {
          try {
            const result = await adminApi('session', { token: hash.get('login') })
            setToken('admin', result.token)
          } catch (error) {
            if (error.message !== 'expired') throw error
            return adminLogin(errors.expired)
          }
          return admin()
        }
        await api('confirm', { token: hash.get('confirm') })
        finish(t('Rendez-vous confirmé','Termin bestätigt'), t('Tu recevras un e-mail avec ton lien de gestion.', 'Du erhältst eine E-Mail zur Terminverwaltung.'))
      })
    }
    if (hash.has('manage')) {
      const a = await manage('view')
      if (a.review) return review()
      const svc = serviceById(a.service) || { id: a.service, duration: 0, price_centimes: 0 }
      show(titleOf(svc), `<p>${html(a.date)} · ${html(a.time)}</p>${a.editable
        ? `<button id="move">${t('Modifier','Ändern')}</button> <button id="cancel">${t('Annuler le rendez-vous','Termin absagen')}</button>`
        : `<a href="tel:+41791030284">${t('Contacter le cabinet','Praxis anrufen')} ↗</a>`}`)
      if (a.editable) {
        q('#move').onclick = () => choose(svc, a, a.date)
        q('#cancel').onclick = async () => {
          if (!confirm(t('Confirmer l’annulation ?', 'Termin wirklich absagen?'))) return
          try {
            await manage('cancel', { version: a.version })
            finish(t('Rendez-vous annulé','Termin abgesagt'), `${a.date} · ${a.time}`)
          } catch (error) { fail(error) }
        }
      }
    }
  } catch (error) { fail(error) }
}
