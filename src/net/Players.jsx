import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { live, useValley } from '../store'
import { heightAt } from '../world/terrain'
import { useNet } from './net'
import { AVATARS } from './avatars'
import { AnimeBody, animate } from './Anime'
import { myEmote } from './net'
import { usePlay, playTick, HUNT_N } from './play'
import { Bird, SPECIES } from '../creatures/Cockatiels'
import { hash } from '../world/shared'
import { beatTick } from '../audio/music'

// Everyone in the garden as an anime-style 3D character, with their name floating above their head
// and their greetings popping up in a bubble.

const DELAY = 160 // ms: others are drawn this far in the past, always between two real positions
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a))

/** one character: walks, runs, waves, wears a name tag. `src()` gives { x, feet, z, yaw, wave } */
export function Avatar({ a, index, id, src, name, me, greetOf }) {
  const root = useRef(), parts = useRef({}), bubble = useRef(), tag = useRef()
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
    else if (Math.abs(angle(s.yaw - st.body)) > 0.9 || (s.emote > 1 && st.speed < 0.35)) want = s.yaw // during an action, face where they face
    st.body += angle(want - st.body) * (1 - Math.exp(-dt * (st.speed > 0.35 ? 9 : 4)))
    st.look = THREE.MathUtils.clamp(angle(s.yaw - st.body), -0.8, 0.8)
    o.position.set(s.x, s.feet, s.z)
    o.rotation.y = st.body
    animate(parts.current, st, st.speed, s.emote, t, dt)
    // greeting bubble
    const g = greetOf(), el = bubble.current
    if (el) {
      const on = g && t - g.t < 4
      if (on && el.textContent !== g.text) el.textContent = g.text
      el.classList.toggle('on', !!on)
    }
    // name tag: talking (voice), partner, "it" in a game of tag
    const tg = tag.current
    if (tg) {
      const lv = live.voiceLevel?.get(me ? 'me' : id) || 0
      tg.style.setProperty('--lv', lv.toFixed(2))
      tg.classList.toggle('talk', lv > 0.06)
      const P = usePlay.getState()
      tg.classList.toggle('partner', !me && P.partner === id)
      tg.classList.toggle('it', P.act?.kind === 'tag' && P.act.it === (me ? 'me' : id))
      tg.classList.toggle('hid', !me && live.hidden === id) // hide and seek: no name tag giving them away
    }
    // a little bird comes to sit on the shoulder of someone who stands still for a while
    const still = st.speed < 0.12 && (!s.emote || s.emote === 1 || s.emote === 3 || s.emote === 13 || s.emote === 14 || s.emote === 20)
    st.still = still ? (st.still || 0) + dt : 0
  })
  return (
    <group ref={root}>
      <AnimeBody a={a} index={index} parts={parts} />
      <ShoulderBird st={st} seed={typeof id === 'string' ? id.length * 7 + id.charCodeAt(0) : index} />
      <Html position={[0, a.g === 'f' ? 1.85 : 1.95, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
        <div ref={tag} className={`ptag ${me ? 'me' : ''}`}>
          <span ref={bubble} className="pgreet" />
          <i className="pit">IT</i>
          {me ? <em className="pmic" aria-hidden="true">🎙️</em>
            : <b style={{ '--c': a.accent }} onClick={() => usePlay.getState().set({ sheet: id })} role="button" title={`Play with ${name}`}><em className="pmic" aria-hidden="true">🎙️</em><span className="pheart">💞 </span>{name}</b>}
        </div>
      </Html>
    </group>
  )
}

function Remote({ id }) {
  const o = live.players.get(id)
  const out = useMemo(() => ({ x: 0, feet: 0, z: 0, yaw: 0, emote: 0 }), [])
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
    out.emote = b[5]
    p.p = out
    return out
  }
  const greetOf = () => { const p = live.players.get(id); return p?.greet ? { text: p.greet, t: p.greetT } : null }
  if (!o) return null
  return <Avatar a={AVATARS[o.avatar] || AVATARS[0]} index={o.avatar} id={id} src={src} name={o.name} greetOf={greetOf} />
}

