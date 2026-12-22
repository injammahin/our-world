import { create } from 'zustand'
import { live } from '../store'
import { sfx } from '../audio/ambience'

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

let ws = null, retry = 0, hello = null, sendTimer = null, lastSent = ''
const wsUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`

function upsert(p) {
  let o = live.players.get(p.id)
  if (!o) { o = { s: p.s || [0, 0, 0, 0, 0, 0], p: null, greet: null, greetT: 0 }; live.players.set(p.id, o) }
  o.name = p.name; o.avatar = p.avatar
  if (p.s) o.s = p.s
  return o
}
const syncRoster = () => useNet.getState().set({ roster: [...live.players].map(([id, o]) => ({ id, name: o.name, avatar: o.avatar })) })
function pushFeed(name, text) {
  const item = { key: Math.random(), name, text }
  useNet.getState().set({ feed: [...useNet.getState().feed, item].slice(-4) })
  setTimeout(() => useNet.getState().set({ feed: useNet.getState().feed.filter((x) => x !== item) }), 6000)
}

function open() {
  useNet.getState().set({ status: 'connecting' })
  try { ws = new WebSocket(wsUrl()) } catch { useNet.getState().set({ status: 'offline' }); return }
  ws.onopen = () => { retry = 0; ws.send(JSON.stringify({ t: 'hello', ...hello })) }
  ws.onmessage = (e) => {
    let m
    try { m = JSON.parse(e.data) } catch { return }
    const N = useNet.getState()
    if (m.t === 'welcome') {
      live.players.clear()
      m.players.forEach(upsert)
      N.set({ status: 'live', me: { id: m.id, ...hello } })
      syncRoster()
    } else if (m.t === 'join') {
      upsert(m); syncRoster(); pushFeed(m.name, 'entered the garden 🌷'); sfx.pop()
    } else if (m.t === 'leave') {
      const o = live.players.get(m.id)
      live.players.delete(m.id); syncRoster()
      if (o) pushFeed(o.name, 'left the garden 👋')
      if (N.target === m.id) N.set({ target: null })
    } else if (m.t === 'tick') {
      for (const [id, ...s] of m.p) { if (id === N.me?.id) continue; const o = live.players.get(id); if (o) o.s = s }
    } else if (m.t === 'greet') {
      const text = GREETS[m.g] || ''
      if (m.id === N.me?.id) return
      const o = live.players.get(m.id)
      if (!o) return
      o.greet = text; o.greetT = live.time
      pushFeed(o.name, text); sfx.pop()
    }
  }
  ws.onclose = () => {
    ws = null
    useNet.getState().set({ status: 'offline' })
    live.players.clear(); syncRoster()
    if (hello) setTimeout(open, Math.min(10000, 1000 * 2 ** retry++)) // keep trying, the garden works alone meanwhile
  }
  ws.onerror = () => {}
}

/** enter the garden with a name and a character */
export function join(name, avatar) {
  hello = { name, avatar }
  useNet.getState().set({ me: { id: 0, name, avatar } })
  if (!ws) open()
  clearInterval(sendTimer)
  // my position, ten times a second (only when it changed)
  sendTimer = setInterval(() => {
    const me = live.me
    if (!me || !ws || ws.readyState !== 1) return
    const s = [+me.x.toFixed(2), +me.feet.toFixed(2), +me.z.toFixed(2), +me.yaw.toFixed(3), +me.speed.toFixed(2), live.myGreet && live.time - live.myGreet.t < 2.5 ? 1 : 0]
    const k = s.join()
    if (k !== lastSent) { lastSent = k; ws.send(JSON.stringify({ t: 's', s })) }
  }, 100)
}

/** say hi (shown over my head for everyone, and in my own bubble) */
export function greet(g) {
  live.myGreet = { text: GREETS[g], t: live.time }
  sfx.pop()
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'greet', g }))
}
