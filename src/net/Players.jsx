import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { live, useValley } from '../store'
import { useNet } from './net'
import { AVATARS } from './avatars'
import { AnimeBody, animate } from './Anime'

// Everyone in the garden as an anime-style 3D character, with their name floating above their head
// and their greetings popping up in a bubble.

const DELAY = 160 // ms: others are drawn this far in the past, always between two real positions
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a))

/** one character: walks, runs, waves, wears a name tag. `src()` gives { x, feet, z, yaw, wave } */
export function Avatar({ a, index, src, name, me, greetOf }) {
  const root = useRef(), parts = useRef({}), bubble = useRef()
  const st = useMemo(() => ({ init: false, x: 0, z: 0, speed: 0, body: 0 }), [])
  useFrame((_, dtRaw) => {
    const dt = Math.min(Math.max(dtRaw, 1e-4), 0.05), t = live.time, o = root.current
    if (!o) return
    const s = src()
    if (!s) return
    // how fast the body is really moving, measured from where it is drawn (so the steps match the ground)
    if (!st.init) { st.x = s.x; st.z = s.z; st.body = s.yaw; st.init = true }
    const vx = (s.x - st.x) / dt, vz = (s.z - st.z) / dt
    st.x = s.x; st.z = s.z
    let v = Math.hypot(vx, vz)
    if (v > 30) v = 0 // a teleport, not a run
    st.speed = THREE.MathUtils.damp(st.speed, v, 10, dt)
    // the body faces where it walks; standing, it turns to where they look once the head can't turn further
    let want = st.body
    if (st.speed > 0.35 && v > 0.2) want = Math.atan2(vx, vz)
    else if (Math.abs(angle(s.yaw - st.body)) > 0.9) want = s.yaw
    st.body += angle(want - st.body) * (1 - Math.exp(-dt * (st.speed > 0.35 ? 9 : 4)))
    st.look = THREE.MathUtils.clamp(angle(s.yaw - st.body), -0.8, 0.8)
    o.position.set(s.x, s.feet, s.z)
    o.rotation.y = st.body
    animate(parts.current, st, st.speed, s.wave, t, dt)
    // greeting bubble
    const g = greetOf(), el = bubble.current
    if (el) {
      const on = g && t - g.t < 4
      if (on && el.textContent !== g.text) el.textContent = g.text
      el.classList.toggle('on', !!on)
    }
  })
  return (
    <group ref={root}>
      <AnimeBody a={a} index={index} parts={parts} />
      <Html position={[0, a.g === 'f' ? 1.85 : 1.95, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
        <div className={`ptag ${me ? 'me' : ''}`}>
          <span ref={bubble} className="pgreet" />
          {!me && <b style={{ '--c': a.accent }}>{name}</b>}
        </div>
      </Html>
    </group>
  )
}

function Remote({ id }) {
  const o = live.players.get(id)
  const out = useMemo(() => ({ x: 0, feet: 0, z: 0, yaw: 0, wave: 0 }), [])
  const src = () => {
    const p = live.players.get(id)
    if (!p) return null
    const buf = p.buf, rt = performance.now() - DELAY
    let A, B
    if (!buf.length) A = B = { t: 0, s: p.s }
    else if (rt <= buf[0].t) A = B = buf[0]
    else if (rt >= buf[buf.length - 1].t) A = B = buf[buf.length - 1]
    else for (let i = buf.length - 1; i > 0; i--) if (buf[i - 1].t <= rt) { A = buf[i - 1]; B = buf[i]; break }
    // drop what is no longer needed
    while (buf.length > 2 && buf[1].t < rt) buf.shift()
    const k = B === A || B.t - A.t < 1 ? 1 : THREE.MathUtils.clamp((rt - A.t) / (B.t - A.t), 0, 1) // updates can arrive in the same millisecond
    const a = A.s, b = B.s
    const jump = Math.hypot(b[0] - a[0], b[2] - a[2]) > 25 // they used "Go" across the map: no sliding
    const u = jump ? 1 : k
    out.x = a[0] + (b[0] - a[0]) * u; out.feet = a[1] + (b[1] - a[1]) * u; out.z = a[2] + (b[2] - a[2]) * u
    out.yaw = a[3] + angle(b[3] - a[3]) * u
    out.wave = b[5]
    p.p = out
    return out
  }
  const greetOf = () => { const p = live.players.get(id); return p?.greet ? { text: p.greet, t: p.greetT } : null }
  if (!o) return null
  return <Avatar a={AVATARS[o.avatar] || AVATARS[0]} index={o.avatar} src={src} name={o.name} greetOf={greetOf} />
}

export default function Players() {
  const roster = useNet((s) => s.roster), me = useNet((s) => s.me)
  const view = useValley((s) => s.view)
  const mine = () => live.me && { x: live.me.x, feet: live.me.feet, z: live.me.z, yaw: live.me.yaw, wave: live.myGreet && live.time - live.myGreet.t < 2.5 }
  const myGreet = () => live.myGreet
  return (
    <>
      {me && view === 'third' && <Avatar a={AVATARS[me.avatar] || AVATARS[0]} index={me.avatar} src={mine} name={me.name} me greetOf={myGreet} />}
      {roster.map((p) => <Remote key={p.id} id={p.id} />)}
    </>
  )
}
