import { createPlanner } from './agenda.js'
import { renderSettings, renderReviews, renderNews, renderGuides } from './admin-panels.js'

export function setupAdmin({ api, adminApi, t, weekdays, html, q, show, submit, fail, renderCatalog, errors }) {
  let panel = 'agenda'
  let requestId = 0
  let refresh
  const call = (action, params) => adminApi('admin', { action, ...params })
  const planner = createPlanner({ t, weekdays, html, q, call, load, errors })
  const dialog = document.querySelector('dialog')
  const panels = { agenda:'Agenda', settings:t('Tarifs & horaires','Preise & Zeiten'), news:'News', reviews:t('Avis','Bewertungen'), guides:t('Approches','Ansätze') }

  function login(message = '') {
    clearTimeout(refresh)
    requestId++
    show('Administration', `${message ? `<p>${html(message)}</p>` : ''}<form><label>E-mail<input type="email" name="email" autocomplete="email" required></label>
      <button type="submit" class="pill primary">${t('Recevoir un lien','Link anfordern')}</button></form>`)
    submit(async data => {
      await adminApi('login', data)
      show('Administration', `<p>${t('Si cette adresse est autorisée, un lien valable 10 minutes te sera envoyé.',
        'Falls die Adresse berechtigt ist, erhältst du einen Link für 10 Minuten.')}</p>
        <button id="again" class="pill">${t('Demander un nouveau lien','Neuen Link anfordern')}</button>`)
      q('#again').onclick = () => login()
    })
  }
  function onError(error) {
    if (error.message === 'login') return login(t('Reconnecte-toi pour accéder à l’agenda.', 'Bitte melde dich erneut an.'))
    fail(error)
  }
  function mount() {
    if (dialog.open && dialog.classList.contains('planner')) return
    const day = new Intl.DateTimeFormat('fr-CH', { day:'numeric', timeZone:'Europe/Zurich' }).format(new Date())
    dialog.classList.add('planner')
    dialog.innerHTML = `<div class="toolbar">
      <div class="planner-brand"><b>${day}</b>La Consulta</div>
      ${Object.entries(panels).map(([id,label]) => `<button id="${id}" aria-controls="body">${label}</button>`).join('')}
      <button id="logout">${t('Déconnexion','Abmelden')}</button>
      <button id="close" aria-label="${t('Fermer','Schliessen')}">✕</button>
      </div><div id="body"></div><p role="alert"></p>`
    for (const key of Object.keys(panels)) {
      q('#'+key).onclick = () => {
        if (key === panel) return
        panel = key
        load()
      }
    }
    if (import.meta.env.DEV) q('#logout').remove()
    else q('#logout').onclick = async () => {
      try { await call('logout'); login() } catch (error) { onError(error) }
    }
    q('#close').onclick = () => dialog.close()
    dialog.onclose = () => {
      if (dialog.open) return
      clearTimeout(refresh)
      requestId++
    }
    if (!dialog.open) dialog.showModal()
  }

  async function save(action, fields) {
    const result = await call(action, fields)
    // A refresh failure must not turn a successful insert into a second insert on retry.
    try { renderCatalog(await api('catalog')) } catch (error) { fail(error) }
    return result
  }
  const busy = () => document.hidden || q('.event-dialog, .rubberband, :focus-visible')
  async function load(background = false) {
    clearTimeout(refresh)
    const id = ++requestId
    try {
      const [from,to] = planner.range()
      const [data, catalog] = await Promise.all([
        panel === 'news' ? call('newsList') : panel === 'guides' ? api('catalog') : call('list', { from, to }),
        panel === 'settings' ? api('catalog') : null
      ])
      if (id !== requestId) return
      if (background === true && busy()) {
        refresh = setTimeout(() => load(true), 15000)
        return
      }
      planner.rememberScroll()
      mount()
      q('[role=alert]').textContent = ''
      for (const key of Object.keys(panels)) {
        q('#'+key).classList.toggle('selected', panel === key)
        q('#'+key).setAttribute('aria-pressed', String(panel === key))
      }
      const root = q('#body')
      root.dataset.panel = panel
      const options = { root, t, html, save, fail:onError, title:panels[panel] }
      if (panel === 'settings') renderSettings({ ...options, catalog, weekdays, services:data.services })
      else if (panel === 'news') renderNews({ ...options, news:data.news, media: id => adminApi('media/' + id) })
      else if (panel === 'reviews') renderReviews({ ...options, reviews:data.reviews })
      else if (panel === 'guides') renderGuides({ ...options, config:data.config })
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
      panel = q('#body')?.dataset.panel || 'agenda'
      onError(error)
    }
  }
  return { login, open() { panel = 'agenda'; return load() } }
}
