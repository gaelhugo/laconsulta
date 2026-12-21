import { clock } from './schedule.js'
import { createPlanner } from './agenda.js'

export function setupAdmin({ api, t, services, weekdays, html, q, show, submit, fail, renderCatalog, errors }) {
  let panel = 'agenda'
  let requestId = 0
  let refresh
  const call = (action, params) => api('admin', { action, ...params })
  const planner = createPlanner({ t, services, weekdays, html, q, call, load, errors })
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
    if (!q('#body') || panel !== 'settings') return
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
  const busy = () => document.hidden || q('.event-dialog, .rubberband, :focus-visible')
  async function load(background = false) {
    clearTimeout(refresh)
    const id = ++requestId
    try {
      const [from,to] = planner.range()
      const data = await call('list', { from, to })
      if (id !== requestId) return
      if (background === true && busy()) {
        refresh = setTimeout(() => load(true), 15000)
        return
      }
      planner.rememberScroll()
      show('Administration', `<div class="toolbar">
        <button id="agenda">Agenda</button><button id="settings">${t('Tarifs & horaires','Preise & Zeiten')}</button>
        <button id="reviews">${t('Avis','Bewertungen')}</button>
        <button id="logout">${t('Déconnexion','Abmelden')}</button></div><div id="body"></div>`)
      const dialog = document.querySelector('dialog')
      dialog.classList.add('wide')
      dialog.onclose = () => { clearTimeout(refresh); requestId++; dialog.replaceChildren() }
      for (const id of ['agenda','settings','reviews']) {
        q('#'+id).onclick = () => { panel = id; load() }
        q('#'+id).classList.toggle('selected', panel === id)
      }
      q('#logout').onclick = async () => {
        try { await call('logout'); login() } catch (error) { fail(error) }
      }
      if (panel === 'settings') await settings()
      else if (panel === 'reviews') reviews(data)
      else {
        planner.render(data)
        function refreshIdle() {
          if (id !== requestId || !dialog.open) return
          if (busy()) {
            refresh = setTimeout(refreshIdle, 15000)
          } else load(true)
        }
        refresh = setTimeout(refreshIdle, 60000)
      }
    } catch (error) {
      if (id !== requestId) return
      if (error.message === 'login') login()
      else fail(error)
    }
  }
  return () => { panel = 'agenda'; return load() }
}