export default function Players() {
  const roster = useNet((s) => s.roster), me = useNet((s) => s.me)
  const view = useValley((s) => s.view)
  const mine = () => live.me && { x: live.me.x, feet: live.me.feet, z: live.me.z, yaw: live.me.yaw, emote: myEmote() }
  const myGreet = () => live.myGreet
  return (
    <>
      {me && view === 'third' && <Avatar a={AVATARS[me.avatar] || AVATARS[0]} index={me.avatar} src={mine} name={me.name} me greetOf={myGreet} />}
      {roster.map((p) => <Remote key={p.id} id={p.id} />)}
      <Games />
    </>
  )
}

/** a cockatiel or sparrow that flies in and perches on a still player's shoulder, and flies off when they move */
const SHOULDER = new THREE.Vector3(0.17, 1.36, -0.02)
function ShoulderBird({ st, seed }) {
  const g = useRef(), wings = useRef([])
  const sp = hash(seed, 3) < 0.5 ? SPECIES.cockatiel : SPECIES.sparrow
  const b = useMemo(() => ({ k: 0, from: new THREE.Vector3(), side: hash(seed, 4) < 0.5 ? 1 : -1 }), [seed])
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), o = g.current
    if (!o) return
    const want = (st.still || 0) > 6 ? 1 : 0
    if (want && b.k === 0) b.from.set(b.side * (2 + hash(seed, live.time | 0) * 2), 3.5, 2.5 - hash(seed, 5) * 5)
    b.k = want ? Math.min(1, b.k + dt / 2.2) : Math.max(0, b.k - dt / 1.4)
    o.visible = b.k > 0
    if (!o.visible) return
    const e = b.k * b.k * (3 - 2 * b.k)
    const sx = SHOULDER.x * b.side
    o.position.set(THREE.MathUtils.lerp(b.from.x, sx, e), THREE.MathUtils.lerp(b.from.y, SHOULDER.y, e) + Math.sin(Math.PI * e) * 0.4, THREE.MathUtils.lerp(b.from.z, SHOULDER.z, e))
    o.rotation.y = e > 0.97 ? Math.sin(live.time * 0.7 + seed) * 0.6 : Math.atan2(sx - b.from.x, SHOULDER.z - b.from.z) + (want ? 0 : Math.PI)
    const flying = e < 0.97
    wings.current.forEach((w, i) => { if (w) w.rotation.z = (i ? -1 : 1) * (flying ? Math.sin(live.time * sp.flap * 1.4) * 0.9 : -0.1) })
    o.scale.setScalar(sp.scale * 0.55)
  })
  return <group ref={g} visible={false}><Bird wings={wings} sp={sp} perched /></group>
}

/** a handful of petals flying in an arc and bursting on whoever they hit */
const PET_G = new THREE.SphereGeometry(1, 6, 4); PET_G.scale(0.05, 0.012, 0.035)
const PET_M = new THREE.MeshBasicMaterial({ color: '#ff9cc4' })
const NP = 60
function PetalShots() {
  const inst = useRef()
  const m4 = useMemo(() => new THREE.Matrix4(), []), q = useMemo(() => new THREE.Quaternion(), []), e = useMemo(() => new THREE.Euler(), []), v = useMemo(() => new THREE.Vector3(), []), sc = useMemo(() => new THREE.Vector3(1, 1, 1), [])
  const col = useMemo(() => ['#ff9cc4', '#ffd1e3', '#ff6fa8', '#fff0f6', '#ffb3c7'].map((c) => new THREE.Color(c)), [])
  useFrame(() => {
    const I = inst.current
    if (!I) return
    let n = 0
    for (const p of live.petals || []) {
      const age = live.time - p.t
      if (age > 1.6) continue
      for (let j = 0; j < 12 && n < NP; j++, n++) {
        const r = hash(p.seed * 100, j), r2 = hash(p.seed * 100, j, 2)
        let x, y, z
        if (age < 0.6) {
          const u = age / 0.6, y0 = heightAt(p.x0, p.z0) + 1.3, y1 = heightAt(p.x1, p.z1) + 1.2
          x = p.x0 + (p.x1 - p.x0) * u + (r - 0.5) * 0.4 * u; z = p.z0 + (p.z1 - p.z0) * u + (r2 - 0.5) * 0.4 * u
          y = y0 + (y1 - y0) * u + Math.sin(Math.PI * u) * 1.6
        } else {
          // burst: the petals scatter and flutter down
          const w = age - 0.6, a = r * Math.PI * 2, sp = (p.hit ? 1.6 : 0.8) * (0.5 + r2)
          x = p.x1 + Math.cos(a) * sp * w; z = p.z1 + Math.sin(a) * sp * w
          y = heightAt(p.x1, p.z1) + 1.2 + (p.hit ? 1.2 : 0.3) * w - 1.4 * w * w
        }
        e.set(live.time * 5 + j, j, live.time * 3); q.setFromEuler(e)
        m4.compose(v.set(x, y, z), q, sc)
        I.setMatrixAt(n, m4); I.setColorAt(n, col[j % col.length])
      }
    }
    I.count = n
    I.instanceMatrix.needsUpdate = true
    if (I.instanceColor) I.instanceColor.needsUpdate = true
  })
  return <instancedMesh ref={inst} args={[PET_G, PET_M, NP]} frustumCulled={false} />
}

