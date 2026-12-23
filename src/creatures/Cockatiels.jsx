import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { heightAt, TILE, wrapNear } from '../world/terrain'
import { now, hash, onAnimal, animalEvent } from '../world/shared'
import { live } from '../store'
import { SPOTS } from '../gallery/Gallery'
import { sfx } from '../audio/ambience'

// her cockatiels: soft grey body, white wing bar, lemon-yellow face and crest, orange cheek patches
const mat = (c, r = 0.75, sheen = 0.1) => new THREE.MeshStandardMaterial({ color: c, roughness: r, emissive: c, emissiveIntensity: sheen })
const eye = new THREE.MeshStandardMaterial({ color: '#140e0e', roughness: 0.15 }), glint = new THREE.MeshBasicMaterial({ color: '#ffffff' })
export function palette(c) {
  const P = { body: mat(c.body), dark: mat(c.dark), face: mat(c.face, 0.6, 0.18), cheek: mat(c.cheek, 0.5, 0.2), white: mat(c.white, 0.7, 0.15),
    beak: mat(c.beak, 0.4), crest: mat(c.crest, 0.6, 0.2), feet: mat(c.feet || '#c9a59a'), eye, glint, ...c.extra }
  for (const m of [P.body, P.dark, P.white]) m.side = THREE.DoubleSide
  return { ...c, M: P }
}
/** her aviary: grey cockatiels, a pink (Major Mitchell's) cockatoo and a great hornbill */
export const SPECIES = {
  cockatiel: palette({ body: '#b4b0ab', dark: '#8f8a84', face: '#f8de6e', cheek: '#f2873a', white: '#f5f3ef', beak: '#d7c3b1', crest: '#f8de6e', scale: 1.7, crestK: 1, beakK: 1, call: 'cockatiel', flap: 15 }),
  cockatoo: palette({ body: '#f4b9bd', dark: '#f6e9e7', face: '#f7c6c4', cheek: '#f4b9bd', white: '#fbf3f1', beak: '#d9cfc8', crest: '#e8402c', scale: 2.2, crestK: 1.9, beakK: 1.3, call: 'cockatoo', flap: 12 }),
  sparrow: palette({ body: '#8d9197', dark: '#6c7075', face: '#dcdde0', cheek: '#e8a874', white: '#f4f2ee', beak: '#2b2a2a', crest: '#8d9197', scale: 1.15, crestK: 0.7, beakK: 0.8, call: 'sparrow', flap: 22 }),
  hornbill: palette({ body: '#1d1b1c', dark: '#151314', face: '#222021', cheek: '#222021', white: '#f2efe8', beak: '#f2b632', crest: '#1d1b1c', scale: 3.2, crestK: 0, beakK: 2.6, call: 'hornbill', flap: 7 }),
}
const M = SPECIES.cockatiel.M

// shared geometry: built once, used by every bird
const G = (() => {
  // teardrop body (lathe), pointing +z
  const prof = [[0, -0.11], [0.022, -0.095], [0.038, -0.06], [0.046, -0.015], [0.045, 0.02], [0.038, 0.05], [0.024, 0.075], [0, 0.088]].map(([r, y]) => new THREE.Vector2(r, y))
  const body = new THREE.LatheGeometry(prof, 20); body.rotateX(Math.PI / 2)
  // wing: a feathered blade, outward along +x, flat in xz
  const w = new THREE.Shape()
  w.moveTo(0, 0.03); w.bezierCurveTo(0.06, 0.05, 0.14, 0.04, 0.2, 0.0)
  ;[[0.17, -0.02], [0.18, -0.03], [0.14, -0.035], [0.15, -0.045], [0.1, -0.045], [0.1, -0.055], [0.05, -0.05]].forEach(([x, y]) => w.lineTo(x, y))
  w.bezierCurveTo(0.03, -0.045, 0.0, -0.03, 0, 0.03)
  const wing = new THREE.ShapeGeometry(w, 6); wing.rotateX(Math.PI / 2)
  const b = new THREE.Shape(); b.moveTo(0.02, 0.015); b.bezierCurveTo(0.06, 0.025, 0.1, 0.02, 0.12, 0.005); b.bezierCurveTo(0.09, -0.005, 0.05, -0.005, 0.02, 0.0)
  const bar = new THREE.ShapeGeometry(b, 6); bar.rotateX(Math.PI / 2); bar.translate(0, 0.002, 0)
  // long tapered tail, pointing -z
  const t = new THREE.Shape(); t.moveTo(-0.022, 0); t.lineTo(-0.012, -0.19); t.quadraticCurveTo(0, -0.21, 0.012, -0.19); t.lineTo(0.022, 0)
  const tail = new THREE.ShapeGeometry(t, 4); tail.rotateX(Math.PI / 2)
  // the crest: three curved quills
  const crest = [0, 1, 2].map((i) => {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.03 + i * 0.004, -0.004), new THREE.Vector3(0, 0.055 - i * 0.006, -0.02 - i * 0.006), new THREE.Vector3(0, 0.062 - i * 0.012, -0.04 - i * 0.01)])
    return new THREE.TubeGeometry(c, 10, 0.0032 - i * 0.0006, 5)
  })
  return { body, wing, bar, tail, crest, sph: new THREE.SphereGeometry(1, 16, 12) }
})()
const S = ({ m, p, s }) => <mesh geometry={G.sph} material={m} position={p} scale={s} castShadow />

