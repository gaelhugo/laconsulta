import { clock } from './schedule.js'

export function createEntryDialog({ t, html, call, load, serviceTitle, errors, kinds, longDate, saved }) {
  const cancel = t('Fermer','Schliessen')
  const editLabel = t('Modifier','Ändern')
  const release = t('Libérer la plage','Zeitraum freigeben')
  const allDay = t('Toute la journée','Ganztägig')
  function open(title, body) {
    const dialog = document.createElement('dialog')
    dialog.className = 'event-dialog'
    dialog.setAttribute('aria-labelledby', 'event-title')
    dialog.innerHTML = `<div class="event-title"><h3 id="event-title">${html(title)}</h3>
      <button aria-label="${cancel}" data-close>✕</button></div>${body}<p role="alert"></p>`
    document.querySelector('.planner').append(dialog)
    dialog.querySelectorAll('[data-close]').forEach(button => { button.onclick = () => dialog.close() })
    dialog.onclose = () => dialog.remove()
    dialog.showModal()
    return dialog
  }

  async function update(dialog, action, fields, day) {
    const buttons = dialog.querySelectorAll('button')
    buttons.forEach(button => { button.disabled = true })
    try {
      await call(action, fields)
      dialog.close()
      if (document.querySelector('.planner[open]')) await saved(day)
    } catch (error) {
      if (error.message === 'login') {
        dialog.close()
        return load()
      }
      const message = error.message === 'slot_conflict'
        ? t('Plage occupée ou modifiée. Aucune modification enregistrée. Vérifie les dates et les rendez-vous existants.',
          'Zeitraum belegt oder geändert. Keine Änderung gespeichert. Daten und Termine prüfen.')
        : errors[error.message] || errors.offline
      dialog.querySelector('[role=alert]').textContent = message
      buttons.forEach(button => { button.disabled = false })
    }
  }

  function edit({ day, start = 540, end = 600, full = false, entry }) {
    const moving = entry?.kind === 'booking'
    const manual = entry?.kind === 'manual'
    const dialog = open(moving ? t('Déplacer le rendez-vous','Termin verschieben') :
      entry ? `${editLabel} · ${kinds[entry.kind]}` : t('Nouvelle plage','Neuer Zeitraum'), `<form>
      ${entry ? '' : `<label>Type<select name="kind"><option value="block">${kinds.block}</option>
        <option value="manual">${kinds.manual}</option></select></label>`}
      ${moving ? '' : `<label id="entry-name">${t('Motif (facultatif)','Grund (optional)')}
        <input name="name" maxlength="80" value="${html(entry?.first_name)}"></label>
        <div id="entry-contact" hidden>
          <label>${t('E-mail du client (facultatif)','E-Mail der Kundschaft (optional)')}
            <input name="email" type="email" maxlength="254" autocomplete="off" value="${html(entry?.email)}"></label>
          <label>${t('Langue des e-mails','E-Mail-Sprache')}
            <select name="lang"><option value="fr">Français</option>
              <option value="de" ${(entry?.lang || document.documentElement.lang) === 'de' ? 'selected' : ''}>Deutsch</option></select></label>
        </div>
        <label id="entry-full"><input type="checkbox" name="full" ${full ? 'checked' : ''}> ${allDay}</label>`}
      <div class="date-pair"><label>${moving ? 'Date' : t('Du','Von')}
        <input name="first" type="date" required value="${day}"></label>
        ${moving ? '' : `<label>${t('Au (inclus)','Bis (inkl.)')}<input name="last" type="date" required min="${day}" value="${entry?.last_day || day}"></label>`}
      </div>
      <div class="date-pair" id="times"><label>${t('Début','Beginn')}
        <input name="start" type="time" value="${clock(start)}" required></label>
        ${moving ? '' : `<label>${t('Fin','Ende')}<input name="end" type="time" required value="${clock(end%1440)}"></label>`}
      </div>
      <p class="hint"></p>
      <div class="event-actions"><button type="button" data-close>${cancel}</button>
        <button type="submit" class="save-entry">${t('Enregistrer','Speichern')}</button></div>
      </form>`)
    const form = dialog.querySelector('form')
    const { kind, first, last, full:check, start:begin, end:finish } = form.elements
    function refresh() {
      const hint = dialog.querySelector('.hint')
      if (moving) {
        hint.textContent = t('Le client recevra un e-mail de modification.', 'Die Änderung wird per E-Mail mitgeteilt.')
        return
      }
      const appointment = manual || kind?.value === 'manual'
      dialog.querySelector('#entry-contact').hidden = form.elements.email.disabled = !appointment
      if (appointment) check.checked = false
      dialog.querySelector('#entry-name').firstChild.textContent = appointment ?
        t('Nom ou référence','Name oder Referenz') : t('Motif (facultatif)','Grund (optional)')
      dialog.querySelector('#entry-full').hidden = appointment
      last.parentElement.hidden = last.disabled = appointment
      last.min = first.value
      if (last.value < first.value) last.value = first.value
      dialog.querySelector('#times').hidden = begin.disabled = finish.disabled = check.checked
      hint.textContent = appointment
        ? t('Avec une adresse e-mail : confirmation, rappel 24 h avant et demande d’avis une fois la séance marquée effectuée. Pause de 30 min entre clients.',
          'Mit E-Mail-Adresse: Bestätigung, Erinnerung 24 Stunden vorher und Bewertungsanfrage nach dem Markieren als erfolgt. 30 Min. Pause zwischen Terminen.')
        : check.checked ? t('Chaque journée sélectionnée sera bloquée.', 'Alle ausgewählten Tage werden gesperrt.')
          : t('La même plage sera bloquée chaque jour sélectionné. Fin à 00:00 = minuit.',
            'Gleicher Zeitraum an jedem gewählten Tag. Ende 00:00 = Mitternacht.')
    }
    form.onchange = refresh
    refresh()
    form.onsubmit = event => {
      event.preventDefault()
      if (moving) return update(dialog, 'move', {
        id:entry.id, version:entry.version, date:first.value, time:begin.value
      }, first.value)
      const type = entry?.kind || kind.value
      const until = finish.value === '00:00' ? '24:00' : finish.value
      if (!check.checked && until <= begin.value) {
        dialog.querySelector('[role=alert]').textContent = t('La fin doit suivre le début.', 'Ende muss nach Beginn liegen.')
        return
      }
      return update(dialog, entry ? 'editBlock' : 'block', {
        id:entry?.id, version:entry?.version, kind:type, name:form.elements.namedItem('name').value.trim(),
        ...(type === 'manual' ? { email:form.elements.email.value.trim(), lang:form.elements.lang.value } : {}),
        first:first.value, last:type === 'manual' ? first.value : last.value,
        full:check.checked, start:begin.value, end:until
      }, first.value)
    }
  }

  function inspect(a) {
    const booking = a.kind === 'booking'
    const confirmed = a.status === 'confirmed'
    const full = a.start_min === 0 && a.end_min === 1440
    const past = booking && a.starts_at + (a.end_min - a.start_min) * 60 <= Date.now()/1000
    const title = a.attended ? kinds.attended : !confirmed ? kinds.pending : kinds[a.kind]
    const first = longDate.format(new Date(a.first_day))
    const last = longDate.format(new Date(a.last_day))
    const range = first === last ? first : `${first} – ${last}`
    const time = full ? allDay : `${clock(a.start_min)} – ${clock(a.end_min)}`
    const dialog = open(title, `<p><strong>${range}</strong><br>${time} · Europe/Zurich</p>
      ${booking ? `<p>${html(serviceTitle(a.service_id))} · ${a.price_centimes / 100} CHF</p>` : ''}
      <p>${html(a.first_name)} ${html(a.last_name)}<br>${html(a.phone)} ${html(a.email)}</p>
      <div class="event-actions"></div>`)
    const actions = dialog.querySelector('.event-actions')
    function add(label, handler, style) {
      const button = document.createElement('button')
      button.textContent = label
      button.className = style
      button.onclick = handler
      actions.append(button)
    }
    if (a.attended) return
    const run = action => update(dialog, action, { id:a.id, version:a.version })
    if (confirmed && !past) add(editLabel, () => {
      dialog.close()
      edit({ day:a.first_day, start:a.start_min, end:a.end_min, full, entry:a })
    }, 'edit-entry')
    if (confirmed && a.kind !== 'block') {
      const label = a.email ? t('Séance effectuée · demander un avis','Erfolgt · Bewertung anfragen') : t('Séance effectuée','Erfolgt')
      add(label, () => {
        const prompt = a.email
          ? t(`Envoyer une invitation à laisser un avis à ${a.email} ?`, `Bewertungsanfrage an ${a.email} senden?`)
          : t('Marquer la séance comme effectuée sans envoyer d’e-mail ?', 'Termin ohne E-Mail als erfolgt markieren?')
        if (confirm(prompt)) run('attended')
      }, 'save-entry')
    }
    const remove = a.kind !== 'block' ? t('Annuler le rendez-vous','Termin absagen') : release
    add(remove, () => {
      if (confirm(`${remove} ?\n${range} · ${time}`)) run('cancel')
    }, 'remove-entry')
  }
  return { edit, inspect }
}
