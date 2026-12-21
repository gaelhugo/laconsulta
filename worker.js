import { available, clock } from './schedule.js'
import { address, check, dayOf, digest, instant, issue, minute, now, sql, text, throttle } from './server/common.js'
import { flush, loginMail, mailConfigured, mailFailure, ready, scheduled } from './server/mail.js'
import { gate } from './server/preview.js'

const session = '__Host-consulta'
const cookie = (token, age) => `${session}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${age}`
const admins = env => env.ADMINS.split(',').map(email => email.trim().toLowerCase())
const publicReview = 'alias,result,atmosphere,welcome,comment,created,reply'

async function slots(env, date, service, exclude = 0, admin = false) {
  const weekday = dayOf(date)
  const [care, hours, blocks] = await env.DB.batch([
    sql(env, 'SELECT * FROM services WHERE id=?', service),
    sql(env, 'SELECT start_min,end_min FROM opening_hours WHERE weekday=? ORDER BY start_min', weekday),
    sql(env, `SELECT first_day AS first,last_day AS last,start_min AS start,end_min AS end,
      kind <> 'block' AS appointment FROM active_agenda WHERE ? BETWEEN first_day AND last_day AND id<>?`, date, exclude)
  ])
  const item = care.results[0]
  check(item, 'unknown_service', 404)
  const windows = hours.results.map(row => [row.start_min, row.end_min])
  const times = available(date, item.duration, blocks.results, Date.now() - (admin ? 86400000 : 0), windows)
  return { item, times }
}

async function publicData(env) {
  const [services, hours, reviews] = await env.DB.batch([
    sql(env, 'SELECT * FROM services ORDER BY id'),
    sql(env, 'SELECT * FROM opening_hours ORDER BY weekday,start_min'),
    sql(env, `SELECT ${publicReview} FROM reviews WHERE published=1 ORDER BY created DESC LIMIT 100`)
  ])
  return { services: services.results, hours: hours.results, reviews: reviews.results, ready: ready(env), adminReady:mailConfigured(env) }
}

async function hold(env, b) {
  check(b.accept === true && ['fr','de'].includes(b.lang))
  const email = address(b.email)
  const phone = text(b.phone, 32)
  check(/^\+?[\d ()-]+$/.test(phone) && phone.replace(/\D/g, '').length >= 7)
  const start = minute(b.time)
  const { item, times } = await slots(env, b.date, b.service)
  check(times.includes(start), 'slot_conflict', 409)
  await throttle(env, `hold:${email}`, 3)
  return sql(env, `INSERT INTO agenda(kind,first_day,last_day,start_min,end_min,service_id,
    status,expires_at,first_name,last_name,email,phone,lang,price_centimes,starts_at)
    VALUES ('booking',?,?,?,?,?,'pending',unixepoch()+900,?,?,?,?,?,?,?) RETURNING id`,
  b.date, b.date, start, start + item.duration, item.id, text(b.first), text(b.last),
  email, phone, b.lang, item.price_centimes, instant(b.date, start)).first()
}

async function appointment(env, token, purpose) {
  const a = await sql(env, `SELECT a.*, EXISTS(SELECT 1 FROM reviews WHERE appointment=a.id) AS reviewed
    FROM active_agenda a JOIN access_links l ON l.appointment=a.id
    WHERE l.digest=? AND l.purpose=? AND l.expires>unixepoch() AND a.status=?`,
  await digest(text(token)), purpose, purpose === 'confirm' ? 'pending' : 'confirmed').first()
  check(a, 'expired', 410)
  return a
}

async function modify(env, a, b, admin) {
  check(!a.attended && a.status === 'confirmed', 'expired', 410)
  check(admin || a.starts_at - now() >= 172800, 'late', 409)
  let statement
  if (b.action === 'cancel') {
    statement = sql(env, `UPDATE agenda SET status='cancelled',version=version+1
      WHERE id=? AND version=? RETURNING id`, a.id, a.version)
  } else {
    check(b.action === 'move')
    const start = minute(b.time)
    const { item, times } = await slots(env, b.date, a.service_id, a.id, admin)
    check(times.includes(start), 'slot_conflict', 409)
    statement = sql(env, `UPDATE agenda SET first_day=?,last_day=?,start_min=?,end_min=?,starts_at=?,version=version+1
      WHERE id=? AND version=? RETURNING id`, b.date, b.date, start, start + item.duration,
    instant(b.date, start), a.id, a.version)
  }
  check(await statement.first(), 'slot_conflict', 409)
}

