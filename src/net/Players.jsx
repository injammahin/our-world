import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { heightAt } from '../world/terrain'
import { live, useValley } from '../store'
import { useNet } from './net'
import { AVATARS } from './avatars'

// Everyone in the garden as a little 3D character, with their name floating above their head
// and their greetings popping up in a bubble.

const SPH = new THREE.SphereGeometry(1, 24, 16)
const CAP = new THREE.CapsuleGeometry(1, 1, 6, 14)
const HAIRCAP = (len) => { const g = new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, len); return g }
const CAPS = { 1.4: HAIRCAP(1.4), 1.65: HAIRCAP(1.65), 1.9: HAIRCAP(1.9), 2.2: HAIRCAP(2.2) }
const mat = (c, r = 0.75) => new THREE.MeshStandardMaterial({ color: c, roughness: r, emissive: c, emissiveIntensity: 0.12 })
const BLACK = mat('#1a1210', 0.2), WHITE = new THREE.MeshBasicMaterial({ color: '#ffffff' }), BLUSH = new THREE.MeshBasicMaterial({ color: '#ff8aa0', transparent: true, opacity: 0.45 })
const SHOE = mat('#3a2a2a', 0.6)

function Body({ a, parts }) {
  const M = useMemo(() => ({ skin: mat(a.skin, 0.65), hair: mat(a.hair, 0.55), top: mat(a.top), bottom: mat(a.bottom), accent: mat(a.accent) }), [a])
  const ref = (k) => (o) => (parts.current[k] = o)
  const S = ({ m, p, s, r }) => <mesh geometry={SPH} material={m} position={p} scale={s} rotation={r} castShadow />
  const C = ({ m, p, r = 1, l = 1, rot }) => <mesh geometry={CAP} material={m} position={p} scale={[r, l * 0.5, r]} rotation={rot} castShadow />
  const f = a.g === 'f', st = a.style
  const capLen = { short: 1.65, spiky: 1.65, side: 1.65, buzz: 1.4, cap: 1.65, curly: 1.9, long: 1.9, pony: 1.9, bun: 1.9, bob: 2.2, braids: 1.9 }[st] || 1.9
  return (
    <group ref={ref('body')}>
      {/* legs */}
      {[1, -1].map((s) => (
        <group key={s} ref={ref(s > 0 ? 'legL' : 'legR')} position={[s * 0.075, 0.8, 0]}>
          <C m={f ? M.skin : M.bottom} p={[0, -0.36, 0]} r={0.055} l={0.6} />
          <S m={SHOE} p={[0, -0.77, 0.03]} s={[0.06, 0.045, 0.1]} />
        </group>
      ))}
      {f ? (
        <mesh material={M.bottom} position={[0, 0.84, 0]} castShadow><cylinderGeometry args={[0.15, 0.27, 0.34, 20]} /></mesh>
      ) : <C m={M.bottom} p={[0, 0.86, 0]} r={0.14} l={0.1} />}
      {/* torso */}
      <C m={M.top} p={[0, 1.1, 0]} r={0.15} l={0.26} />
      <mesh material={M.skin} position={[0, 1.3, 0]}><cylinderGeometry args={[0.045, 0.05, 0.08, 10]} /></mesh>
      {/* arms */}
      {[1, -1].map((s) => (
        <group key={s} ref={ref(s > 0 ? 'armL' : 'armR')} position={[s * 0.2, 1.24, 0]}>
          <S m={M.top} p={[0, -0.04, 0]} s={0.062} />
          <C m={M.skin} p={[0, -0.22, 0]} r={0.043} l={0.34} />
          <S m={M.skin} p={[0, -0.43, 0]} s={0.05} />
        </group>
      ))}
      {/* head */}
      <group ref={ref('head')} position={[0, 1.47, 0]}>
        <S m={M.skin} s={[0.14, 0.145, 0.135]} />
        {[1, -1].map((s) => (
          <group key={s} position={[s * 0.048, 0.005, 0.122]}>
            <S m={BLACK} s={[0.019, 0.024, 0.012]} />
            <S m={WHITE} p={[s * 0.004, 0.008, 0.008]} s={0.0055} />
            <S m={BLUSH} p={[s * 0.022, -0.04, -0.008]} s={[0.022, 0.012, 0.006]} />
          </group>
        ))}
        <mesh material={BLACK} position={[0, -0.05, 0.13]} rotation={[0, 0, Math.PI]}><torusGeometry args={[0.018, 0.004, 6, 12, Math.PI]} /></mesh>
        {/* hair */}
        <mesh geometry={CAPS[capLen]} material={st === 'cap' ? M.accent : M.hair} scale={[0.152, 0.155, 0.152]} rotation={[-0.55, 0, 0]} position={[0, 0.012, -0.008]} castShadow />
        {st === 'cap' && <mesh material={M.accent} position={[0, 0.05, 0.14]} rotation={[0.25, 0, 0]}><boxGeometry args={[0.2, 0.012, 0.12]} /></mesh>}
        {st === 'long' && <S m={M.hair} p={[0, -0.12, -0.08]} s={[0.15, 0.24, 0.08]} />}
        {st === 'pony' && <group ref={ref('tail')} position={[0, 0.06, -0.15]}><S m={M.hair} p={[0, -0.12, -0.04]} s={[0.05, 0.14, 0.05]} /><S m={M.accent} s={0.025} /></group>}
        {st === 'bun' && <><S m={M.hair} p={[0, 0.15, -0.06]} s={0.07} /><S m={M.accent} p={[0, 0.1, -0.08]} s={[0.05, 0.015, 0.05]} /></>}
        {st === 'braids' && [1, -1].map((s) => <S key={s} m={M.hair} p={[s * 0.12, -0.16, -0.03]} s={[0.04, 0.15, 0.04]} />)}
        {st === 'curly' && [[0, 0.13, 0], [0.09, 0.1, 0.03], [-0.09, 0.1, 0.03], [0.12, 0.03, -0.04], [-0.12, 0.03, -0.04], [0, 0.08, -0.1], [0.07, 0.12, -0.06], [-0.07, 0.12, -0.06]].map((p, i) => <S key={i} m={M.hair} p={p} s={0.065} />)}
        {st === 'spiky' && [-0.08, -0.03, 0.03, 0.08].map((x, i) => <mesh key={i} material={M.hair} position={[x, 0.15, 0.02 - Math.abs(x)]} rotation={[-0.4, 0, -x * 4]}><coneGeometry args={[0.035, 0.1, 6]} /></mesh>)}
        {st === 'side' && <S m={M.hair} p={[0.05, 0.1, 0.07]} s={[0.12, 0.045, 0.07]} r={[0.3, 0, -0.3]} />}
        {f && st !== 'bun' && <S m={M.accent} p={[0.1, 0.1, 0.06]} s={[0.03, 0.02, 0.012]} />}
      </group>
    </group>
  )
}