export function Bird({ wings, perched, sp = SPECIES.cockatiel }) {
  const M = sp.M
  return (
    <group>
      <mesh geometry={G.body} material={M.body} castShadow />
      <S m={M.white} p={[0, -0.016, 0.02]} s={[0.032, 0.028, 0.045]} />
      <mesh geometry={G.tail} material={M.dark} position={[0, 0.004, -0.085]} rotation={[perched ? 0.55 : 0.05, 0, 0]} castShadow />
      <group position={[0, 0.042, 0.072]} name="head">
        <S m={M.body} p={[0, 0.004, -0.012]} s={[0.033, 0.032, 0.03]} />
        <S m={M.face} p={[0, 0, 0.004]} s={[0.032, 0.031, 0.03]} />
        <S m={M.cheek} p={[0.024, -0.008, 0.014]} s={[0.011, 0.012, 0.007]} />
        <S m={M.cheek} p={[-0.024, -0.008, 0.014]} s={[0.011, 0.012, 0.007]} />
        {[1, -1].map((s) => (
          <group key={s} position={[s * 0.021, 0.008, 0.02]}>
            <S m={M.eye} s={0.0065} />
            <S m={M.glint} p={[s * 0.002, 0.003, 0.005]} s={0.0018} />
          </group>
        ))}
        <group scale={sp.beakK} position={[0, -0.008, 0.03]}>
          <mesh material={M.beak} position={[0, 0, 0.004 * sp.beakK]} rotation={[Math.PI / 2 + 0.5 / sp.beakK, 0, 0]}><coneGeometry args={[0.009, 0.02, 10]} /></mesh>
          {sp.call === 'hornbill' && <mesh material={M.beak} position={[0, 0.011, 0.002]} scale={[0.008, 0.006, 0.014]} geometry={G.sph} />}
        </group>
        {sp.crestK > 0 && G.crest.map((g, i) => <mesh key={i} geometry={g} material={sp.call === 'cockatoo' && i === 1 ? M.white : M.crest} position={[(i - 1) * 0.006, 0.022, 0.008]} scale={sp.crestK} />)}
      </group>
      {[1, -1].map((s) => (
        <group key={s} ref={(o) => (wings.current[s > 0 ? 0 : 1] = o)} position={[s * 0.03, 0.02, 0.03]} scale={[s, 1, 1]}>
          <mesh geometry={G.wing} material={M.body} castShadow />
          <mesh geometry={G.bar} material={M.white} />
        </group>
      ))}
      {perched && [1, -1].map((s) => <S key={s} m={M.feet} p={[s * 0.014, -0.05, 0.01]} s={[0.006, 0.012, 0.012]} />)}
    </group>
  )
}

const ZERO = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0)
const panOf = (v, camera, tmp) => { const sp = tmp.copy(v).project(camera); return Math.max(-1, Math.min(1, sp.x)) }