async function settings(env, b) {
  check(Array.isArray(b.prices) && b.prices.length === 6 && Array.isArray(b.hours) && b.hours.length <= 42)
  const statements = b.prices.map((price, i) => {
    check(Number.isInteger(price) && price >= 0 && price <= 1000000)
    return sql(env, 'UPDATE services SET price_centimes=? WHERE id=?', price, i + 1)
  })
  statements.push(sql(env, 'DELETE FROM opening_hours'))
  const ends = Array(7).fill(0)
  for (const window of b.hours) {
    const { weekday, start_min: start, end_min: end } = window
    check([weekday,start,end].every(Number.isInteger) && start >= ends[weekday] &&
      start % 15 === 0 && end > start && end <= 1440)
    ends[weekday] = end
    statements.push(sql(env, 'INSERT INTO opening_hours VALUES(?,?,?)', weekday, start, end))
  }
  await env.DB.batch(statements)
}

async function adminAction(env, b, ctx) {
  if (b.action === 'list') {
    dayOf(b.from)
    dayOf(b.to)
    check(b.to >= b.from && Date.parse(b.to) - Date.parse(b.from) <= 42 * 86400000)
    const [agenda, reviews, failures, hours] = await env.DB.batch([
      sql(env, `SELECT * FROM active_agenda WHERE last_day>=? AND first_day<=? ORDER BY first_day,start_min`, b.from, b.to),
      sql(env, 'SELECT * FROM reviews ORDER BY published,created DESC LIMIT 100'),
      sql(env, 'SELECT count(*) AS total FROM outbox WHERE attempts>0 AND due<=unixepoch()'),
      sql(env, 'SELECT * FROM opening_hours ORDER BY weekday, start_min')
    ])
    return { agenda: agenda.results, reviews: reviews.results, retries: failures.results[0].total, hours: hours.results }
  }
  if (b.action === 'settings') {
    await settings(env, b)
  } else if (b.action === 'moderate') {
    const reply = b.reply ? text(b.reply, 600) : ''
    await sql(env, 'UPDATE reviews SET published=?,reply=? WHERE appointment=?', b.publish ? 1 : 0, reply, b.id).run()
  } else if (b.action === 'block' || b.action === 'editBlock') {
    dayOf(b.first)
    dayOf(b.last)
    check(b.last >= b.first && ['block','salonkee'].includes(b.kind))
    check(b.kind !== 'salonkee' || (b.last === b.first && !b.full))
    const start = b.full ? 0 : minute(b.start)
    const end = b.full || b.end === '24:00' ? 1440 : minute(b.end)
    check(end > start)
    const name = b.name ? text(b.name) : null
    if (b.action === 'editBlock') {
      // One atomic edit: a conflicting move must leave the original block intact.
      check(await sql(env, `UPDATE agenda SET first_day=?,last_day=?,start_min=?,end_min=?,first_name=?,version=version+1
        WHERE id=? AND version=? AND kind=? AND status='confirmed' RETURNING id`,
      b.first, b.last, start, end, name, b.id, b.version, b.kind).first(), 'slot_conflict', 409)
    } else {
      await sql(env, `INSERT INTO agenda(kind,first_day,last_day,start_min,end_min,first_name)
        VALUES(?,?,?,?,?,?)`, b.kind, b.first, b.last, start, end, name).run()
    }
  } else {
    const a = await sql(env, 'SELECT * FROM active_agenda WHERE id=?', b.id).first()
    check(a && a.version === b.version, 'slot_conflict', 409)
    if (a.kind !== 'booking' || a.status === 'pending') {
      check(b.action === 'cancel')
      check(await sql(env, `UPDATE agenda SET status='cancelled',version=version+1
        WHERE id=? AND version=? RETURNING id`, a.id, a.version).first(), 'slot_conflict', 409)
    } else {
      if (b.action === 'attended') {
        check(!a.attended && a.starts_at + (a.end_min - a.start_min) * 60 <= now())
        check(await sql(env, `UPDATE agenda SET attended=1,version=version+1
          WHERE id=? AND version=? RETURNING id`, a.id, a.version).first(), 'slot_conflict', 409)
      } else await modify(env, a, b, true)
      ctx.waitUntil(flush(env, a.id))
    }
  }
  return { ok: true }
}

