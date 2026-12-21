import { clock } from '../schedule.js'

export const now = () => Math.floor(Date.now() / 1000)
export const sql = (env, statement, ...args) => env.DB.prepare(statement).bind(...args)
export function check(condition, error = 'invalid', status = 400) {
  if (!condition) throw Object.assign(new Error(error), { status })
}

export function text(value, max = 80) {
  check(typeof value === 'string' && value.trim() && value.length <= max && !/[\x00-\x1f]/.test(value))
  return value.trim()
}

export function address(value) {
  const email = text(value, 254).toLowerCase()
  check(/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email))
  return email
}

export function dayOf(date) {
  const d = new Date(date)
  check(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === date)
  return d.getUTCDay()
}

export function minute(time) {
  check(typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time))
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
}

const zurich = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Zurich', dateStyle: 'short', timeStyle: 'short'
})
// Consultations take place during daytime, outside DST transition hours.
export function instant(date, start) {
  const wall = `${date} ${clock(start)}`
  const guess = Date.parse(`${date}T${clock(start)}:00Z`)
  const offset = Date.parse(zurich.format(guess).replace(' ', 'T') + ':00Z') - guess
  check(zurich.format(guess - offset) === wall)
  return (guess - offset) / 1000
}

export async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('')
}

export async function issue(env, purpose, expires, appointment = null, admin = null) {
  const token = crypto.randomUUID() + crypto.randomUUID()
  await sql(env, `INSERT INTO access_links(digest,purpose,expires,appointment,admin)
    VALUES(?,?,?,?,?)`, await digest(token), purpose, expires, appointment, admin).run()
  return token
}

export async function throttle(env, key, max) {
  const bucket = await digest(`${Math.floor(now() / 900)}:${key}`)
  const hit = await sql(env, `INSERT INTO throttles VALUES(?,1,unixepoch()+900)
    ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits`, bucket, max).first()
  check(hit, 'rate_limit', 429)
}
