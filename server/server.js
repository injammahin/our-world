// The live garden: one small server that lets everyone in the garden see each other.
//  - WebSocket at /live: join with a name + character, stream your position, send greetings
//  - in production it also serves the built site from ../dist (one process, one port)
//
//   dev:   npm run dev            (vite on 5199 proxies /live to this server on 5200)
//   live:  npm run build && npm run serve      (everything on PORT, default 8080)
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'
import { WebSocketServer } from 'ws'

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist')
const PORT = Number(process.env.PORT || (process.argv.includes('--dev') ? 5200 : 8080))
const MAX_PLAYERS = 60
const GREETS = 8 // number of greeting kinds the client offers (validated by index)
const AVATARS = 24

/* ------------------------------------------------------------------ voice relay (TURN)
 * Some networks (mobile data, offices) block a direct voice link between two phones. A TURN relay
 * carries the voice for them. Set ONE of these on the server (Render → Environment):
 *   CF_TURN_KEY_ID + CF_TURN_KEY_TOKEN   Cloudflare Realtime TURN (free tier, short-lived logins made here)
 *   METERED_DOMAIN + METERED_API_KEY     metered.ca TURN (free tier)
 *   TURN_URLS + TURN_USER + TURN_PASS    any other TURN server
 */
const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }]
let iceCache = { t: 0, list: null }
async function iceServers() {
  if (iceCache.list && Date.now() - iceCache.t < 6 * 3600e3) return iceCache.list
  let turn = []
  const E = process.env
  try {
    if (E.CF_TURN_KEY_ID && E.CF_TURN_KEY_TOKEN) {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${E.CF_TURN_KEY_ID}/credentials/generate-ice-servers`, {
        method: 'POST', headers: { Authorization: `Bearer ${E.CF_TURN_KEY_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 86400 }),
      })
      const j = await r.json()
      turn = Array.isArray(j.iceServers) ? j.iceServers : j.iceServers ? [j.iceServers] : []
    } else if (E.METERED_DOMAIN && E.METERED_API_KEY) {
      const r = await fetch(`https://${E.METERED_DOMAIN}/api/v1/turn/credentials?apiKey=${encodeURIComponent(E.METERED_API_KEY)}`)
      const j = await r.json()
      turn = Array.isArray(j) ? j : []
    } else if (E.TURN_URLS) {
      turn = [{ urls: E.TURN_URLS.split(',').map((u) => u.trim()), username: E.TURN_USER, credential: E.TURN_PASS }]
    }
  } catch (e) { console.log('TURN set-up failed:', e.message) }
  iceCache = { t: Date.now(), list: [...STUN, ...turn] }
  if (turn.length) console.log(`voice relay ready (${turn.length} TURN entr${turn.length > 1 ? 'ies' : 'y'})`)
  return iceCache.list
}

/* ------------------------------------------------------------------ the garden's memory
 * Flowers planted together and love letters stay in the garden. They're kept in a small file
 * (DATA_DIR, default server/data) and every visitor's browser keeps a copy too, so they come back
 * even if the server forgets (Render's free plan wipes its disk on restart): browsers hand their
 * copies back when they join. Letters are only ever sent to the person they're written to.
 */
