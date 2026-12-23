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

const wss = new WebSocketServer({ server, path: '/live', maxPayload: 16384 })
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
      send(ws, { t: 'welcome', id, now: Date.now(), players: [...players].filter(([k]) => k !== id).map(([k, v]) => info(k, v)) })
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
