import { available, clock } from './schedule.js'
import { address, check, dayOf, digest, instant, issue, minute, now, sql, text, throttle } from './server/common.js'
import { flush, loginMail, mailConfigured, mailFailure, ready, scheduled } from './server/mail.js'
import { gate } from './server/preview.js'

const session = '__Host-consulta'
const cookie = (token, age) => `${session}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${age}`
const admins = env => env.ADMINS.split(',').map(email => email.trim().toLowerCase())
// The original agenda CHECK constraint uses this value for manual appointments.
const manualKind = 'manual'
const publicReview = 'alias,result,atmosphere,welcome,comment,created,reply,source'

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
  const [services, hours, reviews, config, news] = await env.DB.batch([
    sql(env, 'SELECT * FROM services WHERE active=1 ORDER BY position,id'),
    sql(env, 'SELECT * FROM opening_hours ORDER BY weekday,start_min'),
    sql(env, `SELECT ${publicReview} FROM reviews WHERE published=1 ORDER BY created DESC LIMIT 100`),
    sql(env, 'SELECT key,value FROM settings'),
    sql(env, 'SELECT * FROM news WHERE published=1 ORDER BY day DESC,id DESC')
  ])
  return { services: services.results, hours: hours.results, reviews: reviews.results,
    news: news.results, config: Object.fromEntries(config.results.map(r => [r.key, r.value])),
    ready: ready(env), adminReady:mailConfigured(env) }
}

async function hold(env, b) {
  check(b.accept === true && ['fr','de'].includes(b.lang))
  const email = address(b.email)
  const phone = text(b.phone, 32)
  check(/^\+?[\d ()-]+$/.test(phone) && phone.replace(/\D/g, '').length >= 7)
  const start = minute(b.time)
  const { item, times } = await slots(env, b.date, b.service)
  check(item.active, 'unknown_service', 404)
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
  check(Array.isArray(b.hours) && b.hours.length <= 42)
  const statements = [sql(env, 'DELETE FROM opening_hours')]
  const ends = Array(7).fill(0)
  for (const window of b.hours) {
    const { weekday, start_min: start, end_min: end } = window
    check([weekday,start,end].every(Number.isInteger) && start >= ends[weekday] &&
      start % 15 === 0 && end > start && end <= 1440)
    ends[weekday] = end
    statements.push(sql(env, 'INSERT INTO opening_hours VALUES(?,?,?)', weekday, start, end))
  }
  if (b.donation_iban !== undefined) {
    const iban = b.donation_iban ? text(b.donation_iban, 64) : ''
    check(!iban || /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/i.test(iban.replace(/\s+/g, '')))
    statements.push(sql(env, `INSERT INTO settings VALUES('donation_iban',?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value`, iban))
  }
  for (const key of ['donation_text_fr', 'donation_text_de']) {
    if (b[key] !== undefined) {
      statements.push(sql(env, `INSERT INTO settings VALUES(?,?)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value`, key, b[key] ? text(b[key], 500) : ''))
    }
  }
  await env.DB.batch(statements)
}

function paragraphs(value, max) {
  check(typeof value === 'string' && value.trim() && value.length <= max && !/[\x00-\x09\x0b-\x1f]/.test(value))
  return value.trim()
}

async function editServices(env, b) {
  check(Array.isArray(b.items) && b.items.length <= 50 && Array.isArray(b.remove) && b.remove.length <= 50)
  const statements = []
  for (const s of b.items) {
    const item = {
      title_fr: text(s.title_fr, 160),
      title_de: text(s.title_de, 160),
      details_fr: s.details_fr ? paragraphs(s.details_fr, 1000) : '',
      details_de: s.details_de ? paragraphs(s.details_de, 1000) : '',
      duration: s.duration, price_centimes: s.price_centimes,
      position: s.position ?? 999, active: s.active ? 1 : 0
    }
    check(Number.isInteger(item.duration) && item.duration > 0 && item.duration <= 1440)
    check(Number.isInteger(item.price_centimes) && item.price_centimes >= 0 && item.price_centimes <= 1000000)
    check(Number.isInteger(item.position))
    if (s.id) {
      check(Number.isInteger(s.id))
      statements.push(sql(env, `UPDATE services SET title_fr=?,title_de=?,details_fr=?,details_de=?,
        duration=?,price_centimes=?,position=?,active=? WHERE id=?`,
        item.title_fr, item.title_de, item.details_fr, item.details_de, item.duration,
        item.price_centimes, item.position, item.active, s.id))
    } else {
      statements.push(sql(env, `INSERT INTO services(slug,duration,price_centimes,title_fr,title_de,
        details_fr,details_de,active,position) VALUES(?,?,?,?,?,?,?,?,?)`,
        `soin-${crypto.randomUUID().slice(0, 8)}`, item.duration, item.price_centimes,
        item.title_fr, item.title_de, item.details_fr, item.details_de, item.active, item.position))
    }
  }
  for (const id of b.remove) {
    check(Number.isInteger(id))
    // Referenced services are archived so existing appointments keep their history.
    statements.push(sql(env, `UPDATE services SET active=0 WHERE id=?
      AND EXISTS(SELECT 1 FROM agenda WHERE service_id=services.id)`, id))
    statements.push(sql(env, `DELETE FROM services WHERE id=?
      AND NOT EXISTS(SELECT 1 FROM agenda WHERE service_id=services.id)`, id))
  }
  await env.DB.batch(statements)
}

