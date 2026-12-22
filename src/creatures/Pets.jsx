import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { heightAt } from '../world/terrain'
import { live } from '../store'
import { sfx } from '../audio/ambience'
import { Bird, SPECIES } from './Cockatiels'

// Her garden pets: a golden puppy that trots along beside her, a ginger kitten that wanders,
// sits and grooms, and a little flock of sparrows hopping and pecking ahead. Tap any of them.

const sph = new THREE.SphereGeometry(1, 20, 14)
const mat = (c, r = 0.9, e = 0.12) => new THREE.MeshStandardMaterial({ color: c, roughness: r, emissive: c, emissiveIntensity: e })
const S = ({ m, p, s, r }) => <mesh geometry={sph} material={m} position={p} scale={s} rotation={r} castShadow />
const angTo = (from, to) => { const d = to - from; return Math.atan2(Math.sin(d), Math.cos(d)) }
const fwdOf = (camera, v) => { camera.getWorldDirection(v); v.y = 0; return v.normalize() }

/* ------------------------------------------------------------------ the puppy */
const DOG = { fur: mat('#d9a25a'), light: mat('#f3d6a6'), dark: mat('#7a4a22'), nose: mat('#1a1210', 0.3, 0), eye: mat('#140d0a', 0.15, 0), tongue: mat('#e8788a', 0.5, 0.2) }
function Dog() {
  const r = useRef({}), ref = (k) => (o) => (r.current[k] = o)
  const st = useMemo(() => ({ x: 0, z: 0, yaw: 0, init: false, phase: 0, speed: 0, sit: 0, wag: 1, jump: 0, bark: 30 }), [])
  const tmp = useMemo(() => ({ f: new THREE.Vector3() }), [])
  useMemo(() => { live.birds[40] = { pos: new THREE.Vector3(), r: 0.4, tap: () => { st.jump = 1; st.wag = 3; sfx.bark() } } }, [])
  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), t = live.time, o = r.current
    if (!o.root) return
    const f = fwdOf(camera, tmp.f), cx = camera.position.x, cz = camera.position.z
    // its spot: a little ahead of her and to the right, where she can see it
    const tx = cx + f.x * 3 - f.z * 1.4, tz = cz + f.z * 3 + f.x * 1.4
    if (!st.init || Math.hypot(st.x - cx, st.z - cz) > 30) { st.x = tx + f.x * 3; st.z = tz + f.z * 3; st.init = true }
    const dx = tx - st.x, dz = tz - st.z, dist = Math.hypot(dx, dz)
    const want = dist > 0.8 ? Math.min(5.5, dist * 1.6) : 0
    st.speed = THREE.MathUtils.damp(st.speed, want, 4, dt)
    if (st.speed > 0.05) st.yaw += angTo(st.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 5)
    else st.yaw += angTo(st.yaw, Math.atan2(cx - st.x, cz - st.z)) * Math.min(1, dt * 2) // sit and look at her
    st.x += Math.sin(st.yaw) * st.speed * dt; st.z += Math.cos(st.yaw) * st.speed * dt
    st.phase += st.speed * dt * 6
    st.sit = THREE.MathUtils.damp(st.sit, st.speed < 0.15 ? 1 : 0, 4, dt)
    st.jump = Math.max(0, st.jump - dt * 1.8)
    st.wag = THREE.MathUtils.damp(st.wag, 1, 0.5, dt)
    // a happy bark now and then
    if (t > st.bark && dist < 4) { st.bark = t + 45 + Math.random() * 50; sfx.bark() }
    const run = Math.min(1, st.speed / 2), hop = Math.sin(Math.PI * st.jump) * 0.35
    o.root.position.set(st.x, heightAt(st.x, st.z) + Math.abs(Math.sin(st.phase)) * 0.04 * run + hop, st.z)
    o.root.rotation.y = st.yaw
    o.body.rotation.x = -st.sit * 0.38
    o.body.position.y = 0.36 - st.sit * 0.07
    const sw = Math.sin(st.phase) * 0.7 * run
    o.legFL.rotation.x = sw + st.sit * 0.38; o.legFR.rotation.x = -sw + st.sit * 0.38
    o.legBL.rotation.x = -sw - st.sit * 1.1; o.legBR.rotation.x = sw - st.sit * 1.1
    o.tail.rotation.z = Math.sin(t * 14 * st.wag) * 0.5 * (0.5 + 0.5 * st.sit)
    o.head.rotation.set(-0.15 * st.sit + Math.sin(t * 1.3) * 0.05, Math.sin(t * 0.7) * 0.2 * st.sit, Math.sin(t * 0.9) * 0.12 * st.sit)
    o.earL.rotation.z = 0.25 + Math.sin(st.phase) * 0.3 * run; o.earR.rotation.z = -0.25 - Math.sin(st.phase) * 0.3 * run
    o.tongue.scale.y = 0.6 + Math.abs(Math.sin(t * 9)) * 0.4 * st.sit
    live.birds[40].pos.set(st.x, o.root.position.y + 0.45, st.z)
  })
  return (
    <group ref={ref('root')} scale={1.05}>
      <group ref={ref('body')} position={[0, 0.36, 0]}>
        <S m={DOG.fur} s={[0.15, 0.15, 0.27]} />
        <S m={DOG.light} p={[0, -0.03, 0.13]} s={[0.12, 0.12, 0.12]} />
        <group ref={ref('tail')} position={[0, 0.07, -0.25]} rotation={[-0.9, 0, 0]}>
          <S m={DOG.fur} p={[0, 0.1, 0]} s={[0.03, 0.12, 0.03]} />
        </group>
        <group ref={ref('head')} position={[0, 0.17, 0.25]}>
          <S m={DOG.fur} s={[0.12, 0.11, 0.11]} />
          <S m={DOG.light} p={[0, -0.035, 0.1]} s={[0.065, 0.055, 0.075]} />
          <S m={DOG.nose} p={[0, -0.015, 0.172]} s={[0.022, 0.016, 0.014]} />
          <S m={DOG.tongue} p={[0, -0.075, 0.13]} s={[0.025, 0.035, 0.012]} />
          <group ref={ref('tongue')} />
          {[1, -1].map((s) => <S key={s} m={DOG.eye} p={[s * 0.045, 0.03, 0.095]} s={0.017} />)}
          <group ref={ref('earL')} position={[0.09, 0.05, 0]}><S m={DOG.dark} p={[0.02, -0.06, 0]} s={[0.03, 0.085, 0.055]} /></group>
          <group ref={ref('earR')} position={[-0.09, 0.05, 0]}><S m={DOG.dark} p={[-0.02, -0.06, 0]} s={[0.03, 0.085, 0.055]} /></group>
        </group>
      </group>
      {[['legFL', 0.07, 0.17], ['legFR', -0.07, 0.17], ['legBL', 0.08, -0.16], ['legBR', -0.08, -0.16]].map(([k, x, z]) => (
        <group key={k} ref={ref(k)} position={[x, 0.3, z]}>
          <S m={DOG.fur} p={[0, -0.13, 0]} s={[0.035, 0.14, 0.04]} />
          <S m={DOG.light} p={[0, -0.27, 0.02]} s={[0.038, 0.025, 0.05]} />
        </group>
      ))}
    </group>
  )
}