async function route(request, env, ctx, headers) {
  const url = new URL(request.url)
  const path = url.pathname
  if (request.method === 'GET' && path === '/api/catalog') return publicData(env)
  if (request.method === 'GET' && path === '/api/availability') {
    const date = url.searchParams.get('date')
    const service = url.searchParams.get('service')
    const care = await sql(env, 'SELECT id FROM services WHERE slug=?', service).first()
    check(care, 'unknown_service', 404)
    return { date, slots: (await slots(env, date, care.id)).times.map(clock) }
  }
  check(request.method === 'POST', 'method', 405)
  check(mailConfigured(env), 'offline', 503)
  check(request.headers.get('Origin') === env.PUBLIC_ORIGIN &&
    request.headers.get('Content-Type') === 'application/json', 'forbidden', 403)
  const raw = await request.text()
  check(raw.length <= 12000)
  const b = JSON.parse(raw)
  check(b && typeof b === 'object')
  const ip = request.headers.get('CF-Connecting-IP') || 'local'
  if (path === '/api/login') {
    await throttle(env, `login:${ip}`, 8)
    const email = address(b.email)
    if (admins(env).includes(email)) {
      await throttle(env, `login:${email}`, 4)
      ctx.waitUntil(loginMail(env, email).catch(error => console.error('Admin email failed', mailFailure(error))))
    }
  } else if (path === '/api/session') {
    const row = await sql(env, `DELETE FROM access_links WHERE digest=? AND purpose='login'
      AND expires>unixepoch() RETURNING admin`, await digest(text(b.token))).first()
    check(row && admins(env).includes(row.admin), 'expired', 410)
    const key = await issue(env, 'session', now() + 28800, null, row.admin)
    headers.set('Set-Cookie', cookie(key, 28800))
  } else if (path === '/api/admin') {
    const key = request.headers.get('Cookie')?.split(/;\s*/).find(s => s.startsWith(`${session}=`))
    check(key, 'login', 401)
    const hash = await digest(key.slice(session.length + 1))
    const row = await sql(env, `SELECT admin FROM access_links WHERE purpose='session'
      AND digest=? AND expires>unixepoch()`, hash).first()
    check(row && admins(env).includes(row.admin), 'login', 401)
    if (b.action !== 'logout') return adminAction(env, b, ctx)
    await sql(env, 'DELETE FROM access_links WHERE digest=?', hash).run()
    headers.set('Set-Cookie', cookie('', 0))
  } else if (path === '/api/book') {
    check(ready(env), 'offline', 503)
    await throttle(env, `book:${ip}`, 8)
    const a = await hold(env, b)
    ctx.waitUntil(flush(env, a.id))
  } else if (path === '/api/confirm') {
    const a = await appointment(env, b.token, 'confirm')
    const confirmed = await sql(env, `UPDATE agenda SET status='confirmed',expires_at=NULL,version=version+1
      WHERE id=? AND status='pending' AND expires_at>unixepoch() RETURNING id`, a.id).first()
    check(confirmed, 'expired', 410)
    ctx.waitUntil(flush(env, a.id))
  } else if (path === '/api/manage') {
    const a = await appointment(env, b.token, 'manage')
    if (b.action === 'view') {
      return { date: a.first_day, time: clock(a.start_min), service: a.service_id, version: a.version,
        review: !!a.attended && !a.reviewed, editable: a.starts_at - now() >= 172800 }
    }
    if (b.action === 'review') {
      check(a.attended && !a.reviewed && b.consent === true)
      check([b.result,b.atmosphere,b.welcome].every(n => Number.isInteger(n) && n > 0 && n <= 5))
      await sql(env, `INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment)
        VALUES(?,?,?,?,?,?)`, a.id, text(b.alias, 40), b.result, b.atmosphere, b.welcome, text(b.comment, 1000)).run()
    } else if (b.action === 'slots') {
      return { slots: (await slots(env, b.date, a.service_id, a.id)).times.map(clock) }
    } else {
      check(b.version === a.version, 'slot_conflict', 409)
      await modify(env, a, b, false)
      ctx.waitUntil(flush(env, a.id))
    }
  } else check(false, 'not_found', 404)
  return { ok: true }
}

export default {
  scheduled,
  async fetch(request, env, ctx) {
    const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
    if (new URL(request.url).pathname === '/api/catalog') {
      headers.set('Access-Control-Allow-Origin', 'https://laconsulta.ch')
    }
    try {
      const response = await gate(request, env)
      if (response) return response
      const data = await route(request, env, ctx, headers)
      return Response.json(data, { headers })
    } catch (e) {
      if (e.message.includes('slot_conflict')) return Response.json({ error: 'slot_conflict' }, { status: 409, headers })
      const status = e.status || (e instanceof SyntaxError ? 400 : 500)
      return Response.json({ error: e.status ? e.message : 'invalid' }, { status, headers })
    }
  }
}
