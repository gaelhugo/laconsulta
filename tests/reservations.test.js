import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import worker from '../worker.js'
import { instant, now } from '../server/common.js'

// Run the real migrations in memory, with only transport and D1's binding adapted.
function fixture() {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys=ON')
  for (const file of readdirSync('migrations').filter(f => f.endsWith('.sql')).sort()) {
    db.exec(readFileSync(`migrations/${file}`, 'utf8'))
  }
  const mail = []
  const origin = 'https://local.test'
  const env = {
    ADMINS: 'admin@example.org', PUBLIC_ORIGIN: origin, PREVIEW_REQUIRED: 'false', testMailer: message => mail.push(message),
    DB: {
      prepare: statement => ({ bind: (...args) => {
        const query = db.prepare(statement)
        return {
          first: () => query.get(...args),
          all: () => ({ results: query.all(...args) }),
          run: () => query.run(...args)
        }
      } }),
      batch: statements => statements.map(query => query.all())
    }
  }
  const call = async (path, data, cookie = '') => {
    const pending = []
    const req = new Request(`${origin}/api/${path}`, {
      method: data ? 'POST' : 'GET',
      headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(data)
    })
    const response = await worker.fetch(req, env, { waitUntil: task => pending.push(task) })
    await Promise.all(pending)
    return { status: response.status, data: await response.json(), cookie: response.headers.get('Set-Cookie')?.split(';')[0] }
  }
  const token = action => mail.findLast(m => m.text.includes(`#${action}=`)).text.split(`#${action}=`)[1].split(/\s/)[0]
  return { db, env, call, mail, token }
}

const booking = {
  date: '2041-01-01', time: '08:00', service: 1, first: 'Test', last: 'Person',
  email: 'test@example.org', phone: '+41 00 000 00 00', lang: 'de', accept: true
}

test('limits, confirmation, reminders, rescheduling and cancellation', async () => {
  const { call, mail, token, db } = fixture()
  assert.equal((await call('book', { ...booking, time: '11:00' })).status, 409)
  assert.equal((await call('book', booking)).status, 200)
  assert.equal((await call('book', booking)).status, 409)
  assert.equal((await call('book', { ...booking, time: '09:15' })).status, 409)
  const confirm = { token: token('confirm') }
  assert.equal((await call('confirm', confirm)).status, 200)
  assert.equal((await call('confirm', confirm)).status, 410)
  assert.equal(mail.find(m => m.attachments.length).attachments[0].filename, 'La-Consulta.ics')
  const manage = { token: token('manage'), version: 1 }
  assert.equal((await call('manage', { ...manage, action: 'move', date: booking.date, time: '09:30' })).status, 200)
  assert.equal(db.prepare(`SELECT count(*) AS n FROM outbox WHERE event='24h'`).get().n, 1)
  assert.equal((await call('manage', { ...manage, action: 'cancel' })).status, 409)
  assert.equal((await call('manage', { ...manage, action: 'cancel', version: 2 })).status, 200)
  assert.equal(db.prepare('SELECT count(*) AS n FROM outbox').get().n, 0)
  assert.equal((await call('book', booking)).status, 200)
})

test('admin sign-in, protection, absences and session revocation', async () => {
  const { call, token, mail } = fixture()
  const block = { action: 'block', first: booking.date, last: booking.date, full: true, kind: 'block' }
  assert.equal((await call('admin', block)).status, 401)
  await call('login', { email: booking.email })
  assert.equal(mail.length, 0)
  await call('login', { email: 'admin@example.org' })
  const link = { token: token('login') }
  const { cookie } = await call('session', link)
  assert.equal((await call('session', link)).status, 410)
  assert.equal((await call('admin', block, cookie)).status, 200)
  assert.equal((await call('book', booking)).status, 409)
  await call('admin', { action: 'logout' }, cookie)
  assert.equal((await call('admin', block, cookie)).status, 401)
})