/* ------------------------------------------------------------------ the kitten */
const CATS = [
  { fur: mat('#e9a25c'), stripe: mat('#c06a2a'), white: mat('#fbf4ea'), pink: mat('#f2a0aa', 0.5, 0.2), eye: mat('#7cc84a', 0.2, 0.35), pupil: mat('#0c0a08', 0.1, 0) }, // ginger tabby
  { fur: mat('#f4f1ec', 0.9, 0.2), stripe: mat('#9a9aa0'), white: mat('#ffffff', 0.9, 0.2), pink: mat('#f2a0aa', 0.5, 0.2), eye: mat('#5aa8e8', 0.2, 0.35), pupil: mat('#0c0a08', 0.1, 0) }, // white & grey, blue eyes
]
// somewhere around her (any direction), so as she wanders she keeps finding them in new places
const around = (cx, cz, d0, d1) => { const a = Math.random() * Math.PI * 2, d = d0 + Math.random() * (d1 - d0); return [cx + Math.sin(a) * d, cz + Math.cos(a) * d] }
function Cat({ id = 0 }) {
  const CAT = CATS[id % CATS.length]
  const r = useRef({}), ref = (k) => (o) => (r.current[k] = o), tail = useRef([])
  const st = useMemo(() => ({ x: 0, z: 0, yaw: 0, init: false, gx: 0, gz: 0, phase: 0, speed: 0, sit: 1, mode: 'sit', timer: 3, groom: 0, jump: 0, up: 0 }), [])
  const tmp = useMemo(() => ({ f: new THREE.Vector3() }), [])
  useMemo(() => { live.birds[41 + id * 10] = { pos: new THREE.Vector3(), r: 0.32, tap: () => { st.jump = 1; st.up = 1; st.mode = 'sit'; st.timer = 4; sfx.meow() } } }, [])
  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), t = live.time, o = r.current
    if (!o.root) return
    const f = fwdOf(camera, tmp.f), cx = camera.position.x, cz = camera.position.z
    if (!st.init || Math.hypot(st.x - cx, st.z - cz) > 36) {
      if (!st.init && id === 0) { st.x = cx + f.x * 5 + f.z * 1.8; st.z = cz + f.z * 5 - f.x * 1.8 }
      else [st.x, st.z] = around(cx, cz, 10, 28)
      st.gx = st.x; st.gz = st.z; st.init = true
    }
    st.timer -= dt
    if (st.timer < 0) {
      const roll = Math.random()
      if (roll < 0.45) { // stroll: toward her if she's close, otherwise its own little wander
        const near = Math.hypot(st.x - cx, st.z - cz) < 9
        if (near) { const a = Math.atan2(f.x, f.z) + (Math.random() - 0.5) * 1.6, d = 2.5 + Math.random() * 4; st.gx = cx + Math.sin(a) * d; st.gz = cz + Math.cos(a) * d }
        else [st.gx, st.gz] = around(st.x, st.z, 1.5, 4)
        st.mode = 'walk'; st.timer = 12
      } else if (roll < 0.7) { st.mode = 'groom'; st.timer = 3 + Math.random() * 3 }
      else { st.mode = 'sit'; st.timer = 3 + Math.random() * 4; if (Math.random() < 0.5 && Math.hypot(st.x - cx, st.z - cz) < 7) sfx.meow() }
    }
    let want = 0
    if (st.mode === 'walk') {
      const dx = st.gx - st.x, dz = st.gz - st.z, dist = Math.hypot(dx, dz)
      if (dist < 0.3) { st.mode = 'sit'; st.timer = 2 + Math.random() * 3 }
      else { st.yaw += angTo(st.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 4); want = 0.9 }
    } else st.yaw += angTo(st.yaw, Math.atan2(cx - st.x, cz - st.z)) * Math.min(1, dt * 1.2)
    st.speed = THREE.MathUtils.damp(st.speed, want, 5, dt)
    st.x += Math.sin(st.yaw) * st.speed * dt; st.z += Math.cos(st.yaw) * st.speed * dt
    st.phase += st.speed * dt * 9
    st.sit = THREE.MathUtils.damp(st.sit, st.mode === 'walk' ? 0 : 1, 5, dt)
    st.groom = THREE.MathUtils.damp(st.groom, st.mode === 'groom' ? 1 : 0, 4, dt)
    st.jump = Math.max(0, st.jump - dt * 2); st.up = Math.max(0, st.up - dt * 0.3)
    const walk = Math.min(1, st.speed / 0.5), hop = Math.sin(Math.PI * st.jump) * 0.22
    o.root.position.set(st.x, heightAt(st.x, st.z) + hop, st.z)
    o.root.rotation.y = st.yaw
    o.body.rotation.x = -st.sit * 0.55
    o.body.position.y = 0.24 - st.sit * 0.05
    const sw = Math.sin(st.phase) * 0.6 * walk
    o.legFL.rotation.x = sw + st.sit * 0.55; o.legFR.rotation.x = -sw + st.sit * 0.55
    o.legBL.rotation.x = -sw - st.sit * 1.3; o.legBR.rotation.x = sw - st.sit * 1.3
    // grooming: head dips to lick a paw; otherwise curious little tilts toward her
    o.head.rotation.set(st.groom * (0.9 + Math.sin(t * 6) * 0.15) - 0.1 * st.sit, (1 - st.groom) * Math.sin(t * 0.6) * 0.3, (1 - st.groom) * Math.sin(t * 0.45) * 0.2)
    o.legFR.rotation.x -= st.groom * 1.4
    // the tail: a soft S-curve that sways, straight up when she's just been petted
    tail.current.forEach((g, i) => g && (g.rotation.x = -0.35 - st.up * 0.25 + Math.sin(t * 2 + i * 0.7) * 0.08, g.rotation.z = Math.sin(t * 1.4 - i * 0.6) * 0.22 * (1 - st.up)))
    o.earL.rotation.z = -0.2 + Math.max(0, Math.sin(t * 0.8 + 1) - 0.92) * 4
    live.birds[41 + id * 10].pos.set(st.x, o.root.position.y + 0.3, st.z)
  })
  const tailSeg = (i) => (
    <group ref={(g) => (tail.current[i] = g)} position={[0, i ? 0.07 : 0, i ? 0 : 0]}>
      <S m={i % 2 ? CAT.stripe : CAT.fur} p={[0, 0.035, 0]} s={[0.018, 0.045, 0.018]} />
      {i < 5 && tailSeg(i + 1)}
    </group>
  )
  return (
    <group ref={ref('root')}>
      <group ref={ref('body')} position={[0, 0.24, 0]}>
        <S m={CAT.fur} s={[0.1, 0.1, 0.19]} />
        <S m={CAT.white} p={[0, -0.03, 0.1]} s={[0.075, 0.075, 0.08]} />
        {[-0.06, 0.02, 0.1].map((z) => <S key={z} m={CAT.stripe} p={[0, 0.07, z]} s={[0.07, 0.03, 0.02]} />)}
        <group position={[0, 0.05, -0.17]} rotation={[-0.5, 0, 0]}>{tailSeg(0)}</group>
        <group ref={ref('head')} position={[0, 0.12, 0.17]}>
          <S m={CAT.fur} s={[0.085, 0.078, 0.078]} />
          <S m={CAT.white} p={[0, -0.03, 0.055]} s={[0.05, 0.035, 0.035]} />
          <S m={CAT.pink} p={[0, -0.008, 0.08]} s={[0.011, 0.008, 0.006]} />
          {[1, -1].map((s) => (
            <group key={s} position={[s * 0.034, 0.014, 0.064]}>
              <S m={CAT.eye} s={[0.017, 0.02, 0.01]} />
              <S m={CAT.pupil} p={[0, 0, 0.006]} s={[0.006, 0.016, 0.006]} />
            </group>
          ))}
          <group ref={ref('earL')} position={[0.045, 0.06, 0]}><mesh material={CAT.fur} rotation={[0, 0, -0.25]}><coneGeometry args={[0.028, 0.06, 4]} /></mesh></group>
          <group position={[-0.045, 0.06, 0]}><mesh material={CAT.fur} rotation={[0, 0, 0.25]}><coneGeometry args={[0.028, 0.06, 4]} /></mesh></group>
        </group>
      </group>
      {[['legFL', 0.045, 0.12], ['legFR', -0.045, 0.12], ['legBL', 0.05, -0.12], ['legBR', -0.05, -0.12]].map(([k, x, z]) => (
        <group key={k} ref={ref(k)} position={[x, 0.2, z]}>
          <S m={CAT.fur} p={[0, -0.09, 0]} s={[0.024, 0.1, 0.026]} />
          <S m={CAT.white} p={[0, -0.19, 0.012]} s={[0.026, 0.016, 0.032]} />
        </group>
      ))}
    </group>
  )
}

