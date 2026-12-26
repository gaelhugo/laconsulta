import { clock } from './schedule.js'
import './admin-panels.css'

const stars = score => `<span class="stars"><i style="width:${score / 5 * 100}%">★★★★★</i>★★★★★</span>`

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

export function renderNews({ root, title, t, news, save, fail, html, media }) {
  root.innerHTML = `<div class="admin-panel">
    <div class="panel-head"><h3>${title}</h3>
      <button type="button" class="panel-primary">+ ${t('Ajouter une actualité','Beitrag erstellen')}</button>
    </div>
    <div class="panel-scroll"><div class="review-list news-editor">
      <p>${t('Seules les actualités publiées sont visibles, de la plus récente à la plus ancienne. Sans traduction allemande, le texte français s’affiche.',
        'Nur veröffentlichte Beiträge sind sichtbar, die neuesten zuerst. Ohne Übersetzung erscheint der französische Text.')}</p>
      <div class="news-items"></div>
    </div></div></div>`
  const list = root.querySelector('.news-items')
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Zurich' }).format(new Date())
  function editor(item = {}) {
    let id = item.id
    const form = document.createElement('form')
    form.innerHTML = `<label>${t('Date affichée','Angezeigtes Datum')}
      <input type="date" name="day" value="${html(item.day || today)}" required></label>
      ${['fr','de'].map(lang => `<fieldset><legend>${lang === 'fr' ? 'Français' : t('Allemand (facultatif)','Deutsch (optional)')}</legend>
        <label>${t('Titre','Titel')}<input name="title_${lang}" maxlength="140" value="${html(item['title_'+lang])}" ${lang === 'fr' ? 'required' : ''}></label>
        <label>${t('Texte','Text')}<textarea name="body_${lang}" rows="4" maxlength="3000" ${lang === 'fr' ? 'required' : ''}>${html(item['body_'+lang])}</textarea></label>
      </fieldset>`).join('')}
      <fieldset><legend>${t('Image (facultative)','Bild (optional)')}</legend>
        <div class="news-media" hidden><img alt=""><button type="button" class="media-del">✕ ${t('Retirer','Entfernen')}</button></div>
        <input type="file" name="media" accept="image/*">
        <input type="hidden" name="image" value="${item.image ?? ''}">
      </fieldset>
      <div class="review-controls">
        <label><input name="published" type="checkbox" ${item.published ? 'checked' : ''}> ${t('Publier sur le site','Veröffentlichen')}</label>
        <span role="status"></span>
        <button type="button">${t('Supprimer','Löschen')}</button>
        <button class="panel-primary" type="submit">${t('Enregistrer','Speichern')}</button>
      </div>`
    const remove = form.querySelector('.review-controls [type=button]')
    const mediaBox = form.querySelector('.news-media')
    const fileInput = form.elements.media
    const imageField = form.elements.image
    async function resize(file) {
      const bitmap = await createImageBitmap(file)
      const source = bitmap.width / bitmap.height
      const w = source > 9 / 16 ? Math.round(bitmap.height * 9 / 16) : bitmap.width
      const h = source > 9 / 16 ? bitmap.height : Math.round(bitmap.width * 16 / 9)
      const scale = Math.min(1, 720 / w)
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
      canvas.getContext('2d').drawImage(bitmap,
        (bitmap.width - w) / 2, (bitmap.height - h) / 2, w, h,
        0, 0, canvas.width, canvas.height)
      const blob = await new Promise(done => canvas.toBlob(done, 'image/webp', 0.82))
      return new Promise(done => {
        const reader = new FileReader()
        reader.onload = () => done(reader.result.split(',')[1])
        reader.readAsDataURL(blob)
      })
    }
    fileInput.onchange = async () => {
      if (!fileInput.files[0]) return
      fileInput.disabled = true
      try {
        const data = await resize(fileInput.files[0])
        const { id: mediaId } = await save('media', { mime:'image/webp', data })
        imageField.value = mediaId
        mediaBox.querySelector('img').src = `data:image/webp;base64,${data}`
        mediaBox.hidden = false
      } catch (error) { fail(error) }
      finally { fileInput.disabled = false; fileInput.value = '' }
    }
    mediaBox.querySelector('.media-del').onclick = () => {
      imageField.value = ''
      mediaBox.hidden = true
    }
    if (item.image) media(item.image).then(m => {
      mediaBox.querySelector('img').src = `data:${m.mime};base64,${m.data}`
      mediaBox.hidden = false
    }).catch(() => {})
    remove.onclick = async () => {
      if (!id) return form.remove()
      if (!confirm(t('Supprimer cette actualité ?','Diesen Beitrag löschen?'))) return
      remove.disabled = true
      try { await save('news', { id, delete:true }); form.remove() }
      catch (error) { fail(error) }
      finally { remove.disabled = false }
    }
    handleSave(form, t, fail, async () => {
      const fields = Object.fromEntries(new FormData(form))
      fields.published = form.elements.published.checked
      fields.image = fields.image ? Number(fields.image) : null
      fields.body_de = fields.body_de.trim()
      fields.title_de = fields.title_de.trim()
      if (!!fields.title_de !== !!fields.body_de) {
        const missing = fields.title_de ? form.elements.body_de : form.elements.title_de
        missing.setCustomValidity(t('Complète la traduction allemande ou vide les deux champs.', 'Übersetzung ergänzen oder beide Felder leeren.'))
        missing.reportValidity()
        missing.setCustomValidity('')
        throw new Error('invalid')
      }
      remove.disabled = true
      try { id = (await save('news', { id, ...fields })).id }
      finally { remove.disabled = false }
    })
    return form
  }
  for (const item of news) list.append(editor(item))
  root.querySelector('.panel-primary').onclick = () => {
    const form = editor()
    list.prepend(form)
    form.elements.title_fr.focus()
  }
}