export async function adminAction(env, b, ctx) {
  if (b.action === 'newsList') {
    return { news: (await sql(env, 'SELECT * FROM news ORDER BY day DESC,id DESC').all()).results }
  }
  if (b.action === 'media') {
    check(['image/jpeg','image/png','image/webp'].includes(b.mime) &&
      typeof b.data === 'string' && /^[A-Za-z0-9+/=]+$/.test(b.data) && b.data.length <= 420000)
    return sql(env, 'INSERT INTO media(mime,data) VALUES(?,?) RETURNING id', b.mime, b.data).first()
  }
  if (b.action === 'news') {
    check(b.id == null || Number.isInteger(b.id))
    if (b.delete === true) {
      check(Number.isInteger(b.id))
      const old = await sql(env, 'DELETE FROM news WHERE id=? RETURNING image', b.id).first()
      if (old?.image) await sql(env, 'DELETE FROM media WHERE id=?', old.image).run()
      return { deleted:true }
    }
    dayOf(b.day)
    check(typeof b.published === 'boolean' && Boolean(b.title_de) === Boolean(b.body_de))
    check(b.image == null || (Number.isInteger(b.image) && b.image > 0))
    const values = [b.day, text(b.title_fr, 140), paragraphs(b.body_fr, 3000),
      b.title_de ? text(b.title_de, 140) : '', b.body_de ? paragraphs(b.body_de, 3000) : '',
      Number(b.published), b.image ?? null]
    const previous = b.id == null ? null
      : await sql(env, 'SELECT image FROM news WHERE id=?', b.id).first()
    const result = b.id == null
      ? await sql(env, `INSERT INTO news(day,title_fr,body_fr,title_de,body_de,published,image)
          VALUES(?,?,?,?,?,?,?) RETURNING id`, ...values).first()
      : await sql(env, `UPDATE news SET day=?,title_fr=?,body_fr=?,title_de=?,body_de=?,published=?,image=?
          WHERE id=? RETURNING id`, ...values, b.id).first()
    check(result, 'invalid', 404)
    if (previous?.image && previous.image !== b.image) {
      await sql(env, 'DELETE FROM media WHERE id=?', previous.image).run()
    }
    return result
  }
  if (b.action === 'guides') {
    check(Array.isArray(b.guides) && b.guides.length <= 8)
    const limits = { href_fr:200, href_de:200, title_fr:160, title_de:160, desc_fr:500, desc_de:500 }
    const cards = b.guides.map(g => {
      const card = {}
      for (const [field, max] of Object.entries(limits))
        card[field] = g && g[field] ? text(String(g[field]), max) : ''
      check(card.href_fr && card.title_fr && card.desc_fr)
      for (const href of [card.href_fr, card.href_de])
        check(!href || href.startsWith('/') || href.startsWith('#') || /^https:\/\/[a-z0-9.-]+/i.test(href))
      return card
    })
    await sql(env, `INSERT INTO settings VALUES('guides',?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value`, JSON.stringify(cards)).run()
    return { saved: true }
  }
  if (b.action === 'list') {
    dayOf(b.from)
    dayOf(b.to)
    check(b.to >= b.from && Date.parse(b.to) - Date.parse(b.from) <= 42 * 86400000)
    const [agenda, reviews, failures, hours, services] = await env.DB.batch([
      sql(env, `SELECT * FROM active_agenda WHERE last_day>=? AND first_day<=? ORDER BY first_day,start_min`, b.from, b.to),
      sql(env, 'SELECT * FROM reviews ORDER BY published,created DESC LIMIT 100'),
      sql(env, 'SELECT count(*) AS total FROM outbox WHERE attempts>0 AND due<=unixepoch()'),
      sql(env, 'SELECT * FROM opening_hours ORDER BY weekday, start_min'),
      sql(env, 'SELECT * FROM services ORDER BY position,id')
    ])
    return { agenda: agenda.results, reviews: reviews.results, retries: failures.results[0].total,
      hours: hours.results, services: services.results }
  }
  if (b.action === 'settings') {
    await settings(env, b)
  } else if (b.action === 'services') {
    await editServices(env, b)
    return { services: (await sql(env, 'SELECT * FROM services ORDER BY position,id').all()).results }
  } else if (b.action === 'moderate') {
    check(Number.isInteger(b.id))
    if (b.delete === true) {
      await sql(env, 'DELETE FROM reviews WHERE id=?', b.id).run()
    } else {
      const reply = b.reply ? text(b.reply, 600) : ''
      await sql(env, 'UPDATE reviews SET published=?,reply=? WHERE id=?', b.publish ? 1 : 0, reply, b.id).run()
    }
  } else if (b.action === 'block' || b.action === 'editBlock') {
    dayOf(b.first)
    dayOf(b.last)
    const manual = b.kind === 'manual'
    const kind = manual ? manualKind : b.kind
    check(b.last >= b.first && (manual || kind === 'block'))
    check(!manual || (b.last === b.first && !b.full))
    const start = b.full ? 0 : minute(b.start)
    const end = b.full || b.end === '24:00' ? 1440 : minute(b.end)
    check(end > start)
    const name = b.name ? text(b.name) : null
    const email = manual && b.email ? address(b.email) : null
    const lang = b.lang ?? 'fr'
    check(['fr','de'].includes(lang))
    const startsAt = manual ? instant(b.first, start) : null
    let saved
    if (b.action === 'editBlock') {
      // One atomic edit: a conflicting move must leave the original block intact.
      saved = await sql(env, `UPDATE agenda SET first_day=?,last_day=?,start_min=?,end_min=?,first_name=?,
        starts_at=?,email=CASE WHEN ? THEN ? ELSE email END,lang=coalesce(?,lang),version=version+1
        WHERE id=? AND version=? AND kind=? AND status='confirmed' AND attended=0 RETURNING id`,
      b.first, b.last, start, end, name, startsAt, Number(b.email !== undefined), email, b.lang ?? null,
      b.id, b.version, kind).first()
      check(saved, 'slot_conflict', 409)
    } else {
      saved = await sql(env, `INSERT INTO agenda(kind,first_day,last_day,start_min,end_min,first_name,starts_at,email,lang)
        VALUES(?,?,?,?,?,?,?,?,?) RETURNING id`, kind, b.first, b.last, start, end, name, startsAt, email, lang).first()
    }
    if (manual) ctx.waitUntil(flush(env, saved.id))
  } else {
    const a = await sql(env, 'SELECT * FROM active_agenda WHERE id=?', b.id).first()
    check(a && a.version === b.version, 'slot_conflict', 409)
    if (a.kind === 'block' || a.status === 'pending') {
      check(b.action === 'cancel')
      check(await sql(env, `UPDATE agenda SET status='cancelled',version=version+1
        WHERE id=? AND version=? RETURNING id`, a.id, a.version).first(), 'slot_conflict', 409)
    } else {
      if (b.action === 'attended') {
        check(!a.attended && a.status === 'confirmed')
        check(await sql(env, `UPDATE agenda SET attended=1,version=version+1
          WHERE id=? AND version=? RETURNING id`, a.id, a.version).first(), 'slot_conflict', 409)
      } else {
        check(a.kind === 'booking' || b.action === 'cancel')
        await modify(env, a, b, true)
      }
      ctx.waitUntil(flush(env, a.id))
    }
  }
  return { ok: true }
}

