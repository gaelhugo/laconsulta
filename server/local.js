import worker, { adminAction } from '../worker.js'

// Only used by `npm run api:local`. The deployed entry point remains worker.js.
const loopback = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

export default {
  async fetch(request, bindings, ctx) {
    const url = new URL(request.url)
    const origin = request.headers.get('Origin')
    if (!loopback.test(url.origin) || (origin && !loopback.test(origin))) {
      return new Response(null, { status:403 })
    }
    const env = { ...bindings, PREVIEW_REQUIRED:'false', ADMINS:'', testMailer:() => {} }
    if (url.pathname !== '/api/admin') return worker.fetch(request, env, ctx)
    if (!origin || request.method !== 'POST' || request.headers.get('Content-Type') !== 'application/json') {
      return new Response(null, { status:403 })
    }
    const headers = { 'Cache-Control':'no-store' }
    try {
      const body = await request.json()
      const data = await adminAction(env, body, ctx)
      return Response.json(data ?? { ok:true }, { headers })
    } catch (error) {
      const conflict = error.message.includes('slot_conflict')
      return Response.json({ error:conflict ? 'slot_conflict' : error.status ? error.message : 'invalid' },
        { status:conflict ? 409 : error.status || 500, headers })
    }
  }
}