export function renderSettings({ root, title, t, catalog, weekdays, services, save, fail, html }) {
  const serviceCard = (s = {}) => `<div class="service-card" data-id="${s.id ?? ''}">
      <div class="svc-head">
        <input class="svc-title" data-f="title_fr" maxlength="160" required
          placeholder="${t('Nom (FR)','Name (FR)')}" value="${html(s.title_fr)}">
        <button type="button" class="svc-del" title="${t('Supprimer','Löschen')}">−</button>
      </div>
      <input class="svc-line" data-f="title_de" maxlength="160" required
        placeholder="${t('Nom (DE)','Name (DE)')}" value="${html(s.title_de)}">
      ${['fr','de'].map(lang => `<label>${t('Description','Beschreibung')} ${lang.toUpperCase()}
        <textarea class="svc-line" data-f="details_${lang}" rows="4" maxlength="1000">${html(s['details_'+lang])}</textarea></label>`).join('')}
      <div class="svc-nums">
        <label>${t('Durée','Dauer')}<input data-f="duration" type="number" min="5" max="1440" step="5" value="${s.duration ?? 60}" required> min</label>
        <label>${t('Prix','Preis')}<input data-f="price" type="number" min="0" max="10000" step=".01" value="${s.price_centimes != null ? s.price_centimes / 100 : 120}" required> CHF</label>
        <label>${t('Ordre','Reihenfolge')}<input data-f="position" type="number" min="0" value="${s.position ?? 999}" required></label>
        <label class="svc-active"><input data-f="active" type="checkbox" ${s.active !== 0 ? 'checked' : ''}> ${t('Active','Aktiv')}</label>
      </div>
    </div>`

  root.innerHTML = `<form class="admin-panel">
    <div class="panel-head"><h3>${title}</h3><span role="status"></span>
      <button class="panel-primary" type="submit">${t('Enregistrer','Speichern')}</button>
    </div>
    <div class="panel-scroll"><div class="settings-grid">
      <section>
        <h4>${t('Prestations','Behandlungen')}</h4>
        <p>${t('Nom et description dans les deux langues, durée et prix. Supprimer une prestation liée à des rendez-vous l’archive sans effacer l’historique.',
          'Name und Beschreibung in beiden Sprachen, Dauer und Preis. Behandlungen mit Terminen werden archiviert.')}</p>
        <div class="service-cards">${services.map(s => serviceCard(s)).join('')}</div>
        <button type="button" class="add-service">＋ ${t('Ajouter une prestation','Behandlung hinzufügen')}</button>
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
      <section class="donation-settings">
        <h4>${t('Don « pour le secret »','Spende «für das Geheimnis»')}</h4>
        <p>${t('IBAN affiché publiquement via le lien de navigation. Laisse vide pour masquer le lien.',
          'IBAN wird öffentlich über den Navigationslink angezeigt. Leer lassen, um den Link zu verbergen.')}</p>
        <label>IBAN <input name="donation_iban" maxlength="64" autocomplete="off"
          placeholder="CH93 0076 2011 6238 5295 7" value="${html(catalog.config?.donation_iban || '')}"></label>
        <label>${t('Texte FR (facultatif)','Text FR (optional)')}<input name="donation_text_fr" maxlength="500"
          value="${html(catalog.config?.donation_text_fr || '')}"></label>
        <label>${t('Texte DE (facultatif)','Text DE (optional)')}<input name="donation_text_de" maxlength="500"
          value="${html(catalog.config?.donation_text_de || '')}"></label>
      </section>
    </div></div></form>`
  const form = root.querySelector('form')
  const cardsContainer = form.querySelector('.service-cards')
  const removedIds = []
  form.querySelector('.add-service').onclick = () => {
    const div = document.createElement('div')
    div.innerHTML = serviceCard({})
    const card = div.firstElementChild
    bindCard(card)
    cardsContainer.append(card)
    card.querySelector('.svc-title').focus()
    form.oninput()
  }
  function bindCard(card) {
    card.querySelector('.svc-del').onclick = () => {
      if (card.dataset.id) {
        removedIds.push(Number(card.dataset.id))
        card.classList.add('removed')
      } else card.remove()
      form.oninput()
    }
  }
  cardsContainer.querySelectorAll('.service-card').forEach(bindCard)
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
    const items = [...cardsContainer.querySelectorAll('.service-card:not(.removed)')].map(card => {
      const field = f => card.querySelector(`[data-f="${f}"]`)
      return {
        id: card.dataset.id ? Number(card.dataset.id) : undefined,
        title_fr: field('title_fr').value.trim(),
        title_de: field('title_de').value.trim(),
        details_fr: field('details_fr').value.trim(),
        details_de: field('details_de').value.trim(),
        duration: Math.round(field('duration').valueAsNumber),
        price_centimes: Math.round(field('price').valueAsNumber * 100),
        position: Math.round(field('position').valueAsNumber),
        active: field('active').checked
      }
    })
    if (items.some(i => !i.title_fr || !i.title_de)) throw new Error('invalid')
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
    const saved = await save('services', { items, remove: removedIds })
    if (saved?.services) {
      removedIds.length = 0
      cardsContainer.innerHTML = saved.services.map(s => serviceCard(s)).join('')
      cardsContainer.querySelectorAll('.service-card').forEach(bindCard)
    }
    await save('settings', { hours,
      donation_iban: form.elements.donation_iban.value.trim(),
      donation_text_fr: form.elements.donation_text_fr.value.trim(),
      donation_text_de: form.elements.donation_text_de.value.trim() })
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
      <span>${date.format(r.created * 1000)}${r.source ? ` · ${html(r.source)}` : ''}</span>
      ${stars((r.result + r.atmosphere + r.welcome) / 3)}</div>
      <div class="scores">${[r.result,r.atmosphere,r.welcome].map((score,i) => `<span>${criteria[i]} · ${score}/5</span>`).join('')}</div>
      <p>${html(r.comment)}</p>
      <label>${t('Réponse du cabinet','Antwort der Praxis')}<input maxlength="600" name="reply" value="${html(r.reply)}"></label>
      <div class="review-controls"><label><input type="checkbox" name="publish" ${r.published ? 'checked' : ''}>
        ${t('Publier sur le site','Auf der Website veröffentlichen')}</label>
        <span role="status"></span>
        <button type="button" class="review-del">${t('Supprimer','Löschen')}</button>
        <button type="submit" class="panel-primary">${t('Enregistrer','Speichern')}</button></div>`
    form.querySelector('.review-del').onclick = async () => {
      if (!confirm(t('Supprimer définitivement cet avis ?','Bewertung endgültig löschen?'))) return
      try {
        await save('moderate', { id: r.id, delete: true })
        reviews.splice(reviews.indexOf(r), 1)
        form.remove()
        filter(current)
      } catch (error) { fail(error) }
    }
    handleSave(form, t, fail, async () => {
      const publish = form.elements.publish.checked
      await save('moderate', { id:r.id, reply:form.elements.reply.value, publish })
      r.published = Number(publish)
      filter(current)
    })
    list.append(form)
  }
  filter(current)
}

export function renderGuides({ root, title, t, config, save, fail, html }) {
  let stored = []
  try { stored = JSON.parse(config?.guides || '[]') } catch { stored = [] }
  const guideCard = (g = {}) => `<div class="service-card">
      <div class="svc-head">
        <input class="svc-title" data-f="title_fr" maxlength="160" required
          placeholder="${t('Titre (FR)','Titel (FR)')}" value="${html(g.title_fr)}">
        <button type="button" class="svc-del" title="${t('Supprimer','Löschen')}">−</button>
      </div>
      <input class="svc-line" data-f="title_de" maxlength="160"
        placeholder="${t('Titre (DE, facultatif — repli sur FR)','Titel (DE, optional — FR-Fallback)')}" value="${html(g.title_de)}">
      <div class="svc-nums guide-links">
        <label>${t('Lien FR','Link FR')}<input data-f="href_fr" maxlength="200" required
          placeholder="/page/" value="${html(g.href_fr)}"></label>
        <label>${t('Lien DE','Link DE')}<input data-f="href_de" maxlength="200"
          placeholder="/de/seite/" value="${html(g.href_de)}"></label>
      </div>
      ${['fr','de'].map(lang => `<label>${t('Texte','Text')} ${lang.toUpperCase()}${lang === 'de' ? ` ${t('(facultatif)','(optional)')}` : ''}
        <textarea class="svc-line" data-f="desc_${lang}" rows="3" maxlength="500" ${lang === 'fr' ? 'required' : ''}>${html(g['desc_' + lang])}</textarea></label>`).join('')}
    </div>`

  root.innerHTML = `<form class="admin-panel guide-panel">
    <div class="panel-head"><h3>${title}</h3><span role="status"></span>
      <button class="panel-primary" type="submit">${t('Enregistrer','Speichern')}</button>
    </div>
    <div class="panel-scroll"><div class="settings-grid">
      <section>
        <h4>${t('Cartes « Découvrir nos approches »','Karten «Unsere Behandlungen»')}</h4>
        <p>${t('Titre, texte et lien de chaque carte de la page d’accueil et du pied de page. Sans texte ou lien allemand, la version française s’affiche. Retirer toutes les cartes masque la section.',
          'Titel, Text und Link jeder Karte auf der Startseite und im Footer. Ohne deutschen Text oder Link erscheint die französische Version. Werden alle Karten entfernt, wird der Abschnitt ausgeblendet.')}</p>
        <div class="service-cards guide-cards">${stored.map(g => guideCard(g)).join('')}</div>
        <button type="button" class="add-service">＋ ${t('Ajouter une carte','Karte hinzufügen')}</button>
      </section>
    </div></div></form>`
  const form = root.querySelector('form')
  const cardsContainer = form.querySelector('.guide-cards')
  function bindCard(card) {
    card.querySelector('.svc-del').onclick = () => { card.remove(); form.oninput() }
  }
  cardsContainer.querySelectorAll('.service-card').forEach(bindCard)
  form.querySelector('.add-service').onclick = () => {
    const div = document.createElement('div')
    div.innerHTML = guideCard({})
    const card = div.firstElementChild
    bindCard(card)
    cardsContainer.append(card)
    card.querySelector('.svc-title').focus()
    form.oninput()
  }
  handleSave(form, t, fail, async () => {
    const guides = [...cardsContainer.querySelectorAll('.service-card')].map(card => {
      const field = f => card.querySelector(`[data-f="${f}"]`).value.trim()
      return Object.fromEntries(['href_fr','href_de','title_fr','title_de','desc_fr','desc_de']
        .map(f => [f, field(f)]))
    }).filter(g => g.title_fr || g.href_fr)
    await save('guides', { guides })
  })
}
