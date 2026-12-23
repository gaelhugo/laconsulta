import { clock } from '../schedule.js'
import { issue, now, sql } from './common.js'

const sender = 'reservation@laconsulta.ch'
export const mailConfigured = env => Boolean(env.PUBLIC_ORIGIN && (env.SMTP_PASSWORD || env.testMailer))
export const ready = env => mailConfigured(env) && (env.BOOKINGS_ENABLED === 'true' || !!env.testMailer)

// SMTP exceptions can include recipients, response text and login links. Never log them raw.
export function mailFailure(error) {
  const message = String(error?.message || '')
  const stage = /authentication|login|password|auth type/i.test(message) ? 'auth'
    : /timeout/i.test(message) ? 'timeout'
    : /socket|connect|proxy|network|TLS/i.test(message) ? 'connection'
    : /EHLO|HELO/i.test(message) ? 'greeting'
    : /base64|not a function|not defined/i.test(message) ? 'runtime'
    : /recipient|sender|mail from|rcpt|body|data/i.test(message) ? 'delivery' : 'unknown'
  return `${stage}:${message.match(/\b[45]\d{2}(?=[ -])/)?.[0] || 'no-code'}`
}

async function send(env, to, subject, text, attachments = []) {
  const message = { from: { name: 'La Consulta', email: sender }, to, subject, text, attachments }
  if (env.testMailer) return env.testMailer(message)
  const { WorkerMailer, LogLevel } = await import('worker-mailer')
  await WorkerMailer.send({
    host: 'mail.infomaniak.com', name: 'laconsulta.ch', port: 465, secure: true, startTls: false,
    credentials: { username: sender, password: env.SMTP_PASSWORD },
    logLevel: LogLevel.NONE, authType: 'plain', socketTimeoutMs: 12000
  }, message)
}

export async function loginMail(env, email) {
  const token = await issue(env, 'login', now() + 600, null, email)
  await send(env, email, 'La Consulta • Administration',
    `Connexion à usage unique, valable 10 minutes :\n${env.PUBLIC_ORIGIN}/#login=${token}\n\nSi vous n’avez pas demandé ce lien, ignorez ce message.`)
}

function calendar(a) {
  const utc = time => new Date(time * 1000).toISOString().replace(/[-:]/g, '').replace('.000', '')
  const content = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//La Consulta//FR', 'BEGIN:VEVENT',
    `UID:rdv-${a.id}@laconsulta.ch`, `SEQUENCE:${a.version}`, `DTSTAMP:${utc(now())}`,
    `DTSTART:${utc(a.starts_at)}`, `DTEND:${utc(a.starts_at + (a.end_min - a.start_min) * 60)}`,
    'SUMMARY:La Consulta', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n')
  return { filename: 'La-Consulta.ics', mimeType: 'text/calendar', content: btoa(content) }
}

async function deliver(env, job) {
  const a = await sql(env, 'SELECT * FROM agenda WHERE id=? AND version=?', job.appointment, job.version).first()
  if (!a || job.until_at <= now()) return
  const when = `${a.first_day.split('-').reverse().join('.')} · ${clock(a.start_min)} – ${clock(a.end_min)} (Europe/Zurich)`
  if (job.event === 'notify') {
    const action = a.status === 'cancelled' ? 'Annulation' : a.version === 1 ? 'Confirmation' : 'Modification'
    return send(env, sender, `La Consulta • ${action}`, `${when}\n${env.PUBLIC_ORIGIN}/#admin`)
  }
  const t = (fr, de) => a.lang === 'de' ? de : fr
  const subject = {
    verify: t('Confirme ton rendez-vous', 'Bitte bestätige deinen Termin'),
    confirm: t('Rendez-vous confirmé', 'Termin bestätigt'),
    cancel: t('Rendez-vous annulé', 'Termin abgesagt'),
    move: t('Rendez-vous modifié', 'Termin verschoben'),
    review: t('Ton avis sur La Consulta', 'Deine Bewertung für La Consulta'),
    '24h': t('Rappel de rendez-vous', 'Terminerinnerung')
  }[job.event]
  const lines = [subject, when]
  if (a.kind !== 'booking' && job.event !== 'review' && job.event !== 'cancel') {
    lines.push(t('Pour modifier ou annuler ce rendez-vous, réponds à cet e-mail.',
      'Um diesen Termin zu ändern oder abzusagen, antworte auf diese E-Mail.'))
  } else if (job.event !== 'cancel') {
    const verify = job.event === 'verify'
    const action = verify ? 'confirm' : 'manage'
    const expires = job.event === 'review' ? Math.max(now(), a.starts_at) + 30 * 86400 : a.starts_at + 30 * 86400
    const token = await issue(env, action, verify ? a.expires_at : expires, a.id)
    if (job.event !== 'review') {
      if (a.service_id !== 2) lines.push('La Maison Bleue, Impasse des Dentellières 3, 1700 Fribourg')
      lines.push(`${a.price_centimes / 100} CHF · ${t('Espèces ou TWINT', 'Bar oder TWINT')}`,
        t('Annulation à moins de 48 h : montant intégral dû.', 'Absage unter 48 Stunden: voller Betrag fällig.'))
    }
    lines.push(verify ? t('Confirmer sous 15 minutes :', 'Innerhalb von 15 Minuten bestätigen:')
      : job.event === 'review' ? t('Donner ton avis :', 'Bewertung abgeben:')
        : t('Gérer ton rendez-vous :', 'Termin verwalten:'),
    `${env.PUBLIC_ORIGIN}/?lang=${a.lang}#${action}=${token}`)
  }
  const attachments = ['move', 'confirm'].includes(job.event) ? [calendar(a)] : []
  await send(env, a.email, `La Consulta • ${subject}`, lines.join('\n\n'), attachments)
}

export async function flush(env, appointment = null) {
  if (!ready(env)) return
  // Atomically lease a small batch so a cron and a request cannot both send it.
  const { results } = await sql(env, `UPDATE outbox SET due=unixepoch()+300, attempts=attempts+1
    WHERE id IN (SELECT id FROM outbox WHERE due<=unixepoch() AND until_at>unixepoch()
      AND (? IS NULL OR appointment=?) ORDER BY due LIMIT 3) RETURNING *`, appointment, appointment).all()
  for (const job of results) {
    try {
      await deliver(env, job)
      await sql(env, 'DELETE FROM outbox WHERE id=? AND appointment=? AND version=? AND event=?',
        job.id, job.appointment, job.version, job.event).run()
    } catch (error) {
      console.error('Mail delivery failed; retry scheduled', job.event, mailFailure(error))
    }
  }
}

export async function scheduled(_event, env) {
  await env.DB.batch([
    sql(env, 'DELETE FROM access_links WHERE expires<=unixepoch()'),
    sql(env, 'DELETE FROM throttles WHERE expires<=unixepoch()'),
    sql(env, 'DELETE FROM outbox WHERE until_at<=unixepoch()'),
    sql(env, "DELETE FROM agenda WHERE status='pending' AND expires_at<=unixepoch()"),
    sql(env, `DELETE FROM media WHERE created < unixepoch()-86400
      AND id NOT IN (SELECT image FROM news WHERE image IS NOT NULL)`)
  ])
  await flush(env)
}
