import { clock } from './schedule.js'

const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Zurich' }).format(new Date())
function shift(day, n) {
  return new Date(Date.parse(day) + n * 86400000).toISOString().slice(0,10)
}
const dateLabel = day => day.split('-').reverse().join('.')

export function setupAdmin({ api, t, services, weekdays, html, q, show, submit, fail, renderCatalog }) {
  let date = today()
  let scope = 'week'
  let panel = 'agenda'
  const call = (action, params) => api('admin', { action, ...params })
  const save = t('Enregistrer','Speichern')

  function login() {
    show('Administration', `<form><label>E-mail<input type="email" name="email" autocomplete="email" required></label>
      <button type="submit" class="pill primary">${t('Recevoir un lien','Link anfordern')}</button></form>`)
    submit(async data => {
      await api('login', data)
      show('Administration', `<p>${t('Si cette adresse est autorisée, un lien valable 10 minutes te sera envoyé.',
        'Falls die Adresse berechtigt ist, erhältst du einen Link für 10 Minuten.')}</p>`)
    })
  }
  function bounds() {
    if (scope === 'day') return [date,date]
    if (scope === 'week') {
      const start = shift(date, -(new Date(date).getUTCDay() + 6) % 7)
      return [start,shift(start,6)]
    }
    const first = date.slice(0,8) + '01'
    return [first,shift(shift(first,32).slice(0,8) + '01', -1)]
  }
  function editor(a) {
    const move = !!a
    show(move ? t('Déplacer','Verschieben') : t('Ajouter à l’agenda','Eintrag hinzufügen'), `<form>
      ${move ? '' : `<label>Type<select name="kind">
        <option value="block">${t('Indisponibilité','Abwesenheit')}</option>
        <option value="full">${t('Journées entières','Ganze Tage')}</option>
        <option value="salonkee">${t('Rendez-vous manuel / Salonkee','Manuell / Salonkee')} (+30 min)</option>
      </select></label>
      <label hidden id="person">${t('Nom ou référence','Name oder Referenz')}<input name="name" maxlength="80"></label>`}
      <label>${t('Du','Von')}<input type="date" name="first" value="${a?.first_day ?? date}" required></label>
      ${move ? '' : `<label>${t('Au (inclus)','Bis (inkl.)')}<input type="date" name="last" value="${date}" required></label>`}
      <label>${t('Début','Beginn')}<input type="time" name="start" value="${move ? clock(a.start_min) : '09:00'}" required></label>
      ${move ? '' : `<label>${t('Fin','Ende')}<input type="time" name="end" value="10:00" required></label>`}
      <button type="submit" class="pill primary">${save}</button> <button type="button" id="back">← Agenda</button>
      </form>`)
    q('#back').onclick = load
    if (!move) {
      const { kind, start, end, first, last } = q('form').elements
      first.onchange = () => { last.value = last.min = first.value }
      kind.onchange = () => {
        end.disabled = start.disabled = kind.value === 'full'
        last.disabled = kind.value === 'salonkee'
        q('#person').hidden = kind.value !== 'salonkee'
      }
    }
    submit(async data => {
      if (move) await call('move', { id:a.id, version:a.version, date:data.first, time:data.start })
      else await call('block', {
        ...data, last:data.last || data.first, full:data.kind === 'full',
        kind:data.kind === 'salonkee' ? data.kind : 'block', name:data.kind === 'salonkee' ? data.name : ''
      })
      date = data.first
      await load()
    })
  }
  function agenda({ agenda, retries }) {
    q('#body').innerHTML = `<p class="notice">${t('Salonkee n’est pas synchronisé. Reporte chaque rendez-vous dans l’autre agenda.',
      'Keine Synchronisierung: jeden Termin auch im anderen Kalender eintragen.')}</p>
      ${retries ? `<p>${retries} e-mail(s) · ${t('En attente','Ausstehend')}</p>` : ''}
      <div class="toolbar"><button id="prev">←</button><input aria-label="Date" id="date" type="date" value="${date}"><button id="next">→</button>
      <select id="scope" aria-label="Vue"><option value="day">${t('Jour','Tag')}</option><option value="week">${t('Semaine','Woche')}</option><option value="month">${t('Mois','Monat')}</option></select>
      <button id="today">${t('Aujourd’hui','Heute')}</button>
      <button id="new" class="pill primary">+ ${t('Ajouter','Eintragen')}</button></div>
      <h3>${bounds().map(dateLabel).join(' – ')}</h3>
      ${agenda.length ? '' : `<p>${t('Aucune entrée.','Keine Einträge.')}</p>`}`
    q('#scope').value = scope
    q('#scope').onchange = e => { scope = e.target.value; load() }
    q('#date').onchange = e => { if (e.target.value) { date = e.target.value; load() } }
    q('#today').onclick = () => { date = today(); load() }
    q('#new').onclick = () => editor()
    for (const n of [-1,1]) q(n === -1 ? '#prev' : '#next').onclick = () => {
      const [first,last] = bounds()
      date = n === -1 ? shift(first,-1) : shift(last,1)
      load()
    }
    for (const a of agenda) {
      const booking = a.kind === 'booking'
      const pending = a.status === 'pending'
      const card = document.createElement('section')
      card.className = 'entry'
      card.innerHTML = `<strong>${dateLabel(a.first_day)} ${a.first_day !== a.last_day ? '– '+dateLabel(a.last_day) : ''}
        · ${clock(a.start_min)} – ${clock(a.end_min)}</strong>
        <p>${booking ? html(services[a.service_id-1]) : a.kind === 'block' ? t('Bloqué','Gesperrt') : 'Manuel / Salonkee'}
          ${pending ? t(' · À confirmer', ' · Unbestätigt') : ''}</p>
        <p>${html(a.first_name)} ${html(a.last_name)} · ${html(a.phone)} ${html(a.email)}</p>`
      const add = (title, handler) => {
        const button = document.createElement('button')
        button.textContent = title
        button.onclick = handler
        card.append(button)
      }
      const run = async action => {
        if (!confirm(t('Confirmer cette action ?', 'Aktion bestätigen?'))) return
        try { await call(action, { id:a.id, version:a.version }); await load() }
        catch (error) { fail(error) }
      }
      if (a.attended) card.append(t('Séance effectuée','Behandlung erfolgt'))
      else {
        if (booking && !pending) {
          if (a.starts_at + (a.end_min-a.start_min)*60 <= Date.now()/1000) {
            add(t('Séance effectuée · demander un avis','Erfolgt · Bewertung anfragen'), () => run('attended'))
          } else add(t('Déplacer','Verschieben'), () => editor(a))
        }
        add(booking ? t('Annuler','Absagen') : t('Libérer','Freigeben'), () => run('cancel'))
      }
      q('#body').append(card)
    }
  }
  function reviews(data) {
    if (!data.reviews.length) q('#body').textContent = t('Aucun avis.', 'Keine Bewertungen.')
    for (const r of data.reviews) {
      const form = document.createElement('form')
      form.className = 'entry'
      form.innerHTML = `<strong>${html(r.alias)} · ${r.result} / ${r.atmosphere} / ${r.welcome}</strong><p>${html(r.comment)}</p>
        <label>${t('Réponse','Antwort')}<input maxlength="600" name="reply" value="${html(r.reply)}"></label>
        <label><input type="checkbox" name="publish" ${r.published ? 'checked' : ''}> ${t('Publier','Veröffentlichen')}</label>
        <button class="pill">${save}</button>`
      form.onsubmit = async event => {
        event.preventDefault()
        try {
          await call('moderate', { id:r.appointment, reply:form.elements.reply.value, publish:form.elements.publish.checked })
          renderCatalog(await api('catalog'))
          await load()
        } catch (error) { fail(error) }
      }
      q('#body').append(form)
    }
  }
  async function settings() {
    const data = await api('catalog')
    q('#body').innerHTML = `<form><h3>CHF</h3>
      ${data.services.map((item,i) => `<label class="rate">${services[i]}<input name="price${i}" type="number" min="0" step=".01" value="${item.price_centimes/100}" required></label>`).join('')}
      <p class="notice">${t('Horaires : 08:00-11:45, 13:30-16:00. Laisser vide si fermé. Les rendez-vous existants sont conservés.',
        'Zeiten: 08:00-11:45, 13:30-16:00. Leer = geschlossen. Bestehende Termine bleiben erhalten.')}</p>
      ${[1,2,3,4,5,6,0].map(day => `<label>${weekdays[day]}<input name="day${day}" value="${data.hours.filter(h => h.weekday === day).map(h => `${clock(h.start_min)}-${clock(h.end_min)}`).join(', ')}"></label>`).join('')}
      <button type="submit" class="pill primary">${save}</button></form>`
    submit(async fields => {
      const prices = services.map((_,i) => Math.round(Number(fields[`price${i}`])*100))
      const hours = weekdays.flatMap((_,weekday) => {
        const value = fields[`day${weekday}`].trim()
        if (!value) return []
        return value.split(',').map(range => {
          const match = range.trim().match(/^([01]\d|2[0-3]):([0-5]\d)\s*-\s*([01]\d|2[0-3]):([0-5]\d)$/)
          if (!match) throw new Error('invalid')
          return { weekday, start_min:match[1]*60 + Number(match[2]), end_min:match[3]*60 + Number(match[4]) }
        })
      })
      await call('settings', { prices, hours })
      renderCatalog(await api('catalog'))
      panel = 'agenda'
      await load()
    })
  }
  async function load() {
    try {
      const [from,to] = bounds()
      const data = await call('list', { from, to })
      show('Administration', `<div class="toolbar">
        <button id="agenda">Agenda</button><button id="settings">${t('Tarifs & horaires','Preise & Zeiten')}</button>
        <button id="reviews">${t('Avis','Bewertungen')}</button>
        <button id="logout">${t('Déconnexion','Abmelden')}</button></div><div id="body"></div>`)
      document.querySelector('dialog').classList.add('wide')
      for (const id of ['agenda','settings','reviews']) {
        q('#'+id).onclick = () => { panel = id; load() }
        q('#'+id).classList.toggle('selected', panel === id)
      }
      q('#logout').onclick = async () => {
        try { await call('logout'); login() } catch (error) { fail(error) }
      }
      if (panel === 'settings') await settings()
      else if (panel === 'reviews') reviews(data)
      else agenda(data)
    } catch (error) {
      if (error.message === 'login') login()
      else fail(error)
    }
  }
  return load
}
