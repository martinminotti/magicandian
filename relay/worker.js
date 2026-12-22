/**
 * Ponte fra Magicandian e TopDeck.gg, che non accetta richieste dirette dai browser.
 * Inoltra una sola chiamata, solo dalle origini ammesse. Non salva né registra nulla: la chiave passa e basta.
 */
const TARGET = 'https://topdeck.gg/api/v2/tournaments'

export default {
  async fetch(request, env) {
    const allowed = (env.ORIGINS ?? 'https://martinminotti.github.io').split(',').map((s) => s.trim())
    const origin = request.headers.get('Origin') ?? ''
    if (!allowed.includes(origin)) return new Response('Origine non ammessa', { status: 403 })
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method !== 'POST') return new Response('Solo POST', { status: 405, headers: cors })
    const res = await fetch(TARGET, { method: 'POST', headers: { Authorization: request.headers.get('Authorization') ?? '', 'Content-Type': 'application/json' }, body: await request.text() })
    return new Response(res.body, { status: res.status, headers: { ...cors, 'Content-Type': res.headers.get('Content-Type') ?? 'application/json', 'Cache-Control': 'no-store' } })
  },
}
