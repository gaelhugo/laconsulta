import { clock } from './schedule.js'
import { createEntryDialog } from './planner-entry.js'
import './agenda.css'

// D1 uses Zurich calendar dates. Only do arithmetic on the ISO day, not local midnights.
const zurich = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich', dateStyle: 'short', timeStyle: 'short' })
const today = () => zurich.format(new Date()).slice(0, 10)
const shift = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)
const weekday = day => new Date(day).getUTCDay()
const monday = day => shift(day, -((weekday(day) + 6) % 7))
const firstOfMonth = day => day.slice(0, 8) + '01'
const adjacentMonth = (day, n) => firstOfMonth(shift(firstOfMonth(day), n < 0 ? -1 : 32))
const number = day => Number(day.slice(8))
const days = (first, count) => Array.from({ length: count }, (_, i) => shift(first, i))
const allDay = a => a.start_min === 0 && a.end_min === 1440
const category = a => a.status === 'pending' ? 'pending' : a.attended ? 'attended' : a.kind
const span = (el, start, end) => {
  el.style.top = `${start / 14.4}%`
  el.style.height = `${(end - start) / 14.4}%`
}

export function createPlanner({ t, services, weekdays, html, q, call, load, errors }) {
  let date = today()
  let view = 'week'
  let scrollTop, scrollLeft, lastView
  const weekdaysInOrder = [1, 2, 3, 4, 5, 6, 0].map(i => weekdays[i])
  const views = { day: t('Jour','Tag'), week: t('Semaine','Woche'), month: t('Mois','Monat') }
  const kinds = {
    booking: t('Rendez-vous','Termin'), pending: t('À confirmer','Unbestätigt'),
    salonkee: t('Manuel / Salonkee','Manuell / Salonkee'), block: t('Indisponibilité','Abwesenheit'),
    attended: t('Séance effectuée','Erledigt')
  }
  const fmt = options => new Intl.DateTimeFormat(t('fr-CH','de-CH'), { timeZone:'UTC', ...options })
  const month = fmt({ month:'long', year:'numeric' })
  const shortDate = fmt({ day:'numeric', month:'short', year:'numeric' })
  const longDate = fmt({ weekday:'long', day:'numeric', month:'long', year:'numeric' })
  const dates = () => view === 'day' ? [date] : view === 'week' ? days(monday(date), 7) : days(monday(firstOfMonth(date)), 42)
  function range() {
    const visible = dates()
    return [visible[0], visible.at(-1)]
  }
  function go(day, scope = view) {
    if (!day) return
    date = day
    view = scope
    return load()
  }
  const entries = createEntryDialog({ t, html, call, load, services, errors, kinds, longDate,
    saved: day => day < range()[0] || day > range()[1] ? go(day) : load() })

  function eventButton(a, compact = false) {
    const button = document.createElement('button')
    const kind = category(a)
    const label = [a.first_name, a.last_name].filter(Boolean).join(' ') || kinds[kind]
    const hours = allDay(a) ? t('Toute la journée','Ganztägig') : `${clock(a.start_min)} – ${clock(a.end_min)}`
    const detail = a.kind === 'booking' ? services[a.service_id - 1] : kinds[kind]
    button.className = `appointment ${kind}`
    button.title = `${hours} · ${label}${detail !== label ? ` · ${detail}` : ''}`
    button.setAttribute('aria-label', `${kinds[kind]} · ${button.title}`)
    if (compact) {
      button.textContent = `${allDay(a) ? '' : clock(a.start_min) + ' '}${label}`
    } else {
      button.innerHTML = `<b>${html(label)}</b><span>${hours}</span>${detail !== label ? `<span>${html(detail)}</span>` : ''}`
      span(button, a.start_min, a.end_min)
    }
    button.onclick = () => entries.inspect(a)
    return button
  }

  function miniCalendar(cursor) {
    const container = q('.mini')
    container.innerHTML = `<div><strong>${month.format(new Date(cursor))}</strong>
      <button aria-label="${t('Mois précédent','Voriger Monat')}">‹</button>
      <button aria-label="${t('Mois suivant','Nächster Monat')}">›</button></div>
      ${weekdaysInOrder.map(d => `<b>${d[0]}</b>`).join('')}
      ${days(monday(firstOfMonth(cursor)), 42).map(d => `<button data-date="${d}" aria-label="${longDate.format(new Date(d))}"
        class="${d === today() ? 'current' : ''} ${d === date ? 'focused' : ''} ${d.slice(0,7) !== cursor.slice(0,7) ? 'muted' : ''}">${number(d)}</button>`).join('')}`
    container.querySelectorAll('div button').forEach((b, i) => {
      b.onclick = () => miniCalendar(adjacentMonth(cursor, i ? 1 : -1))
    })
    container.querySelectorAll('[data-date]').forEach(b => {
      b.onclick = () => go(b.dataset.date, view === 'month' ? 'day' : view)
    })
  }

  function monthView(grid, visible, appointments, hours) {
    grid.innerHTML = `<div class="month-grid">${weekdaysInOrder.map(day => `<b>${day.slice(0,3)}</b>`).join('')}</div>`
    const table = grid.firstChild
    for (const day of visible) {
      const cell = document.createElement('div')
      const events = appointments(day)
      cell.className = `month-cell ${day.slice(0,7) !== date.slice(0,7) ? 'outside' : ''} ${hours(day).length ? '' : 'closed'}`
      cell.innerHTML = `<button class="day-num ${day === today() ? 'current' : ''}" aria-label="${longDate.format(new Date(day))}">${number(day)}</button>`
      cell.firstChild.onclick = () => go(day, 'day')
      cell.onclick = e => { if (e.target === cell) entries.edit({ day, full:true }) }
      const limit = matchMedia('(max-width: 680px)').matches ? 1 : 3
      for (const a of events.slice(0, limit)) cell.append(eventButton(a, true))
      if (events.length > limit) {
        const more = document.createElement('button')
        more.className = 'more'
        const rest = events.length - limit
        more.textContent = `+${rest} ${t(rest === 1 ? 'autre' : 'autres','weitere')}`
        more.onclick = () => go(day, 'day')
        cell.append(more)
      }
      table.append(cell)
    }
  }

  function bindSelection(column, day) {
    let start, pointerY, preview
    const at = e => {
      const rect = column.getBoundingClientRect()
      return Math.max(0, Math.min(96, (e.clientY - rect.top) / rect.height * 96))
    }
    const selection = e => {
      const boundary = Math.round(at(e)) * 15
      if (Math.abs(e.clientY - pointerY) < 5) return { day, start, end: Math.min(1440, start+60) }
      if (boundary <= start) return { day, start: boundary, end: start+15 }
      return { day, start, end: boundary }
    }
    const clear = () => { preview?.remove(); preview = null }
    column.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0 || e.target.closest('button')) return
      start = Math.min(1425, Math.floor(at(e)) * 15)
      pointerY = e.clientY
      column.setPointerCapture(e.pointerId)
      preview = document.createElement('div')
      preview.className = 'rubberband'
      column.append(preview)
      column.onpointermove(e)
    }
    column.onpointermove = e => {
      if (!preview || !e.isPrimary) return
      const slot = selection(e)
      span(preview, slot.start, slot.end)
      preview.textContent = `${clock(slot.start)} – ${clock(slot.end)}`
    }
    column.onlostpointercapture = clear
    column.onpointerup = e => {
      if (!preview || !e.isPrimary) return
      const slot = selection(e)
      clear()
      entries.edit(slot)
    }
  }

  function timeView(grid, visible, appointments, hours) {
    grid.classList.add(view)
    grid.innerHTML = `<div class="hours-grid">
      <div class="day-head zone">Zurich</div>
      ${visible.map(d => `<div class="day-head"><button data-day="${d}" aria-label="${longDate.format(new Date(d))}">
        ${weekdays[weekday(d)].slice(0,3)}<b class="day-num ${d === today() ? 'current' : ''}">${number(d)}</b></button></div>`).join('')}
      <div class="all-label">${t('Journée','Ganztags')}</div>
      ${visible.map(() => '<div class="all-cell"></div>').join('')}
      <div class="ticks">${Array.from({length:24}, (_,h) => `<div>${h ? clock(h*60) : ''}</div>`).join('')}</div>
    </div>`
    const table = grid.firstChild
    table.querySelectorAll('[data-day]').forEach(b => { b.onclick = () => go(b.dataset.day, 'day') })
    const cells = table.querySelectorAll('.all-cell')
    for (const [i, day] of visible.entries()) {
      const column = document.createElement('div')
      column.className = 'day-track'
      column.dataset.date = day
      const shade = (from, to, type) => {
        const area = document.createElement('div')
        area.className = type
        span(area, from, to)
        column.append(area)
      }
      for (const window of hours(day)) shade(window.start_min, window.end_min, 'open-hours')
      const events = appointments(day)
      const full = events.find(allDay)
      if (full) {
        cells[i].append(eventButton(full,true))
        column.classList.add('blocked-day')
        column.onclick = () => entries.inspect(full)
      } else {
        const add = document.createElement('button')
        add.className = 'all-add'
        add.title = `${t('Bloquer la journée','Tag sperren')} · ${day}`
        add.setAttribute('aria-label',add.title)
        add.textContent = '+'
        add.onclick = () => entries.edit({day, full:true})
        cells[i].append(add)
        bindSelection(column, day)
        for (const a of events) {
          if (a.kind !== 'block') {
            shade(Math.max(0,a.start_min-30),a.start_min,'buffer')
            shade(a.end_min,Math.min(1440,a.end_min+30),'buffer')
          }
          column.append(eventButton(a))
        }
      }
      if (day === today()) {
        const [hour, minute] = zurich.format(new Date()).slice(-5).split(':').map(Number)
        shade(hour*60+minute,hour*60+minute,'now-line')
      }
      table.append(column)
    }
    const hourHeight = table.querySelector('.ticks').offsetHeight / 24
    grid.scrollTop = scrollTop ?? Math.max(0, Math.min(420, ...visible.flatMap(day => [
      ...hours(day).map(h => h.start_min), ...appointments(day).filter(a => !allDay(a)).map(a => a.start_min)
    ])) / 60 * hourHeight - 18)
    const focused = table.querySelector(`[data-date="${date}"]`)
    grid.scrollLeft = lastView === `${date}:${view}` ? scrollLeft :
      Math.max(0, focused.offsetLeft + focused.offsetWidth/2 - grid.clientWidth/2)
    grid.dataset.view = `${date}:${view}`
  }

  function render({ agenda, retries, hours: windows }) {
    const visible = dates()
    const [from, to] = range()
    const hours = day => windows.filter(h => h.weekday === weekday(day))
    const appointments = day => agenda.filter(a => a.first_day <= day && a.last_day >= day)
      .sort((a,b) => a.start_min-b.start_min)
    const heading = view === 'month' ? month.format(new Date(date)) : view === 'day'
      ? longDate.format(new Date(date)) : shortDate.formatRange(new Date(from), new Date(to))
    const root = q('#body')
    const dialog = root.closest('dialog')
    dialog.classList.add('planner')
    const toolbar = q('.toolbar')
    toolbar.insertAdjacentHTML('afterbegin', `<div class="planner-brand"><b>${number(today())}</b>La Consulta</div>`)
    toolbar.append(q('#close'))
    root.innerHTML = `<aside>
        <div class="mini"></div>
        <h3>${t('Légende','Legende')}</h3>
        ${Object.entries(kinds).map(([key,label]) => `<div class="key ${key}">${label}</div>`).join('')}
        <div class="key pause">${t('Pause · 30 minutes','Pause · 30 Minuten')}</div>
        <div class="key unavailable">${t('Hors horaires','Geschlossen')}</div>
        <p>${t('Salonkee n’est pas synchronisé. Reporte les réservations dans les deux agendas.',
          'Salonkee ist nicht synchronisiert. Termine in beide Kalender übertragen.')}</p>
      </aside>
      <div class="board">
        <div class="plan-tools">
          <button id="today">${t('Aujourd’hui','Heute')}</button>
          <button id="prev" aria-label="${t('Précédent','Zurück')}">‹</button>
          <button id="next" aria-label="${t('Suivant','Weiter')}">›</button>
          <h3>${heading}</h3>
          <button id="reload" title="${t('Actualiser','Aktualisieren')}" aria-label="${t('Actualiser','Aktualisieren')}">↻</button>
          <div class="view-switch">${Object.entries(views).map(([key,label]) => `<button data-scope="${key}" aria-pressed="${view===key}">${label}</button>`).join('')}</div>
          <button id="new">＋ ${t('Bloquer','Sperren')}</button>
        </div>
        ${retries ? `<p>${retries} e-mail(s) · ${t('En attente','Ausstehend')}</p>` : ''}
        <div class="plan-grid"></div>
        <div class="plan-foot">${t('Heure de Zurich','Zürcher Zeit')} · ${view === 'month' ?
          t('Clique sur une date pour ouvrir le jour, ou sur une case vide pour bloquer la journée.',
            'Datum öffnet den Tag, leeres Feld sperrt den Tag.') :
          t('Sélectionne une plage à la souris ou touche un créneau. Clique sur une indisponibilité pour la libérer.',
            'Zeitbereich ziehen oder antippen. Zum Freigeben auf die Sperre klicken.')}</div>
      </div>`
    miniCalendar(date)
    q('#today').onclick = () => go(today())
    q('#new').onclick = () => entries.edit({day:date})
    q('#reload').onclick = load
    q('.view-switch').onclick = e => { if (e.target.dataset.scope) go(date,e.target.dataset.scope) }
    for (const n of [-1,1]) q(n < 0 ? '#prev' : '#next').onclick = () => {
      go(view === 'month' ? adjacentMonth(date,n) : shift(date, n * (view === 'day' ? 1 : 7)))
    }
    if (view === 'month') monthView(q('.plan-grid'), visible, appointments, hours)
    else timeView(q('.plan-grid'), visible, appointments, hours)
  }
  function rememberScroll() {
    const grid = q('.plan-grid.week, .plan-grid.day')
    if (!grid) return
    scrollTop = grid.scrollTop
    lastView = grid.dataset.view
    scrollLeft = grid.scrollLeft
  }
  return { render, range, rememberScroll }
}