const DATA = process.env.DATA_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'data')
const KEEP_FILE = path.join(DATA, 'garden.json')
const keep = { flowers: new Map(), letters: new Map() }
try {
  const j = JSON.parse(fs.readFileSync(KEEP_FILE, 'utf8'))
  for (const f of j.flowers || []) keep.flowers.set(f.id, f)
  for (const l of j.letters || []) keep.letters.set(l.id, l)
  console.log(`garden memory: ${keep.flowers.size} flowers, ${keep.letters.size} letters`)
} catch { /* nothing kept yet */ }
let saveTimer = null
const saveKeep = () => {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(KEEP_FILE, JSON.stringify({ flowers: [...keep.flowers.values()], letters: [...keep.letters.values()] })) } catch (e) { console.log('could not save the garden memory:', e.message) }
  }, 1500)
}
const txt = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f<>]/g, '').trim().slice(0, n)
const nm = (v) => txt(v, 18)
const fin = (v, lim = 1e6) => (Number.isFinite(v) && Math.abs(v) <= lim ? v : null)
/** check a kept thing from a browser; returns a clean copy or null */
function cleanKeep(it) {
  if (!it || typeof it !== 'object' || typeof it.id !== 'string' || !/^[\w-]{6,40}$/.test(it.id)) return null
  const x = fin(it.x), z = fin(it.z), t = fin(it.t, 1e13)
  if (x === null || z === null || t === null) return null
  if (it.type === 'flower') {
    const names = Array.isArray(it.names) ? it.names.slice(0, 2).map(nm).filter(Boolean) : []
    if (!names.length) return null
    return { type: 'flower', id: it.id, x, z, t, kind: Math.max(0, Math.min(7, Math.floor(fin(it.kind) ?? 0))), names }
  }
  if (it.type === 'letter') {
    const text = txt(it.text, 600), from = nm(it.from), to = nm(it.to)
    if (!text || !from || !to) return null
    return { type: 'letter', id: it.id, x, z, t, from, to, text }
  }
  return null
}
const lettersFor = (name) => { const n = String(name).toLowerCase(); return [...keep.letters.values()].filter((l) => l.to.toLowerCase() === n || l.from.toLowerCase() === n) }
function addKeep(it, fromId) {
  const c = cleanKeep(it)
  if (!c) return
  const store = c.type === 'flower' ? keep.flowers : keep.letters
  if (store.has(c.id)) return
  if (store.size >= (c.type === 'flower' ? 400 : 1000)) store.delete(store.keys().next().value) // oldest goes
  store.set(c.id, c)
  saveKeep()
  // flowers: everyone sees them; letters: only the writer and the one they're for
  for (const [id, p] of players) {
    if (id === fromId) continue
    if (c.type === 'letter' && p.name.toLowerCase() !== c.to.toLowerCase()) continue
    send(p.ws, { t: 'kept', items: [c] })
  }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.pth': 'application/octet-stream' }
// files are read once, kept in memory and sent compressed (the main script shrinks from 1.3 MB to ~0.3 MB)
const cache = new Map() // path -> { type, data, br, gz, etag, long }
const TEXT = /\.(html|js|css|json|svg)$/
function load(f) {
  let c = cache.get(f)
  if (c) return c
  const data = fs.readFileSync(f), type = MIME[path.extname(f)] || 'application/octet-stream'
  c = { type, data, etag: `"${data.length.toString(36)}-${fs.statSync(f).mtimeMs.toString(36)}"`, long: f.includes(`${path.sep}assets${path.sep}`) }
  if (TEXT.test(f) && data.length > 1024) {
    c.br = zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } })
    c.gz = zlib.gzipSync(data, { level: 9 })
  }
  cache.set(f, c)
  return c
}
const server = http.createServer((req, res) => {
  // static files from dist/, never outside it
  let p
  try { p = decodeURIComponent((req.url || '/').split('?')[0]) } catch { res.writeHead(400).end(); return }
  if (p === '/ice') {
    // the voice relay logins (see above)
    iceServers().then((list) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify({ iceServers: list })) })
    return
  }
  if (p.endsWith('/')) p += 'index.html'
  const file = path.resolve(DIR, '.' + p)
  if (!file.startsWith(DIR)) { res.writeHead(403).end(); return }
  let f = file
  try { if (!fs.statSync(f).isFile()) throw 0 } catch { f = path.join(DIR, 'index.html') }
  let c
  try { c = load(f) } catch { res.writeHead(404).end('Not built yet: run npm run build'); return }
  const h = {
    'Content-Type': c.type, ETag: c.etag, Vary: 'Accept-Encoding',
    // hashed build files never change; pictures can be kept for a day; the page itself is always checked
    'Cache-Control': c.long ? 'public, max-age=31536000, immutable' : f.endsWith('.html') ? 'no-cache' : 'public, max-age=86400',
  }
  if (req.headers['if-none-match'] === c.etag) { res.writeHead(304, h).end(); return }
  const ae = String(req.headers['accept-encoding'] || '')
  let body = c.data
  if (c.br && /\bbr\b/.test(ae)) { body = c.br; h['Content-Encoding'] = 'br' } else if (c.gz && /gzip/.test(ae)) { body = c.gz; h['Content-Encoding'] = 'gzip' }
  h['Content-Length'] = body.length
  res.writeHead(200, h)
  res.end(req.method === 'HEAD' ? undefined : body)
})