function Flyer({ seed, sp = SPECIES.cockatiel }) {
  const root = useRef(), wings = useRef([])
  const st = useMemo(() => ({ a: seed * 2.1, r: 4 + (seed % 3) * 1.7, h: 2.2 + (seed % 2) * 1.3, sp: 0.32 + seed * 0.05, c: new THREE.Vector3(), prev: new THREE.Vector3(), spin: 0, boost: 0, tapT: -99,
    hx: (hash(seed, 21) - 0.5) * FLY_TILE, hz: (hash(seed, 22) - 0.5) * FLY_TILE }), [seed])
  const key = 'ck' + seed
  useEffect(() => onAnimal((ev) => {
    if (ev.a !== key || ev.kind !== 'spin') return
    st.tapT = ev.T0
    sfx.flutter(sp.call === 'hornbill' ? 1.4 : 1); if (cam.current) sfx[sp.call](panOf(live.birds[seed].pos, cam.current, tmp.s))
  }), [key])
  const tmp = useMemo(() => ({ f: new THREE.Vector3(), p: new THREE.Vector3(), s: new THREE.Vector3(), q: new THREE.Quaternion(), roll: new THREE.Quaternion(), m: new THREE.Matrix4() }), [])
  const cam = useRef()
  // tap a flying bird: it does a happy barrel roll, speeds up and sings
  useMemo(() => {
    live.birds[seed] = { pos: new THREE.Vector3(), r: 0.32 * sp.scale / 1.7, tap: () => { if (now() - st.tapT > 2.5) animalEvent({ a: key, kind: 'spin' }) } }
  }, [seed])
  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), t = live.time, o = root.current
    if (!o) return
    cam.current = camera
    camera.getWorldDirection(tmp.f); tmp.f.y = 0; tmp.f.normalize()
    // each circles its own spot in the garden (repeating every few dozen metres), on the shared clock
    const T = now(), e = Math.max(0, T - st.tapT)
    st.c.set(wrapNear(st.hx, camera.position.x, FLY_TILE), 0, wrapNear(st.hz, camera.position.z, FLY_TILE))
    // tapped (by anyone): a happy barrel roll and a burst of speed
    st.boost = Math.max(0, 1 - e * 0.5); st.spin = Math.max(0, 1 - e * 0.9)
    const ee = Math.min(e, 2)
    st.a = seed * 2.1 + T * st.sp + st.sp * 1.6 * (ee - 0.25 * ee * ee)
    const a = st.a, r = st.r * (1 + 0.25 * Math.sin(a * 0.7 + seed))
    const x = st.c.x + Math.cos(a) * r, z = st.c.z + Math.sin(a) * r * 0.6
    const y = heightAt(x, z) + st.h + 0.8 + Math.sin(a * 2.3 + seed) * 0.6 + st.boost * 1.2
    st.prev.copy(o.position); o.position.set(x, y, z)
    live.birds[seed].pos.copy(o.position)
    const v = tmp.p.copy(o.position).sub(st.prev)
    if (v.lengthSq() > 1e-8) {
      tmp.m.lookAt(v, ZERO, UP)
      const roll = -Math.cos(a) * 0.35 + (1 - st.spin) * Math.PI * 2 * (st.spin > 0 ? 1 : 0)
      tmp.q.setFromRotationMatrix(tmp.m).multiply(tmp.roll.setFromAxisAngle(Z, roll)) // bank into the turn (and roll when tapped)
      o.quaternion.slerp(tmp.q, 1 - Math.exp(-dt * (st.spin > 0 ? 30 : 6)))
    }
    // flap, then glide for a moment
    const glide = Math.sin(t * 0.6 + seed * 1.7) > 0.55 && st.boost < 0.2
    const flap = glide ? 0.1 + Math.sin(t * 2) * 0.05 : Math.sin(t * (sp.flap + st.boost * 8) + seed) * 0.85
    wings.current.forEach((w, i) => w && (w.rotation.z = i ? -flap : flap))  // the left wing is mirrored
    // a happy whistle now and then, from where the bird is
    if (Math.random() < dt * 0.06 && camera.position.distanceTo(o.position) < 25) {
      const px = panOf(o.position, camera, tmp.s)
      if (Math.abs(px) < 1) sfx[sp.call](px)
    }
  })
  return <group ref={root} scale={sp.scale}><Bird wings={wings} sp={sp} /></group>
}

