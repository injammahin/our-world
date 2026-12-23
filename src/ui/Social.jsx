import { useEffect, useRef, useState } from 'react'
import { live, useValley } from '../store'
import { useNet, join, greet, GREETS } from '../net/net'
import { AVATARS, portrait } from '../net/avatars'
import { HER, ME } from '../config'
import { sfx } from '../audio/ambience'
import PlayUI from './PlayUI'
import { startVoice } from '../net/voice'

/* ------------------------------------------------------------------ lobby: name + character */
export function Lobby() {
  const entered = useValley((s) => s.entered), set = useValley((s) => s.set)
  const [name, setName] = useState(() => localStorage.getItem('garden-name') || '')
  const [pick, setPick] = useState(() => Number(localStorage.getItem('garden-avatar') || 0))
  const [tab, setTab] = useState(() => (AVATARS[Number(localStorage.getItem('garden-avatar') || 0)]?.g === 'm' ? 'm' : 'f'))
  const [err, setErr] = useState(false)
  const nameRef = useRef()
  const go = (e) => {
    e?.preventDefault()
    const n = name.trim().slice(0, 18)
    // a name is needed: everyone inside sees it over your head
    if (!n) { setErr(true); nameRef.current?.focus(); try { navigator.vibrate?.(40) } catch { /* */ } return }
    localStorage.setItem('garden-name', n); localStorage.setItem('garden-avatar', String(pick))
    sessionStorage.setItem('garden-in', '1') // this tab is inside: a reload brings it straight back in
    join(n, pick)
    set({ entered: true })
    // voice is on from the start (unless they turned it off last time); the mic button mutes
    if (localStorage.getItem('garden-voice') !== 'off') startVoice()
    sfx.chime?.(false)
  }
  useEffect(() => { if (!entered && sessionStorage.getItem('garden-in') && localStorage.getItem('garden-name')) go() }, [])
  if (entered) return null
  const list = AVATARS.map((a, i) => ({ a, i })).filter(({ a }) => a.g === tab)
  return (
    <div className="lobby">
      <form className="lobby-card" onSubmit={go}>
        <h1>{HER}'s Dream Garden</h1>
        <p className="lobby-sub">Write your name, choose your character and step in. Everyone inside can see you 🌸</p>
        <input ref={nameRef} className={`lobby-name ${err ? 'err' : ''}`} value={name} onChange={(e) => { setName(e.target.value); if (e.target.value.trim()) setErr(false) }} placeholder="Your name (needed)" maxLength={18} autoComplete="off" enterKeyHint="go" />
        {err && <p className="lobby-err">Please write your name first 🌷</p>}
        <div className="lobby-tabs">
          <button type="button" className={tab === 'f' ? 'on' : ''} onClick={() => setTab('f')}>Girls</button>
          <button type="button" className={tab === 'm' ? 'on' : ''} onClick={() => setTab('m')}>Boys</button>
        </div>
        <div className="lobby-grid">
          {list.map(({ a, i }) => (
            <button type="button" key={i} className={`av ${pick === i ? 'on' : ''}`} onClick={() => { setPick(i); sfx.pop?.() }} style={{ '--c': a.accent }}>
              <span dangerouslySetInnerHTML={{ __html: portrait(a) }} />
              <small>{a.name}</small>
            </button>
          ))}
        </div>
        <button className={`lobby-go ${name.trim() ? '' : 'wait'}`} type="submit">{name.trim() ? `Enter the garden as ${name.trim().slice(0, 18)}` : 'Enter the garden'}</button>
      </form>
    </div>
  )
}

/* ------------------------------------------------------------------ helpers */
const dist = (p) => (live.me && p ? Math.hypot(p.x - live.me.x, p.z - live.me.z) : 0)
const posOf = (id) => { const o = live.players.get(id); if (!o) return null; const s = o.p || { x: o.s[0], z: o.s[2] }; return { x: s.x, z: s.z } }

