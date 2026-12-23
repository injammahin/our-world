import { create } from 'zustand'
import { live } from '../store'
import { sfx } from '../audio/ambience'
import { clock, setSender, gotAnimalEvent } from '../world/shared'
import { mergeKept, allKept, setKeepSender } from './keep'

// the greetings everyone can send (the server only relays their index)
export const GREETS = ['👋 Hi!', 'Hello! 😊', "Let's go! 🏃", "Let's play! 🎈", 'Come here! 💫', 'Follow me! 🌸', 'Wow! ✨', 'Love this ❤️']

/** who's in the garden (re-renders only on join / leave / greet) */
export const useNet = create((set) => ({
  status: 'off',      // off | connecting | live | offline
  me: null,           // { id, name, avatar }
  roster: [],         // [{ id, name, avatar }] — everyone else
  feed: [],           // recent greetings [{ key, name, text }]
  target: null,       // id of the friend she's looking for
  set: (p) => set(p),
}))

// per-frame state of the others, read by the 3D scene: id -> { name, avatar, s (latest), p (smoothed), greet, greetT, wave }
live.players = new Map()
live.myGreet = null // { text, t } — my own greeting bubble

let ws = null, retry = 0, hello = null, sendTimer = null, lastSent = '', lastSentT = 0, everOpen = false
let mode = 'ws' // 'ws' (our own live server) | 'p2p' (players connect straight to each other, e.g. on Vercel)
let room = null, acts = null
// private messages to one player (voice call set-up, invitations, play-fight hits): handlers get (fromId, data)
const directHandlers = new Set()
export const onDirect = (fn) => { directHandlers.add(fn); return () => directHandlers.delete(fn) }
const gotDirect = (from, d) => { if (d && typeof d === 'object' && live.players.has(from)) for (const fn of directHandlers) fn(from, d) }
// told when someone arrives / leaves (voice uses it)
const peerHooks = new Set()
export const onPeers = (fn) => { peerHooks.add(fn); return () => peerHooks.delete(fn) }
export const netMode = () => mode
export const p2pRoom = () => room
/** what my character is doing right now (an emote code, see EMOTE in Anime.jsx), sent with my position */
live.emote = { code: 0, until: 0 }
// the live server: the same site by default (npm run serve / Render), or set VITE_LIVE_URL
// (e.g. wss://our-world.onrender.com/live) when the page itself is hosted somewhere static like Vercel
const LIVE_URL = import.meta.env.VITE_LIVE_URL
const wsUrl = () => LIVE_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`

// everything that comes from other players is checked before use
const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 18)
const num = (v, lim = 1e6) => (Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0)
const emoteOf = (v) => Math.max(0, Math.min(31, Math.floor(num(v)) || 0))
const cleanS = (s) => (Array.isArray(s) ? [num(s[0]), num(s[1], 1e4), num(s[2]), num(s[3], 100), num(s[4], 50), emoteOf(s[5])] : null)
const cleanAvatar = (a) => Math.max(0, Math.min(23, Math.floor(num(a)) || 0))

// every position update is kept with the time it arrived, so the others can be drawn gliding
// smoothly between them (a little in the past) instead of jumping ten times a second
function snap(o, s) {
  const now = performance.now(), last = o.buf[o.buf.length - 1]
  // after a pause (standing still sends nothing), start the move from where they stood just now
  if (last && now - last.t > 250) o.buf.push({ t: now - 100, s: last.s })
  o.buf.push({ t: now, s })
  if (o.buf.length > 40) o.buf.splice(0, o.buf.length - 40)
  o.s = s
}
function upsert(p) {
  let o = live.players.get(p.id)
  if (!o) { o = { s: p.s || [0, 0, 0, 0, 0, 0], buf: [], p: null, greet: null, greetT: 0 }; live.players.set(p.id, o) }
  o.name = p.name; o.avatar = p.avatar
  if (p.s) snap(o, p.s)
  return o
}
const syncRoster = () => useNet.getState().set({ roster: [...live.players].map(([id, o]) => ({ id, name: o.name, avatar: o.avatar })) })
export function pushFeed(name, text) {
  const item = { key: Math.random(), name, text }
  useNet.getState().set({ feed: [...useNet.getState().feed, item].slice(-4) })
  setTimeout(() => useNet.getState().set({ feed: useNet.getState().feed.filter((x) => x !== item) }), 6000)
}
function gotGreet(id, g) {
  const text = GREETS[g]
  const o = live.players.get(id)
  if (!text || !o) return
  o.greet = text; o.greetT = live.time
  pushFeed(o.name, text); sfx.pop()
}
function gone(id) {
  const o = live.players.get(id)
  if (!o) return
  live.players.delete(id); syncRoster()
  pushFeed(o.name, 'left the garden 👋')
  if (useNet.getState().target === id) useNet.getState().set({ target: null })
  for (const fn of peerHooks) fn('leave', id)
}

function open() {
  useNet.getState().set({ status: 'connecting' })
  try { ws = new WebSocket(wsUrl()) } catch { ws = null; return fallback() }
  ws.onopen = () => { retry = 0; everOpen = true; ws.send(JSON.stringify({ t: 'hello', ...hello })) }
  ws.onmessage = (e) => {
    let m
    try { m = JSON.parse(e.data) } catch { return }
    const N = useNet.getState()
    if (m.t === 'welcome') {
      // the server's clock, so the animals move the same for everyone (half the trip time is a fair guess)
      if (Number.isFinite(m.now)) clock.offset = m.now - Date.now() + 40
      live.players.clear()
      m.players.forEach(upsert)
      N.set({ status: 'live', me: { id: m.id, ...hello } })
      syncRoster()
      for (const p of m.players) for (const fn of peerHooks) fn('join', p.id) // (voice says hi to everyone already here)
      // the garden's memory: take what the server has, hand back what only this browser remembers
      mergeKept(m.kept)
      const have = new Set((m.kept || []).map((k) => k.id)), mine = allKept().filter((k) => !have.has(k.id))
      for (let i = 0; i < mine.length; i += 30) ws.send(JSON.stringify({ t: 'keep', items: mine.slice(i, i + 30) }))
    } else if (m.t === 'join') {
      upsert(m); syncRoster(); pushFeed(m.name, 'entered the garden 🌷'); sfx.pop()
      for (const fn of peerHooks) fn('join', m.id)
    } else if (m.t === 'leave') {
      gone(m.id)
    } else if (m.t === 'tick') {
      for (const [id, ...s] of m.p) { if (id === N.me?.id) continue; const o = live.players.get(id); if (o) snap(o, s) }
    } else if (m.t === 'greet') {
      if (m.id !== N.me?.id) gotGreet(m.id, m.g)
    } else if (m.t === 'to') {
      gotDirect(m.from, m.d)
    } else if (m.t === 'kept') {
      mergeKept(m.items)
    } else if (m.t === 'fx') {
      gotAnimalEvent({ ...m.d, who: m.from })
    }
  }
  ws.onclose = () => {
    ws = null
    live.players.clear(); syncRoster()
    for (const fn of peerHooks) fn('reset')
    // no live server here at all (a static host like Vercel): connect to the others directly instead
    if (!everOpen && !LIVE_URL) return fallback()
    useNet.getState().set({ status: 'offline' })
    if (hello) setTimeout(open, Math.min(10000, 1000 * 2 ** retry++)) // keep trying, the garden works alone meanwhile
  }
  ws.onerror = () => {}
}

/** peer-to-peer: everyone on the page finds each other through public Nostr relays, then talks directly (WebRTC) */
async function fallback() {
  if (room) return
  mode = 'p2p'
  useNet.getState().set({ status: 'connecting' })
  let joinRoom
  try { ({ joinRoom } = await import('trystero')) } catch { useNet.getState().set({ status: 'offline' }); return }
  // identity 'none': every tab is its own player, even in the same browser
  // optional TURN relay (VITE_TURN_URLS / VITE_TURN_USER / VITE_TURN_PASS): lets players on
  // different networks / mobile data reach each other when a direct link is blocked
  const turn = import.meta.env.VITE_TURN_URLS
  const turnConfig = turn ? [{ urls: turn.split(',').map((u) => u.trim()), username: import.meta.env.VITE_TURN_USER, credential: import.meta.env.VITE_TURN_PASS }] : undefined
  room = joinRoom({ appId: 'nowrin-dream-garden/our-world', identity: 'none', turnConfig }, 'garden')
  const hi = room.makeAction('hi'), st = room.makeAction('st'), gr = room.makeAction('gr'), to = room.makeAction('to'), fx = room.makeAction('fx'), kp = room.makeAction('kp')
  acts = { hi, st, gr, to, fx, kp }
  kp.onMessage((d, { peerId }) => { if (ok(peerId) && Array.isArray(d)) mergeKept(d.slice(0, 40)) })
  const counts = new Map() // flood guard per peer
  const ok = (id) => {
    const now = Date.now(), c = counts.get(id) || { n: 0, t: now }
    if (now - c.t > 1000) { c.n = 0; c.t = now }
    counts.set(id, c)
    return ++c.n <= 40
  }
  room.onPeerJoin(({ peerId }) => { hi.send(hello, { target: peerId }).catch(() => {}); lastSent = ''; for (const fn of peerHooks) fn('join', peerId)
    // share the flowers (and the letters for them) with whoever arrives
    const items = allKept().filter((k) => k.type === 'flower').slice(-40); if (items.length) kp.send(items, { target: peerId }).catch(() => {}) })
  room.onPeerLeave(({ peerId }) => { counts.delete(peerId); gone(peerId) })
  hi.onMessage((d, { peerId }) => {
    if (!ok(peerId) || !d || typeof d !== 'object') return
    const isNew = !live.players.has(peerId)
    if (!isNew && live.players.size >= 60) return
    upsert({ id: peerId, name: clean(d.name) || 'Guest', avatar: cleanAvatar(d.avatar) })
    syncRoster()
    if (isNew) { pushFeed(clean(d.name) || 'Guest', 'entered the garden 🌷'); sfx.pop() }
  })
  st.onMessage((d, { peerId }) => {
    if (!ok(peerId)) return
    const o = live.players.get(peerId), s = cleanS(d)
    if (o && s) snap(o, s)
  })
  gr.onMessage((d, { peerId }) => { if (ok(peerId)) gotGreet(peerId, Math.floor(num(d))) })
  to.onMessage((d, { peerId }) => { if (ok(peerId)) gotDirect(peerId, d) })
  fx.onMessage((d, { peerId }) => { if (ok(peerId) && d && typeof d === 'object') gotAnimalEvent({ ...d, who: peerId }) })
  useNet.getState().set({ status: 'live', me: { id: 'me', ...hello } })
}

function sendState(s) {
  if (mode === 'ws') { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 's', s })); return }
  if (acts && live.players.size) acts.st.send(s).catch(() => {})
}

/** enter the garden with a name and a character */
export function join(name, avatar) {
  hello = { name, avatar }
  useNet.getState().set({ me: { id: 0, name, avatar } })
  if (!ws && !room) open()
  clearInterval(sendTimer)
  // my position, ten times a second (when it changed, and once a second anyway so newcomers see me)
  sendTimer = setInterval(() => {
    const me = live.me
    if (!me) return
    const s = [+me.x.toFixed(2), +me.feet.toFixed(2), +me.z.toFixed(2), +me.yaw.toFixed(3), +me.speed.toFixed(2), myEmote()]
    const k = s.join(), now = Date.now()
    if (k !== lastSent || (mode === 'p2p' && now - lastSentT > 1000)) { lastSent = k; lastSentT = now; sendState(s) }
  }, 100)
}

/** my current emote code: an action (punch, dance…) if one is playing, else a wave while greeting */
export function myEmote() {
  const e = live.emote
  if (e.code && (e.until === 0 || live.time < e.until)) return e.code
  if (e.code && e.until && live.time >= e.until) e.code = 0
  return live.myGreet && live.time - live.myGreet.t < 2.5 ? 1 : 0
}
/** play an emote on my character for `secs` seconds (0 = until changed) */
export function setEmote(code, secs = 0) { live.emote.code = code; live.emote.until = secs ? live.time + secs : 0 }

// new flowers and letters go to the server (which tells the right people), or straight to the others
setKeepSender((items) => {
  if (mode === 'ws') { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'keep', items })) }
  else if (acts && live.players.size) acts.kp.send(items).catch(() => {})
})
/** where the live server is (for the voice relay logins) */
export const serverBase = () => (LIVE_URL ? LIVE_URL.replace(/^ws/, 'http').replace(/\/live$/, '') : '')

// animal events (taps, scares) go to everyone
setSender((ev) => {
  const d = { a: ev.a, kind: ev.kind, T0: +ev.T0.toFixed(3), dx: +(ev.dx || 0).toFixed(3), dz: +(ev.dz || 0).toFixed(3), x: +(ev.x || 0).toFixed(2), z: +(ev.z || 0).toFixed(2) }
  if (mode === 'ws') { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'fx', d })) }
  else if (acts && live.players.size) acts.fx.send(d).catch(() => {})
})

/** a private message to one player */
export function sendTo(id, d) {
  if (mode === 'ws') { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'to', to: id, d })) }
  else if (acts) acts.to.send(d, { target: id }).catch(() => {})
}

/** say hi (shown over my head for everyone, and in my own bubble) */
export function greet(g) {
  live.myGreet = { text: GREETS[g], t: live.time }
  sfx.pop()
  if (mode === 'ws') { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'greet', g })) }
  else if (acts) acts.gr.send(g).catch(() => {})
}
