import { clock } from './schedule.js'
import './admin-panels.css'

function handleSave(form, t, fail, persist) {
  const status = form.querySelector('[role=status]')
  form.oninput = () => { status.textContent = '' }
  form.onsubmit = async event => {
    event.preventDefault()
    const button = form.querySelector('[type=submit]')
    if (button.disabled) return
    form.closest('.planner').querySelector('[role=alert]').textContent = ''
    button.disabled = true
    status.textContent = t('Enregistrement…','Wird gespeichert…')
    try {
      await persist()
      status.textContent = t('Enregistré','Gespeichert')
    } catch (error) {
      status.textContent = ''
      if (form.isConnected) fail(error)
    } finally {
      button.disabled = false
    }
  }
}

export function renderSettings({ root, title, t, catalog, weekdays, services, save, fail }) {
  root.innerHTML = `<form class="admin-panel">
    <div class="panel-head"><h3>${title}</h3><span role="status"></span>
      <button class="panel-primary" type="submit">${t('Enregistrer','Speichern')}</button>
    </div>
    <div class="panel-scroll"><div class="settings-grid">
      <section>
        <h4>${t('Prestations','Behandlungen')}</h4>
        <p>${t('Prix par séance, en francs suisses.','Preis pro Sitzung in Schweizer Franken.')}</p>
        ${catalog.services.map((item,i) => `<label class="price-line">
          <span>${services[i]}<small>${item.duration} min</small></span>
          <input aria-label="${services[i]}" name="price${i}" type="number" min="0" max="10000"
            step=".01" value="${item.price_centimes / 100}" required> CHF
        </label>`).join('')}
      </section>
      <section>
        <h4>${t('Horaires d’ouverture','Öffnungszeiten')}</h4>
        <p>${t('Heure de Zurich · Les rendez-vous existants sont conservés.',
          'Zürcher Zeit · Bestehende Termine bleiben erhalten.')}</p>
        ${[1,2,3,4,5,6,0].map(day => `<div class="weekday" data-day="${day}">
          <strong>${weekdays[day]}</strong>
          <div class="windows"></div>
          <button type="button" class="add-window" aria-label="${t('Ajouter une plage','Zeitfenster hinzufügen')} · ${weekdays[day]}">+</button>
        </div>`).join('')}
        <p>${t('Ajoute une deuxième plage pour prévoir une pause. Sans plage, le cabinet est fermé.',
          'Für eine Pause ein zweites Zeitfenster hinzufügen. Ohne Zeitfenster ist die Praxis geschlossen.')}</p>
      </section>
    </div></div></form>`
  const form = root.querySelector('form')
  const rows = [...form.querySelectorAll('.weekday')]
  for (const row of rows) {
    const day = Number(row.dataset.day)
    const windows = row.querySelector('.windows')
    function add(start, end) {
      const pair = document.createElement('div')
      pair.className = 'time-pair'
      pair.innerHTML = `<input type="time" step="900" value="${start}" required aria-label="${weekdays[day]} · ${t('Début','Beginn')}">
        – <input type="time" value="${end}" required aria-label="${weekdays[day]} · ${t('Fin','Ende')}">
        <button type="button" aria-label="${t('Supprimer la plage','Zeitfenster entfernen')} · ${weekdays[day]}">−</button>`
      pair.querySelector('button').onclick = () => { pair.remove(); form.oninput() }
      windows.append(pair)
      return pair
    }
    windows.dataset.empty = t('Fermé','Geschlossen')
    for (const h of catalog.hours.filter(h => h.weekday === day)) add(clock(h.start_min), clock(h.end_min % 1440))
    row.querySelector('.add-window').onclick = () => {
      form.oninput()
      const pair = windows.children.length ? add('', '') : add('09:00','17:00')
      pair.querySelector('input').focus()
    }
  }
  handleSave(form, t, fail, async () => {
    const prices = catalog.services.map((_,i) => Math.round(form.elements[`price${i}`].valueAsNumber * 100))
    const hours = rows.flatMap(row => {
      const weekday = Number(row.dataset.day)
      const ranges = [...row.querySelectorAll('.time-pair')].map(pair => {
        const [from,to] = pair.querySelectorAll('input')
        return { weekday, start_min:from.valueAsNumber / 60000, end_min:to.valueAsNumber / 60000 || 1440 }
      }).sort((a,b) => a.start_min - b.start_min)
      if (ranges.some((r,i) => r.start_min >= r.end_min || (i && ranges[i-1].end_min > r.start_min))) {
        row.scrollIntoView({ block:'center' })
        throw new Error('invalid')
      }
      return ranges
    })
    await save('settings', { prices, hours })
  })
}

export function renderReviews({ root, title, t, html, reviews, save, fail }) {
  const labels = [t('Tous','Alle'), t('À modérer','Zu prüfen'), t('Publiés','Veröffentlicht')]
  const criteria = [t('Résultat','Ergebnis'), t('Ambiance','Atmosphäre'), t('Accueil','Empfang')]
  const date = new Intl.DateTimeFormat(t('fr-CH','de-CH'), { dateStyle:'medium', timeZone:'Europe/Zurich' })
  root.innerHTML = `<div class="admin-panel">
    <div class="panel-head"><h3>${title}</h3><div class="view-switch"></div></div>
    <div class="panel-scroll"><div class="review-list">
      <section class="empty-reviews"><h4>${t('Aucun avis','Keine Bewertungen')}</h4>
        <p>${t('Les avis envoyés après une séance apparaîtront ici.', 'Bewertungen nach einer Behandlung erscheinen hier.')}</p>
      </section></div></div></div>`
  const list = root.querySelector('.review-list')
  const filters = root.querySelector('.view-switch')
  let current = 0
  function filter(index) {
    current = index
    const matches = (r,i) => i === 0 || Number(r.published) === i-1
    labels.forEach((label,i) => {
      filters.children[i].textContent = `${label} (${reviews.filter(r => matches(r,i)).length})`
      filters.children[i].setAttribute('aria-pressed', String(i === index))
    })
    list.querySelectorAll('form').forEach((form,i) => { form.hidden = !matches(reviews[i],index) })
    list.querySelector('.empty-reviews').hidden = reviews.some(r => matches(r,index))
  }
  labels.forEach((_,i) => {
    const button = document.createElement('button')
    button.onclick = () => filter(i)
    filters.append(button)
  })
  for (const r of reviews) {
    const form = document.createElement('form')
    form.innerHTML = `<div class="review-title"><h4>${html(r.alias)}</h4>
      <span>${date.format(r.created * 1000)}</span><strong>${((r.result+r.atmosphere+r.welcome)/3).toFixed(1)} / 5</strong></div>
      <div class="scores">${[r.result,r.atmosphere,r.welcome].map((score,i) => `<span>${criteria[i]} · ${score}/5</span>`).join('')}</div>
      <p>${html(r.comment)}</p>
      <label>${t('Réponse du cabinet','Antwort der Praxis')}<input maxlength="600" name="reply" value="${html(r.reply)}"></label>
      <div class="review-controls"><label><input type="checkbox" name="publish" ${r.published ? 'checked' : ''}>
        ${t('Publier sur le site','Auf der Website veröffentlichen')}</label>
        <span role="status"></span><button type="submit" class="panel-primary">${t('Enregistrer','Speichern')}</button></div>`
    handleSave(form, t, fail, async () => {
      const publish = form.elements.publish.checked
      await save('moderate', { id:r.appointment, reply:form.elements.reply.value, publish })
      r.published = Number(publish)
      filter(current)
    })
    list.append(form)
  }
  filter(current)
}