/** the glowing rare flowers of a hunt */
const HUNT_COL = ['#7ff7ff', '#ffe27a', '#ff9bf0', '#a6ff8a', '#c6a0ff']
function HuntFlowers({ act }) {
  const refs = useRef([])
  useFrame(() => {
    refs.current.forEach((o, i) => {
      if (!o) return
      o.visible = !act.taken.includes(i)
      o.position.y = act.spots[i].y + 0.55 + Math.sin(live.time * 2 + i) * 0.12
      o.rotation.y = live.time * 1.5 + i
      const s = 1 + Math.sin(live.time * 4 + i) * 0.12; o.scale.setScalar(s)
    })
  })
  return act.spots.slice(0, HUNT_N).map((p, i) => (
    <group key={i} ref={(o) => (refs.current[i] = o)} position={[p.x, p.y + 0.55, p.z]}>
      {Array.from({ length: 6 }, (_, k) => (
        <mesh key={k} rotation={[0.5, (k / 6) * Math.PI * 2, 0]} position={[Math.sin((k / 6) * Math.PI * 2) * 0.12, 0, Math.cos((k / 6) * Math.PI * 2) * 0.12]}>
          <sphereGeometry args={[0.1, 8, 6]} />
          <meshBasicMaterial color={HUNT_COL[p.c]} toneMapped={false} />
        </mesh>
      ))}
      <mesh><sphereGeometry args={[0.08, 10, 8]} /><meshBasicMaterial color="#ffffff" toneMapped={false} /></mesh>
      <mesh position={[0, 3, 0]}>
        <cylinderGeometry args={[0.05, 0.25, 6, 8, 1, true]} />
        <meshBasicMaterial color={HUNT_COL[p.c]} transparent opacity={0.25} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  ))
}

/** the 3D side of the games: a glowing finish beacon in a race; checks for tags and finish lines */
function Games() {
  const act = usePlay((s) => s.act)
  const beam = useRef()
  useFrame(() => {
    beatTick()
    playTick()
    if (beam.current) beam.current.material.opacity = 0.35 + Math.sin(live.time * 4) * 0.15
  })
  if (act?.kind === 'hunt') return <><HuntFlowers act={act} /><PetalShots /></>
  if (act?.kind !== 'race') return <PetalShots />
  const g = act.goal
  return (
    <group position={[g.x, heightAt(g.x, g.z), g.z]}>
      <mesh ref={beam} position={[0, 15, 0]}>
        <cylinderGeometry args={[1.2, 1.2, 30, 24, 1, true]} />
        <meshBasicMaterial color="#ffd36e" transparent opacity={0.4} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[2, 2.5, 40]} />
        <meshBasicMaterial color="#fff3b0" transparent opacity={0.85} toneMapped={false} />
      </mesh>
      <Html position={[0, 3.2, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}><div className="goal-tag">🏁 Finish</div></Html>
    </group>
  )
}
