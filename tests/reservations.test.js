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
  assert.equal(db.prepare('SELECT count(*) AS n FROM outbox').get().n, 2)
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
  assert.equal((await call('catalog')).data.reviews.length, 0)
  await call('admin', { action: 'moderate', id: 1, publish: true }, cookie)
  assert.equal((await call('catalog')).data.reviews[0].alias, 'Test')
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