/* ------------------------------------------------------------------ the mini-map (tap for the big map) */
function MiniMap({ onOpen }) {
  const cv = useRef()
  useEffect(() => {
    const id = setInterval(() => {
      const c = cv.current, me = live.me
      if (!c || !me) return
      const x = c.getContext('2d'), W = c.width, R = W / 2, range = 40, k = (R - 8) / range
      x.clearRect(0, 0, W, W)
      x.save(); x.beginPath(); x.arc(R, R, R - 1, 0, Math.PI * 2); x.clip()
      const g = x.createRadialGradient(R, R, 4, R, R, R); g.addColorStop(0, 'rgba(120,170,90,0.75)'); g.addColorStop(1, 'rgba(60,110,70,0.75)')
      x.fillStyle = g; x.fillRect(0, 0, W, W)
      x.strokeStyle = 'rgba(255,255,255,0.18)'; x.lineWidth = 1
      for (const r of [20, 40]) { x.beginPath(); x.arc(R, R, r * k, 0, Math.PI * 2); x.stroke() }
      // rotate so the way she faces is up
      const cy = Math.cos(me.yaw), sy = Math.sin(me.yaw), target = useNet.getState().target
      for (const [pid, o] of live.players) {
        if (live.hidden === pid) continue // hide and seek
        const p = posOf(pid), dx = p.x - me.x, dz = p.z - me.z
        let u = -(dx * cy - dz * sy), v = -(dx * sy + dz * cy) // right, up on the map
        const d = Math.hypot(u, v), lim = range * 0.98
        const edge = d > lim
        if (edge) { u *= lim / d; v *= lim / d }
        const px = R + u * k, py = R + v * k
        x.fillStyle = AVATARS[o.avatar]?.accent || '#fff'
        x.beginPath(); x.arc(px, py, edge ? 4 : 6, 0, Math.PI * 2); x.fill()
        x.strokeStyle = pid === target ? '#fff36a' : '#fff'; x.lineWidth = pid === target ? 3 : 1.5; x.stroke()
      }
      x.restore()
      // me: an arrow in the middle
      x.fillStyle = '#fff'; x.beginPath(); x.moveTo(R, R - 9); x.lineTo(R + 6, R + 6); x.lineTo(R, R + 3); x.lineTo(R - 6, R + 6); x.closePath(); x.fill()
      x.strokeStyle = 'rgba(255,255,255,0.8)'; x.lineWidth = 2; x.beginPath(); x.arc(R, R, R - 1.5, 0, Math.PI * 2); x.stroke()
    }, 100)
    return () => clearInterval(id)
  }, [])
  return <button className="minimap" onClick={onOpen} title="Open the map"><canvas ref={cv} width={128} height={128} /><span>Map</span></button>
}