/** sits on a photo frame; touch it and it takes off with a flutter, loops over the garden and comes back */
function Percher({ spot, seed }) {
  const root = useRef(), tilt = useRef(), wings = useRef([])
  const base = useMemo(() => new THREE.Vector3(spot.x + spot.n.z * 0.3, spot.y + 0.62 + 1.45 + 0.13, spot.z - spot.n.x * 0.3), [spot])
  const pos = useMemo(() => base.clone(), [base])
  const perchQ = useMemo(() => new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(spot.n.x, spot.n.z)), [spot])
  const st = useMemo(() => ({ fly: false, u: 0, A: new THREE.Vector3(), B: new THREE.Vector3(), R: 5, H: 3, dur: 11, sang: false, T0: 0 }), [])
  const key = 'pc' + seed
  useEffect(() => onAnimal((ev) => {
    if (ev.a !== key || ev.kind !== 'fly' || st.fly) return
    // take off away from whoever tapped it, around to one side (the same path for everyone)
    const away = tmp.p.set(ev.dx, 0, ev.dz); if (away.lengthSq() < 1e-6) away.set(1, 0, 0); away.normalize()
    const r = (i) => hash(seed, Math.floor(ev.T0 * 10), i)
    st.A.copy(away).applyAxisAngle(UP, (r(1) - 0.5) * 1.2)
    st.B.crossVectors(UP, st.A).multiplyScalar(r(2) < 0.5 ? 1 : -1)
    st.R = 4 + r(3) * 3; st.H = 2.5 + r(4) * 2; st.dur = 9 + r(5) * 4
    st.fly = true; st.T0 = ev.T0; st.u = 0; st.sang = false
    sfx.flutter()
    const c = cam.current; sfx.cockatiel(c ? panOf(pos, c, tmp.s) : 0)
  }), [key])
  const tmp = useMemo(() => ({ p: new THREE.Vector3(), n: new THREE.Vector3(), s: new THREE.Vector3(), q: new THREE.Quaternion(), m: new THREE.Matrix4() }), [])
  const cam = useRef()
  const path = (e, out) => {
    const ph = Math.PI * 2 * e
    return out.copy(pos).addScaledVector(st.A, st.R * Math.sin(ph)).addScaledVector(st.B, st.R * 0.8 * (1 - Math.cos(ph))).addScaledVector(UP, st.H * Math.sin(Math.PI * e))
  }
  useMemo(() => {
    live.birds[10 + seed] = {
      pos: pos.clone(), r: 0.3,
      tap: () => {
        if (st.fly) return
        const c = cam.current, away = tmp.p.copy(pos).sub(c ? c.position : ZERO).setY(0).normalize()
        animalEvent({ a: key, kind: 'fly', dx: away.x, dz: away.z })
      },
    }
  }, [pos])
  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), t = live.time, o = root.current
    if (!o) return
    cam.current = camera
    // its frame repeats every 160 m across the endless garden; perch on the copy nearest her
    if (!st.fly) { pos.x = wrapNear(base.x, camera.position.x, TILE.frames); pos.z = wrapNear(base.z, camera.position.z, TILE.frames) }
    const head = o.getObjectByName('head')
    if (st.fly) {
      st.u = now() - st.T0
      const k = Math.min(1, Math.max(0, st.u) / st.dur), e = k * k * (3 - 2 * k)
      path(e, o.position)
      path(Math.min(1, e + 0.01), tmp.n)
      const v = tmp.n.sub(o.position)
      const landing = k > 0.92
      if (v.lengthSq() > 1e-10 && !landing) {
        tmp.m.lookAt(v, ZERO, UP)
        tmp.q.setFromRotationMatrix(tmp.m)
        o.quaternion.slerp(tmp.q, 1 - Math.exp(-dt * 8))
      } else o.quaternion.slerp(perchQ, 1 - Math.exp(-dt * 8))
      tilt.current.rotation.x = THREE.MathUtils.damp(tilt.current.rotation.x, landing ? -0.7 : 0, 6, dt)
      const flap = landing ? Math.sin(t * 22) * 0.6 : (Math.sin(t * 0.9 + seed) > 0.6 ? 0.12 : Math.sin(t * 16 + seed) * 0.9)
      wings.current.forEach((w, i) => w && w.rotation.set(0, 0, i ? -flap : flap))
      head.rotation.set(0, 0, 0)
      if (k > 0.45 && !st.sang) { st.sang = true; sfx.cockatiel(panOf(o.position, camera, tmp.s)) }
      if (k >= 1) { st.fly = false; o.position.copy(pos); sfx.flutter(0.5) }
      live.birds[10 + seed].pos.copy(o.position)
      return
    }
    // head bobs and tilts, and every so often a wing stretch
    head.rotation.set(Math.sin(t * 3 + seed) * 0.12, Math.sin(t * 0.8 + seed) * 0.7, Math.sin(t * 1.3) * 0.25)
    const stretch = Math.max(0, Math.sin(t * 0.35 + seed * 3) - 0.85) * 6
    wings.current.forEach((w, i) => { const k = i ? -1 : 1; w && w.rotation.set(0.1, k * (1.45 - stretch * 0.9), k * stretch * 0.5) })
    o.quaternion.slerp(perchQ, 1 - Math.exp(-dt * 6))
    tilt.current.rotation.x = THREE.MathUtils.damp(tilt.current.rotation.x, -0.7, 6, dt)
    o.position.set(pos.x, pos.y + Math.abs(Math.sin(t * 1.5 + seed)) * 0.004, pos.z)
    live.birds[10 + seed].pos.copy(o.position)
    if (Math.random() < dt * 0.04 && camera.position.distanceTo(pos) < 12) sfx.cockatiel(panOf(pos, camera, tmp.s))
  })
  return (
    <group ref={root} position={pos} quaternion={perchQ} scale={1.9}>
      <group ref={tilt} rotation={[-0.7, 0, 0]}><Bird wings={wings} perched /></group>
    </group>
  )
}

const FLY_TILE = 60

export default function Cockatiels({ flyers = 3 }) {
  return (
    <>
      {Array.from({ length: flyers }, (_, i) => <Flyer key={i} seed={i + 1} />)}
      <Flyer seed={6} sp={SPECIES.cockatoo} />
      <Flyer seed={7} sp={SPECIES.hornbill} />
      {SPOTS.filter((_, i) => i % 2 === 0).map((s, i) => <Percher key={i} spot={s} seed={i + 4} />)}
    </>
  )
}