/** one character: walks, waves, wears a name tag. `src` is a live object { x, feet, z, yaw, speed, wave } */
export function Avatar({ a, src, name, me, greetOf }) {
  const root = useRef(), parts = useRef({}), bubble = useRef(), st = useMemo(() => ({ phase: 0, wave: 0 }), [])
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), t = live.time, o = root.current, P = parts.current
    if (!o) return
    const s = src()
    if (!s) return
    o.position.set(s.x, s.feet, s.z)
    o.rotation.y = s.yaw
    const run = Math.min(1, s.speed / 2.4)
    const sprint = THREE.MathUtils.smoothstep(s.speed, 2.6, 5.5) // walking → running
    st.sprint = THREE.MathUtils.damp(st.sprint || 0, sprint, 4, dt)
    st.phase += s.speed * dt * (3.2 - 0.9 * st.sprint)
    const sw = Math.sin(st.phase) * (0.65 + 0.45 * st.sprint) * run
    st.wave = THREE.MathUtils.damp(st.wave, s.wave ? 1 : 0, 6, dt)
    if (P.legL) { P.legL.rotation.x = sw; P.legR.rotation.x = -sw }
    // running: arms pump higher, the body leans into it and bounces more
    const lift = 0.5 * st.sprint
    if (P.armL) { P.armL.rotation.set(-sw * (0.8 + 0.4 * st.sprint) - lift, 0, 0.08); P.armR.rotation.set((sw * (0.8 + 0.4 * st.sprint) - lift) * (1 - st.wave), 0, -0.08 - st.wave * 2.7 + Math.sin(t * 14) * 0.25 * st.wave) }
    if (P.body) { P.body.position.y = Math.abs(Math.sin(st.phase)) * (0.04 + 0.05 * st.sprint) * run + Math.sin(t * 2) * 0.005; P.body.rotation.x = 0.18 * st.sprint }
    if (P.head) P.head.rotation.set(Math.sin(t * 0.9) * 0.04, Math.sin(t * 0.5) * 0.12 * (1 - run), 0)
    if (P.tail) P.tail.rotation.x = Math.sin(st.phase * 2) * 0.25 * run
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
      <Body a={a} parts={parts} />
      <Html position={[0, 1.92, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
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
  const sm = useMemo(() => ({ x: 0, feet: 0, z: 0, yaw: 0, speed: 0, wave: 0, init: false }), [])
  const src = () => {
    const p = live.players.get(id)
    if (!p) return null
    const [x, feet, z, yaw, speed, wave] = p.s
    if (!sm.init || Math.hypot(x - sm.x, z - sm.z) > 25) { Object.assign(sm, { x, feet, z, yaw }); sm.init = true } // first sight, or they jumped across the map
    const k = 0.18 // smooth the 10 Hz updates into motion
    sm.x += (x - sm.x) * k; sm.z += (z - sm.z) * k; sm.feet += (feet - sm.feet) * k
    let d = yaw - sm.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); sm.yaw += d * 0.2
    sm.speed = speed; sm.wave = wave
    p.p = sm
    return sm
  }
  const greetOf = () => { const p = live.players.get(id); return p?.greet ? { text: p.greet, t: p.greetT } : null }
  if (!o) return null
  return <Avatar a={AVATARS[o.avatar] || AVATARS[0]} src={src} name={o.name} greetOf={greetOf} />
}

export default function Players() {
  const roster = useNet((s) => s.roster), me = useNet((s) => s.me)
  const view = useValley((s) => s.view)
  const mine = () => live.me && { x: live.me.x, feet: live.me.feet, z: live.me.z, yaw: live.me.yaw, speed: live.me.speed, wave: live.myGreet && live.time - live.myGreet.t < 2.5 }
  const myGreet = () => live.myGreet
  return (
    <>
      {me && view === 'third' && <Avatar a={AVATARS[me.avatar] || AVATARS[0]} src={mine} name={me.name} me greetOf={myGreet} />}
      {roster.map((p) => <Remote key={p.id} id={p.id} />)}
    </>
  )
}