test('time blocks change availability, preserve appointments on conflict and can be released', async () => {
  const { call, token } = fixture()
  await call('login', { email: 'admin@example.org' })
  const { cookie } = await call('session', { token: token('login') })
  const admin = fields => call('admin', fields, cookie)
  const slots = async () => (await call('availability?date=2041-01-01&service=bodhypnosis')).data.slots
  const list = async () => (await admin({ action:'list', from:'2040-12-31', to:'2041-01-06' })).data
  const block = { action:'block', kind:'block', first:booking.date, last:'2041-01-02', start:'09:00', end:'10:00' }
  assert.equal((await admin(block)).status, 200)
  const { agenda, hours } = await list()
  assert.equal(hours.filter(h => h.weekday === 2).length, 2)
  const { id, version } = agenda[0]
  assert.deepEqual((await slots()).slice(0,2), ['08:00','10:00'])
  assert.equal((await call('book', booking)).status, 200)
  const edit = { ...block, id, version, action:'editBlock' }
  assert.equal((await admin({ ...edit, start:'08:45' })).status, 409)
  assert.equal((await slots()).includes('09:30'), false)
  assert.equal((await admin({ ...edit, end:'09:30' })).status, 200)
  assert.equal((await slots()).includes('09:30'), true)
  const nextDay = async () => (await call('availability?date=2041-01-02&service=bodhypnosis')).data.slots
  assert.equal((await nextDay()).includes('09:00'), false)
  assert.equal((await admin({ action:'cancel', id, version })).status, 409)
  assert.equal((await admin({ action:'cancel', id, version:version+1 })).status, 200)
  assert.equal((await nextDay()).includes('09:00'), true)
  assert.deepEqual((await list()).agenda.map(a => a.kind), ['booking'])
  assert.equal((await admin(edit)).status, 409)
})