const wss = new WebSocketServer({ server, path: '/live', maxPayload: 32768 })
const players = new Map() // id -> { ws, name, avatar, s: [x, y, z, yaw, speed, wave] }
let nextId = 1

const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 18)
const num = (v, lim = 1e6) => (Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0)
const emote = (v) => Math.max(0, Math.min(31, Math.floor(num(v)) || 0)) // what the character is doing (wave, dance, punch…)
const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m))
const broadcast = (m, except) => { const s = JSON.stringify(m); for (const [id, p] of players) if (id !== except && p.ws.readyState === 1) p.ws.send(s) }
const info = (id, p) => ({ id, name: p.name, avatar: p.avatar, s: p.s })

wss.on('connection', (ws) => {
  let id = 0, msgs = 0, window0 = Date.now()
  ws.on('message', (raw) => {
    // simple flood guard: at most 60 messages a second
    const now = Date.now()
    if (now - window0 > 1000) { window0 = now; msgs = 0 }
    if (++msgs > 60) return
    let m
    try { m = JSON.parse(raw) } catch { return }
    if (!m || typeof m !== 'object') return
    if (m.t === 'hello' && !id) {
      if (players.size >= MAX_PLAYERS) { send(ws, { t: 'full' }); ws.close(); return }
      const name = clean(m.name) || 'Guest'
      const avatar = Math.max(0, Math.min(AVATARS - 1, Math.floor(num(m.avatar)) || 0))
      id = nextId++
      const p = { ws, name, avatar, s: [0, 0, 0, 0, 0, 0] }
      players.set(id, p)
      send(ws, { t: 'welcome', id, now: Date.now(), players: [...players].filter(([k]) => k !== id).map(([k, v]) => info(k, v)), kept: [...keep.flowers.values(), ...lettersFor(name)] })
      broadcast({ t: 'join', ...info(id, p) }, id)
      console.log(`+ ${name} (${players.size} in the garden)`)
    } else if (!id) return
    else if (m.t === 's' && Array.isArray(m.s)) {
      const s = m.s
      players.get(id).s = [num(s[0]), num(s[1], 1e4), num(s[2]), num(s[3], 100), num(s[4], 50), emote(s[5])]
    } else if (m.t === 'to') {
      // a private message to one player: voice call set-up, invitations, hits in a play-fight.
      // The server only passes it on (it never reads voice or keeps anything).
      const to = players.get(Math.floor(num(m.to)))
      if (to && m.d && typeof m.d === 'object') send(to.ws, { t: 'to', from: id, d: m.d })
    } else if (m.t === 'keep' && Array.isArray(m.items)) {
      // planted flowers and letters (new ones, or copies a browser kept from before)
      for (const it of m.items.slice(0, 40)) addKeep(it, id)
    } else if (m.t === 'fx' && m.d && typeof m.d === 'object' && JSON.stringify(m.d).length < 300) {
      // something happened to an animal (tapped, startled): everyone sees it
      broadcast({ t: 'fx', from: id, d: m.d }, id)
    } else if (m.t === 'greet') {
      const g = Math.floor(num(m.g))
      if (g >= 0 && g < GREETS) broadcast({ t: 'greet', id, g }, 0)
    }
  })
  ws.on('close', () => {
    if (!id) return
    const p = players.get(id)
    players.delete(id)
    broadcast({ t: 'leave', id })
    console.log(`- ${p?.name} (${players.size} in the garden)`)
  })
  ws.on('error', () => {})
})

// everyone's position, ten times a second
setInterval(() => {
  if (players.size < 2) return
  broadcast({ t: 'tick', p: [...players].map(([id, p]) => [id, ...p.s]) })
}, 100)

server.listen(PORT, () => console.log(`Live garden on http://localhost:${PORT}  (websocket /live)`))