const bearer = request => {
  const header = request.headers.get('Authorization')
  return header?.startsWith('Bearer ') ? header.slice(7) : null
}
const previewCookie = '__Host-consulta-preview'

async function apiSession(request, env) {
  const token = bearer(request) || request.headers.get('Cookie')?.split(/;\s*/)
    .find(c => c.startsWith(`${previewCookie}=`))?.slice(previewCookie.length + 1)
  return token && await sql(env, `SELECT 1 FROM access_links
    WHERE digest=? AND purpose='session' AND expires>unixepoch()`, await digest(token)).first()
}

async function route(request, env, ctx, headers) {
  const url = new URL(request.url)
  const path = url.pathname
  const requestOrigin = request.headers.get('Origin')
  const sameOrigin = [env.PUBLIC_ORIGIN, url.origin].includes(requestOrigin) ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(requestOrigin || '')
  const ip = request.headers.get('CF-Connecting-IP') || 'local'
  if (path === '/api/preview') {
    check(request.method === 'POST' && sameOrigin &&
      request.headers.get('Content-Type') === 'application/json', 'forbidden', 403)
    const raw = await request.text()
    check(raw.length <= 2048)
    const b = JSON.parse(raw)
    await throttle(env, `preview:${ip}`, 8)
    check(env.PREVIEW_PASSWORD && b.username === 'gael' &&
      await digest(String(b.password || '')) === await digest(env.PREVIEW_PASSWORD), 'preview', 401)
    return { token: await issue(env, 'session', now() + 43200, null, 'preview') }
  }
  if (request.method === 'GET' && path === '/api/catalog') return publicData(env)
  if (request.method === 'GET' && path.startsWith('/api/media/')) {
    const media = await sql(env, 'SELECT mime,data FROM media WHERE id=?',
      Number(path.slice('/api/media/'.length))).first()
    check(media, 'not_found', 404)
    return media
  }
  if (request.method === 'GET' && path === '/api/availability') {
    const date = url.searchParams.get('date')
    const service = url.searchParams.get('service')
    const care = await sql(env, 'SELECT id FROM services WHERE slug=? AND active=1', service).first()
    check(care, 'unknown_service', 404)
    return { date, slots: (await slots(env, date, care.id)).times.map(clock) }
  }
  check(request.method === 'POST', 'method', 405)
  check(mailConfigured(env), 'offline', 503)
  check(sameOrigin &&
    request.headers.get('Content-Type') === 'application/json', 'forbidden', 403)
  const raw = await request.text()
  check(raw.length <= (path === '/api/admin' ? 700000 : 12000))
  const b = JSON.parse(raw)
  check(b && typeof b === 'object')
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
    return { token: key }
  } else if (path === '/api/admin') {
    const key = bearer(request) ||
      request.headers.get('Cookie')?.split(/;\s*/).find(s => s.startsWith(`${session}=`))?.slice(session.length + 1)
    check(key, 'login', 401)
    const hash = await digest(key)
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
        review: !!a.attended && !a.reviewed, editable: !a.attended && a.kind === 'booking' && a.starts_at - now() >= 172800 }
    }
    if (b.action === 'review') {
      check(a.attended && !a.reviewed && b.consent === true)
      check([b.result,b.atmosphere,b.welcome].every(n => Number.isInteger(n) && n > 0 && n <= 5))
      await sql(env, `INSERT INTO reviews(appointment,alias,result,atmosphere,welcome,comment)
        VALUES(?,?,?,?,?,?)`, a.id, text(b.alias, 40), b.result, b.atmosphere, b.welcome, text(b.comment, 1000)).run()
    } else if (b.action === 'slots') {
      check(a.kind === 'booking')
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
    const url = new URL(request.url)
    const origin = request.headers.get('Origin')
    const cors = origin && ([env.PUBLIC_ORIGIN, url.origin].includes(origin) ||
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
    if (cors) {
      headers.set('Access-Control-Allow-Origin', origin)
      headers.append('Vary', 'Origin')
    }
    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      if (cors) {
        headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        headers.set('Access-Control-Max-Age', '86400')
      }
      return new Response(null, { status: cors ? 204 : 403, headers })
    }
    try {
      const response = await gate(request, env)
      if (response) return response
      if (env.PREVIEW_REQUIRED !== 'false' && url.pathname.startsWith('/api/') &&
        url.pathname !== '/api/preview' && !await apiSession(request, env)) {
        return Response.json({ error: 'preview' }, { status: 401, headers })
      }
      const data = await route(request, env, ctx, headers)
      return Response.json(data, { headers })
    } catch (e) {
      if (e.message.includes('slot_conflict')) return Response.json({ error: 'slot_conflict' }, { status: 409, headers })
      const status = e.status || (e instanceof SyntaxError ? 400 : 500)
      return Response.json({ error: e.status ? e.message : 'invalid' }, { status, headers })
    }
  }
}