function BigMap({ onClose }) {
  const roster = useNet((s) => s.roster), N = useNet()
  const cv = useRef()
  useEffect(() => {
    const draw = () => {
      const c = cv.current, me = live.me
      if (!c || !me) return
      const x = c.getContext('2d'), W = c.width, H = c.height
      const pts = [{ x: me.x, z: me.z, me: true }, ...[...live.players].filter(([id]) => live.hidden !== id).map(([id, o]) => ({ ...posOf(id), o, id }))]
      let x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x)), z0 = Math.min(...pts.map((p) => p.z)), z1 = Math.max(...pts.map((p) => p.z))
      const span = Math.max(80, x1 - x0, z1 - z0) * 1.25, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, k = Math.min(W, H) / span
      const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#8ec27a'); g.addColorStop(1, '#5f9a6e')
      x.fillStyle = g; x.fillRect(0, 0, W, H)
      // a field of little flower dots so the map feels like the garden
      for (let i = 0; i < 260; i++) { const h = Math.sin(i * 91.7) * 43758.5; const fx = (h - Math.floor(h)) * W, fy = ((h * 7.3) % 1 + 1) % 1 * H; x.fillStyle = ['#f6a0b8', '#ffe07a', '#ffffff', '#e8604a'][i % 4]; x.globalAlpha = 0.35; x.fillRect(fx, fy, 2.5, 2.5) }
      x.globalAlpha = 1
      x.font = '600 13px system-ui, sans-serif'; x.textAlign = 'center'
      for (const p of pts) {
        const px = W / 2 + (p.x - cx) * k, py = H / 2 + (p.z - cz) * k
        x.fillStyle = p.me ? '#ffffff' : AVATARS[p.o.avatar]?.accent || '#fff'
        x.beginPath(); x.arc(px, py, p.me ? 9 : 8, 0, Math.PI * 2); x.fill()
        x.strokeStyle = p.id && p.id === useNet.getState().target ? '#fff36a' : 'rgba(40,30,40,0.6)'; x.lineWidth = 2.5; x.stroke()
        x.fillStyle = '#fff'; x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = 4
        x.fillText(p.me ? `${useNet.getState().me?.name || 'You'} (you)` : p.o.name, px, py - 14); x.shadowBlur = 0
      }
    }
    draw(); const id = setInterval(draw, 200)
    return () => clearInterval(id)
  }, [])
  const goTo = (id) => {
    const p = posOf(id); if (!p || !live.teleport) return
    const a = Math.random() * Math.PI * 2
    live.teleport(p.x + Math.sin(a) * 2.5, p.z + Math.cos(a) * 2.5, Math.atan2(-Math.sin(a), -Math.cos(a)))
    sfx.sparkle?.(); onClose()
  }
  return (
    <div className="bigmap" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bigmap-card">
        <header><b>Garden map</b><span>{roster.length + 1} here</span><button className="pill" onClick={onClose}>Close</button></header>
        <canvas ref={cv} width={560} height={360} />
        <ul>
          {roster.length === 0 && <li className="empty">No one else is here yet. Share the link with your friends!</li>}
          {roster.map((p) => (
            <li key={p.id}>
              <span className="pdot" style={{ background: AVATARS[p.avatar]?.accent }} />
              <b>{p.name}</b><em>{Math.round(dist(posOf(p.id)))} m</em>
              <button className="chip" onClick={() => { N.set({ target: p.id }); onClose() }}>Find</button>
              <button className="chip go" onClick={() => goTo(p.id)}>Go ✨</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** an arrow at the top pointing to the friend she's looking for */
function Compass() {
  const target = useNet((s) => s.target), set = useNet((s) => s.set)
  const arrow = useRef(), label = useRef()
  useEffect(() => {
    if (!target) return
    const id = setInterval(() => {
      const o = live.players.get(target), p = posOf(target), me = live.me
      if (!o || !p || !me) return
      const d = dist(p)
      if (d < 3) { set({ target: null }); useNet.getState().set({ feed: [...useNet.getState().feed, { key: Math.random(), name: o.name, text: 'found! 💞' }].slice(-4) }); sfx.sparkle?.(); return }
      let a = Math.atan2(p.x - me.x, p.z - me.z) - me.yaw; a = Math.atan2(Math.sin(a), Math.cos(a))
      if (arrow.current) arrow.current.style.transform = `rotate(${-a}rad)`
      if (label.current) label.current.textContent = `${o.name} · ${Math.round(d)} m`
    }, 100)
    return () => clearInterval(id)
  }, [target])
  if (!target) return null
  return (
    <button className="compass" onClick={() => set({ target: null })} title="Stop looking">
      <span ref={arrow} className="compass-arrow">➤</span><span ref={label} />
    </button>
  )
}

/** greetings: a 👋 button that opens the list (keys 1–8 work too) */
function Greets() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const k = (e) => { if (e.target.closest?.('input')) return; const n = Number(e.key); if (n >= 1 && n <= GREETS.length) greet(n - 1) }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [])
  return (
    <div className={`greets ${open ? 'open' : ''}`}>
      {open && <div className="greet-list">{GREETS.map((g, i) => <button key={i} className="chip" onClick={() => { greet(i); setOpen(false) }}>{g}</button>)}</div>}
      <button className="greet-btn" onClick={() => setOpen(!open)} aria-label="Say hi">👋</button>
    </div>
  )
}

function Feed() {
  const feed = useNet((s) => s.feed)
  return <div className="feed">{feed.map((f) => <div key={f.key} className="feed-item"><b>{f.name}</b> {f.text}</div>)}</div>
}

function Online() {
  const status = useNet((s) => s.status), n = useNet((s) => s.roster.length)
  return <div className={`online ${status}`}><i />{status === 'live' ? `${n + 1} in the garden` : status === 'connecting' ? 'connecting…' : 'offline · reconnecting…'}</div>
}

export function ViewToggle() {
  const view = useValley((s) => s.view), set = useValley((s) => s.set)
  const eye = view === 'first'
  return (
    <button className={`pill view ${eye ? 'is-eye' : ''}`} onClick={() => { const v = eye ? 'third' : 'first'; localStorage.setItem('garden-view-v2', v); set({ view: v }) }} aria-pressed={eye}
      title={eye ? 'Show my character' : 'See through my own eyes'}>
      {eye
        ? <svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="3.2" /><path d="M6 21c0-4 2.7-7 6-7s6 3 6 7" fill="none" /></svg>
        : <svg viewBox="0 0 24 24"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z" fill="none" /><circle cx="12" cy="12" r="3" /></svg>}
      <span>{eye ? 'Character' : 'Eye view'}</span>
    </button>
  )
}

/** everything social on top of the garden */
export default function Social() {
  const entered = useValley((s) => s.entered), started = useValley((s) => s.started)
  const [big, setBig] = useState(false)
  if (!entered) return null
  return (
    <>
      <Online />
      <Feed />
      {started && <MiniMap onOpen={() => setBig(true)} />}
      <Compass />
      {started && <Greets />}
      {started && <PlayUI />}
      {big && <BigMap onClose={() => setBig(false)} />}
    </>
  )
}
