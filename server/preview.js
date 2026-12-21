import { digest, issue, now, sql, throttle } from './common.js'

const name = '__Host-consulta-preview'
const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff'
}

function login(error = '', status = 200) {
  return new Response(`<!doctype html>
    <html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Accès privé · La Consulta</title>
    <style>
      *{box-sizing:border-box}body{margin:0;display:grid;place-items:center;min-height:100svh;
      background:radial-gradient(circle,#fffcf9 12%,#ffedf9 38%,#d8cfff 85%);color:#251238;font:1rem/1.45 sans-serif}
      form{width:min(88vw,24rem);padding:2rem;border:1px solid white;border-radius:2rem;
      background:#ffffff94;box-shadow:0 0 3rem #fffc}h1{text-align:center;font:2.5rem Georgia,serif;margin:.5em 0}
      p{text-align:center}small{display:block;text-align:center;letter-spacing:.16em;text-transform:uppercase}
      input,button{font:inherit;color:inherit;width:100%;margin:.3em 0 1em;padding:.75em 1em;
      border:1px solid #29163144;border-radius:1rem}button{background:#251238;color:white;cursor:pointer;margin-bottom:0}
    </style><form method="post">
      <small>✦ &nbsp; Accès privé &nbsp; ✦</small><h1>La Consulta</h1>
      <label>Identifiant<input name="username" autocomplete="username" maxlength="64" required></label>
      <label>Mot de passe<input name="password" type="password" autocomplete="current-password" maxlength="256" required></label>
      ${error ? `<p role="alert">${error}</p>` : ''}<button>Se connecter →</button>
    </form></html>`, { status, headers: {
    ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8',
    // Chromium sends Origin: null for a form POST under no-referrer.
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
  } })
}

async function authenticate(request, env, url) {
  if (request.headers.get('Origin') !== url.origin ||
      !request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded') ||
      Number(request.headers.get('Content-Length')) > 2048) return login('Requête invalide.', 403)
  if (!env.PREVIEW_PASSWORD) return login('Accès en cours de configuration.', 503)
  try {
    await throttle(env, `preview:${request.headers.get('CF-Connecting-IP') || 'local'}`, 8)
  } catch (error) {
    if (error.status === 429) return login('Trop de tentatives. Réessaie dans 15 minutes.', 429)
    throw error
  }
  const fields = new URLSearchParams(await request.text())
  const expected = await digest(env.PREVIEW_PASSWORD)
  const submitted = await digest(fields.get('password') || '')
  if (fields.get('username') !== 'gael' || submitted !== expected) {
    return login('Identifiant ou mot de passe incorrect.', 401)
  }
  const token = await issue(env, 'session', now() + 43200, null, 'preview')
  return new Response(null, { status: 303, headers: {
    ...privateHeaders, Location: url.pathname + url.search,
    'Set-Cookie': `${name}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=43200`
  } })
}

export async function gate(request, env) {
  const url = new URL(request.url)
  if (url.pathname.startsWith('/api/')) return null
  if (env.PREVIEW_REQUIRED !== 'false') {
    if (url.pathname === '/' && request.method === 'POST') return authenticate(request, env, url)
    const token = request.headers.get('Cookie')?.split(/;\s*/).find(c => c.startsWith(`${name}=`))?.slice(name.length+1)
    const session = token && env.PREVIEW_PASSWORD && await sql(env, `SELECT 1 FROM access_links
      WHERE digest=? AND purpose='session' AND admin='preview' AND expires>unixepoch()`, await digest(token)).first()
    if (!session) {
      if (url.pathname === '/') return login()
      return new Response(null, { status: 401, headers: privateHeaders })
    }
  }
  const response = await env.ASSETS.fetch(request)
  if (env.PREVIEW_REQUIRED === 'false') return response
  const result = new Response(response.body, response)
  for (const [key, value] of Object.entries(privateHeaders)) result.headers.set(key, value)
  return result
}