test('manual appointments send confirmation and a review invitation only after attendance', async () => {
  const { call, token, mail, db } = fixture()
  const fields = { action:'block', kind:'manual', first:booking.date, last:booking.date,
    start:'09:10', end:'10:00', email:booking.email, lang:'de', name:'Test' }
  assert.equal((await call('admin', fields)).status, 401)
  await call('login', { email:'admin@example.org' })
  const { cookie } = await call('session', { token: token('login') })
  const admin = data => call('admin', data, cookie)
  const messages = () => mail.filter(m => m.to === booking.email)
  assert.equal((await admin({ ...fields, email:'invalid' })).status, 400)
  assert.equal((await admin(fields)).status, 200)
  assert.equal((await admin(fields)).status, 409)
  const [entry] = (await admin({ action:'list', from:booking.date, to:booking.date })).data.agenda
  assert.equal(entry.kind, 'manual')
  assert.equal(messages().length, 1)
  assert.match(messages()[0].subject, /Termin bestätigt/)
  assert.doesNotMatch(messages()[0].text, /CHF|#confirm|#manage/)
  assert.equal(messages()[0].attachments.length, 1)
  assert.equal(db.prepare(`SELECT due FROM outbox WHERE event='24h'`).get().due, entry.starts_at - 86400)
  const done = { action:'attended', id:entry.id, version:entry.version }
  assert.equal((await admin(done)).status, 200)
  assert.equal((await admin(done)).status, 409)
  assert.equal(db.prepare('SELECT count(*) AS n FROM outbox').get().n, 0)
  assert.equal(messages().length, 2)
  assert.match(messages()[1].subject, /Bewertung/)
  const link = token('manage')
  assert.equal((await call('manage', { action:'view', token:link })).data.review, true)
  const review = { action:'review', token:link, consent:true, result:5, atmosphere:5, welcome:5, alias:'Test', comment:'Merci' }
  assert.equal((await call('manage', review)).status, 200)
  assert.equal((await call('manage', review)).status, 400)
  assert.equal(db.prepare('SELECT published FROM reviews WHERE appointment=?').get(entry.id).published, 0)
})

test('manual appointment without email can be edited, notified later and cancelled', async () => {
  const { call, token, mail, db } = fixture()
  await call('login', { email:'admin@example.org' })
  const { cookie } = await call('session', { token: token('login') })
  const admin = data => call('admin', data, cookie)
  const fields = { action:'block', kind:'manual', first:booking.date, last:booking.date, start:'09:00', end:'10:00' }
  assert.equal((await admin(fields)).status, 200)
  const { id } = db.prepare('SELECT id FROM agenda').get()
  assert.equal(mail.length, 1)
  assert.equal(db.prepare('SELECT count(*) AS n FROM outbox').get().n, 0)
  const edit = { ...fields, action:'editBlock', id, email:booking.email, version:0 }
  await admin(edit)
  assert.match(mail.at(-1).subject, /Rendez-vous confirmé/)
  await admin({ ...edit, name:'Test', version:1 })
  assert.equal(mail.length, 2)
  await admin({ ...edit, start:'09:30', version:2 })
  assert.match(mail.at(-1).subject, /Rendez-vous modifié/)
  await admin({ action:'cancel', id, version:3 })
  assert.match(mail.at(-1).subject, /Rendez-vous annulé/)
  assert.equal(db.prepare('SELECT count(*) AS n FROM outbox').get().n, 0)
})

test('news drafts stay private until published and can be withdrawn or deleted', async () => {
  const { call, token } = fixture()
  const visible = async () => (await call('catalog')).data.news
  const draft = { action:'news', day:'2026-12-22', title_fr:'Horaires', body_fr:'Lundi\nMardi', published:false }
  assert.equal((await call('admin', draft)).status, 401)
  await call('login', { email:'admin@example.org' })
  const { cookie } = await call('session', { token:token('login') })
  const admin = data => call('admin', data, cookie)
  const { id } = (await admin(draft)).data
  assert.ok(id)
  assert.deepEqual(await visible(), [])
  assert.equal((await admin({ action:'newsList' })).data.news[0].body_fr, draft.body_fr)
  assert.equal((await admin({ ...draft, id, title_de:'Zeiten', published:true })).status, 400)
  const post = { ...draft, id, title_de:'Zeiten', body_de:'Montag', published:true }
  await admin(post)
  assert.equal((await visible())[0].body_de, 'Montag')
  await admin({ ...draft, id })
  assert.deepEqual(await visible(), [])
  await admin({ action:'news', id, delete:true })
  assert.deepEqual((await admin({ action:'newsList' })).data.news, [])
})

test('news images upload once, serve publicly and are removed with the item', async () => {
  const { call, token } = fixture()
  await call('login', { email:'admin@example.org' })
  const { cookie } = await call('session', { token:token('login') })
  const admin = data => call('admin', data, cookie)
  const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const { id: image } = (await admin({ action:'media', mime:'image/png', data:pixel })).data
  assert.ok(image)
  const media = (await call(`media/${image}`)).data
  assert.equal(media.mime, 'image/png')
  assert.equal(media.data, pixel)
  const { id } = (await admin({ action:'news', day:'2026-12-22', title_fr:'Photo',
    body_fr:'Visuel', published:true, image })).data
  const item = (await call('catalog')).data.news[0]
  assert.equal(item.image, image)
  assert.equal((await admin({ action:'news', day:'2026-12-22', title_fr:'Photo',
    body_fr:'Visuel', published:true, image:null, id })).status, 200)
  assert.equal((await call(`media/${image}`)).status, 404)
})

test('services can be added, edited, archived or deleted', async () => {
  const { call, token } = fixture()
  await call('login', { email: 'admin@example.org' })
  const { cookie } = await call('session', { token: token('login') })
  const admin = fields => call('admin', fields, cookie)
  const list = async () => (await admin({ action:'list', from:'2041-01-01', to:'2041-01-07' })).data.services

  // Add a service and edit an existing one
  assert.ok((await list()).every(s => s.details_fr && s.details_de))
  const item = { title_fr:'Nouveau soin', title_de:'Neue Behandlung', details_fr:'Desc\nSuite', details_de:'',
    duration:30, price_centimes:5000, position:70, active:true }
  const edit = { id:6, title_fr:'Soin renommé', title_de:'Umbenannt', details_fr:'', details_de:'',
    duration:70, price_centimes:12000, position:60, active:true }
  assert.equal((await admin({ action:'services', items:[item,edit], remove:[] })).status, 200)
  let services = await list()
  assert.equal(services.length, 7)
  const added = services.find(s => s.title_fr === 'Nouveau soin')
  assert.equal(added.details_fr, item.details_fr)
  assert.ok(added && added.slug && added.active === 1)
  assert.equal(services.find(s => s.id === 6).title_fr, 'Soin renommé')

  // A referenced service is archived, an unreferenced one is deleted
  await call('book', booking)
  assert.equal((await admin({ action:'services', items:[], remove:[1, added.id] })).status, 200)
  services = await list()
  assert.equal(services.find(s => s.id === 1).active, 0)
  assert.equal(services.find(s => s.id === added.id), undefined)

  // The public catalog only shows active services
  const catalog = (await call('catalog')).data.services
  assert.equal(catalog.length, 5)
  assert.equal(catalog.find(s => s.id === 1), undefined)
  assert.equal((await call('availability?date=2041-01-01&service=bodhypnosis')).status, 404)
})

test('cross-site SPA calls use Bearer tokens, OPTIONS and preview login', async () => {
  const { env, call, token, mail } = fixture()
  env.PREVIEW_REQUIRED = 'true'
  env.PREVIEW_PASSWORD = 'secret123'
  env.PUBLIC_ORIGIN = 'https://laconsulta.ch'
  const apiUrl = 'https://laconsulta-api.laconsulta-ch.workers.dev/api/'
  const apiFetch = (path, body, headers = {}) => {
    const pending = []
    const req = new Request(apiUrl + path, {
      method: body ? 'POST' : 'GET',
      headers: { Origin:'https://laconsulta.ch', 'Content-Type':'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined
    })
    return worker.fetch(req, env, { waitUntil: t => pending.push(t) })
      .then(async r => { await Promise.all(pending); return r })
  }
  const opt = await worker.fetch(new Request(apiUrl + 'book', {
    method:'OPTIONS', headers:{ Origin:'https://laconsulta.ch' } }), env)
  assert.equal(opt.status, 204)
  assert.equal(opt.headers.get('Access-Control-Allow-Origin'), 'https://laconsulta.ch')
  assert.match(opt.headers.get('Access-Control-Allow-Headers'), /Authorization/)

  assert.equal((await apiFetch('catalog')).status, 401)
  const res = await apiFetch('preview', { username:'gael', password:'secret123' })
  assert.equal(res.status, 200)
  const { token: tk } = await res.json()
  assert.equal((await apiFetch('catalog', null, { Authorization:`Bearer ${tk}` })).status, 200)

  assert.equal((await apiFetch('login', { email:'admin@example.org' })).status, 401)
  await apiFetch('login', { email:'admin@example.org' }, { Authorization:`Bearer ${tk}` })
  const loginLink = token('login')
  const sess = await apiFetch('session', { token: loginLink }, { Authorization:`Bearer ${tk}` })
  assert.equal(sess.status, 200)
  const { token: adminTk } = await sess.json()
  const listing = await apiFetch('admin', { action:'list', from:'2041-01-01', to:'2041-01-07' },
    { Authorization:`Bearer ${adminTk}` })
  assert.equal(listing.status, 200)
  assert.equal((await listing.json()).services.length, 6)
})

test('expiry, 48-hour cutoff and reviews only after attendance', async () => {
  const { db, call, token, env } = fixture()
  await call('book', booking)
  db.exec('UPDATE agenda SET expires_at=1')
  await worker.scheduled(null, env)
  assert.equal((await call('confirm', { token: token('confirm') })).status, 410)
  await call('book', booking)
  await call('confirm', { token: token('confirm') })
  const manage = { token: token('manage'), version: 1 }
  db.prepare('UPDATE agenda SET starts_at=?').run(now() - 4000)
  assert.equal((await call('manage', { ...manage, action: 'cancel' })).status, 409)
  const review = { ...manage, action: 'review', alias: 'Test', result: 4, atmosphere: 5, welcome: 5, comment: 'OK', consent: true }
  assert.equal((await call('manage', review)).status, 400)
  await call('login', { email: 'admin@example.org' })
  const { cookie } = await call('session', { token: token('login') })
  assert.equal((await call('admin', { action: 'attended', id: 1, version: 1 }, cookie)).status, 200)
  assert.equal((await call('manage', review)).status, 200)
  assert.equal((await call('manage', review)).status, 400)
  const catalog = async () => (await call('catalog')).data.reviews
  assert.equal((await catalog()).find(r => r.alias === 'Test'), undefined)
  const reviewId = db.prepare('SELECT id FROM reviews WHERE alias=?').get('Test').id
  await call('admin', { action: 'moderate', id: reviewId, reply: 'Merci !', publish: true }, cookie)
  const published = (await catalog()).find(r => r.alias === 'Test')
  assert.equal(published.comment, 'OK')
  assert.equal(published.reply, 'Merci !')
  await call('admin', { action: 'moderate', id: reviewId, delete: true }, cookie)
  assert.equal((await catalog()).find(r => r.alias === 'Test'), undefined)
})

test('Zurich switches from winter to summer time', () => {
  assert.equal(instant('2030-01-01', 480), Date.parse('2030-01-01T07:00Z') / 1000)
  assert.equal(instant('2030-07-01', 480), Date.parse('2030-07-01T06:00Z') / 1000)
})

test('private preview protects both static assets and APIs, independent from admin access', async () => {
  const { env } = fixture()
  env.PREVIEW_REQUIRED = 'true'
  const get = (path, cookie = '') => worker.fetch(new Request(env.PUBLIC_ORIGIN + path, { headers: { Cookie: cookie } }), env)
  const signIn = password => worker.fetch(new Request(env.PUBLIC_ORIGIN, {
    method:'POST', headers:{ Origin:env.PUBLIC_ORIGIN }, body:new URLSearchParams({ username:'gael', password })
  }),env)
  assert.equal((await get('/photos/1.webp')).status,401)
  assert.equal((await get('/api/catalog')).status,401)
  assert.equal((await signIn('test')).status,503)
  env.PREVIEW_PASSWORD = crypto.randomUUID()
  assert.equal((await signIn('test')).status,401)
  const response = await signIn(env.PREVIEW_PASSWORD)
  assert.equal(response.status,303)
  const cookie = response.headers.get('Set-Cookie').split(';')[0]
  assert.equal((await get('/api/catalog',cookie)).status,200)
  assert.equal((await worker.fetch(new Request(env.PUBLIC_ORIGIN+'/api/admin', {
    method:'POST',headers:{ Origin:env.PUBLIC_ORIGIN,Cookie:cookie,'Content-Type':'application/json' },body:'{}'
  }), env)).status,401)
})