/* ------------------------------------------------------------------ sparrows (chorui) */
function Sparrows({ count = 5, id = 0 }) {
  const roots = useRef([]), wings = useRef([...Array(count)].map(() => ({ current: [] })))
  const flock = useMemo(() => ({ cx: 0, cz: 0, init: false, fly: 0, from: new THREE.Vector3(), to: new THREE.Vector3() }), [])
  const birds = useMemo(() => [...Array(count)].map((_, i) => ({ ox: (Math.random() - 0.5) * 1.6, oz: (Math.random() - 0.5) * 1.6, hop: 0, t: Math.random() * 2, peck: 0, yaw: Math.random() * 6, delay: i * 0.08 })), [count])
  const tmp = useMemo(() => ({ f: new THREE.Vector3() }), [])
  const scatter = (camera) => {
    const f = fwdOf(camera, tmp.f), a = Math.atan2(f.x, f.z) + (Math.random() - 0.5) * 1.2, d = 8 + Math.random() * 5
    flock.from.set(flock.cx, 0, flock.cz); flock.to.set(camera.position.x + Math.sin(a) * d, 0, camera.position.z + Math.cos(a) * d)
    flock.fly = 0.0001; sfx.flutter(0.8); sfx.sparrow(0)
  }
  const cam = useRef()
  useMemo(() => { live.birds[45 + id * 10] = { pos: new THREE.Vector3(), r: 0.6, tap: () => cam.current && !flock.fly && scatter(cam.current) } }, [])
  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), t = live.time
    cam.current = camera
    const cx = camera.position.x, cz = camera.position.z
    if (!flock.init || (!flock.fly && Math.hypot(flock.cx - cx, flock.cz - cz) > 30)) {
      if (!flock.init && id === 0) { const f = fwdOf(camera, tmp.f); flock.cx = cx + f.x * 7; flock.cz = cz + f.z * 7 }
      else [flock.cx, flock.cz] = around(cx, cz, 9, 26)
      flock.init = true
    }
    // she walks up close: off they go, and land a little further on
    if (!flock.fly && Math.hypot(flock.cx - cx, flock.cz - cz) < 3.2) scatter(camera)
    let air = 0
    if (flock.fly) {
      flock.fly += dt / 2.2
      const k = Math.min(1, flock.fly), e = k * k * (3 - 2 * k)
      flock.cx = THREE.MathUtils.lerp(flock.from.x, flock.to.x, e); flock.cz = THREE.MathUtils.lerp(flock.from.z, flock.to.z, e)
      air = Math.sin(Math.PI * k) * 2.2
      if (k >= 1) flock.fly = 0
    } else if (Math.random() < dt * 0.15 && Math.hypot(flock.cx - cx, flock.cz - cz) < 14) sfx.sparrow(0)
    live.birds[45 + id * 10].pos.set(flock.cx, heightAt(flock.cx, flock.cz) + 0.15, flock.cz)
    birds.forEach((b, i) => {
      const o = roots.current[i]
      if (!o) return
      b.t -= dt
      if (!flock.fly && b.t < 0) { // a quick hop to a new spot, or a peck
        if (Math.random() < 0.5) { b.hop = 1; const a = Math.random() * 6.28; b.ox = THREE.MathUtils.clamp(b.ox + Math.cos(a) * 0.3, -1, 1); b.oz = THREE.MathUtils.clamp(b.oz + Math.sin(a) * 0.3, -1, 1); b.yaw = a }
        else b.peck = 1
        b.t = 0.4 + Math.random() * 1.2
      }
      b.hop = Math.max(0, b.hop - dt * 5); b.peck = Math.max(0, b.peck - dt * 3)
      const x = flock.cx + b.ox, z = flock.cz + b.oz
      o.position.set(x, heightAt(x, z) + 0.06 + Math.sin(Math.PI * b.hop) * 0.06 + air * (0.8 + i * 0.07), z)
      o.rotation.set(flock.fly ? 0 : -0.35 + b.peck * 0.6, flock.fly ? Math.atan2(flock.to.x - flock.from.x, flock.to.z - flock.from.z) : b.yaw, 0)
      const flap = flock.fly ? Math.sin(t * 34 + i) * 0.9 : 0
      wings.current[i].current.forEach((w, j) => w && w.rotation.set(flock.fly ? 0 : 0.1, flock.fly ? 0 : (j ? -1.45 : 1.45), flock.fly ? (j ? -flap : flap) : 0))
    })
  })
  return birds.map((b, i) => (
    <group key={i} ref={(o) => (roots.current[i] = o)} scale={SPECIES.sparrow.scale}>
      <Bird wings={wings.current[i]} perched sp={SPECIES.sparrow} />
    </group>
  ))
}

export default function Pets() {
  return <><Dog /><Cat id={0} /><Cat id={1} /><Sparrows id={0} /><Sparrows id={1} count={4} /></>
}
