import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { heightAt, rng, PATH, distToPath, wrapNear } from '../world/terrain'
import { now, hash, stroll, onAnimal, animalEvent } from '../world/shared'
import { live, useValley } from '../store'
import { CHAT, HER } from '../config'
import { useNet } from '../net/net'
import { windUniforms } from '../shaders/wind'
import { sfx } from '../audio/ambience'

const FURS = [
  // her bunnies are all white: snowy, milky and pearl, with pink ears
  { fur: '#f6f4ef', belly: '#ffffff', ear: '#f4b6c2' },
  { fur: '#fbf8f2', belly: '#ffffff', ear: '#efaab8' },
  { fur: '#f1efec', belly: '#fdfcfa', ear: '#f6c0ca' },
]

/**
 * A procedurally rigged rabbit: body / head / ears / legs / tail are nested pivots animated
 * by a small behaviour state machine: sit, look around, twitch ears, sniff, hop, hide.
 */
function Rabbit({ seed, t0 }) {
  const R = useMemo(() => rng(seed * 31 + 5), [seed])
  const fur = FURS[seed % FURS.length]
  const r = useRef({})
  const ref = (k) => (o) => (r.current[k] = o)
  const st = useMemo(() => {
    const p = PATH.getPointAt(t0), tan = PATH.getTangentAt(t0)
    const side = (seed % 2 ? 1 : -1) * (1.2 + R() * 3.2)
    const x = p.x - tan.z * side, z = p.z + tan.x * side
    return {
      x, z, yaw: R() * Math.PI * 2, state: 'sit', timer: 1 + R() * 3, hops: 0, hopT: 0,
      from: new THREE.Vector2(x, z), to: new THREE.Vector2(x, z), goal: new THREE.Vector2(x, z),
      headYaw: 0, headYawT: 0, headPitch: 0, headPitchT: 0, earL: 0, earR: 0, earT: 0, sniff: 0, home: new THREE.Vector2(x, z),
      hopLen: 0.55 + R() * 0.3, pace: 0.42 + R() * 0.12, scale: 1.15 + R() * 0.3, t0,
      home0: { x, z }, sched: {}, mode: 'sched', remote: null,
    }
  }, [seed, t0, R])
  useMemo(() => { (live.rabbits ||= [])[seed] = st; st.key = 'rab' + seed }, [st, seed])
  // a bunny visiting someone else: everyone sees it hop over to them
  useEffect(() => onAnimal((ev) => {
    if (ev.a !== st.key || !ev.who) return
    if (ev.kind === 'visit' || ev.kind === 'follow') { st.remote = ev.who; st.follow = ev.kind === 'follow' }
    else if (ev.kind === 'free' && st.remote === ev.who) { st.remote = null; st.follow = false }
  }), [st])

  const pickGoal = () => {
    // sometimes slip behind a dense clump of tall flowers (away from the viewer) to hide
    if (R() < 0.3) {
      let best = null, bd = 6
      const heads = live.flowerHeads
      for (let i = 0; i < 300 && heads.length; i++) {
        const h = heads[Math.floor(R() * heads.length)]
        if (h.type !== 'sunflower' && h.type !== 'cosmos' && h.type !== 'lavender' && h.type !== 'iris') continue
        const d = Math.hypot(h.x - st.x, h.z - st.z)
        if (d < bd && d > 1) { bd = d; best = h }
      }
      if (best) {
        st.hiding = true
        st.goal.set(best.x, best.z - 0.6) // just beyond the clump, as seen from the path
        return
      }
    }
    st.hiding = false
    // otherwise hop between flowers, often out onto the open path where they are easy to see
    let gx, gz
    {
      const a = R() * Math.PI * 2, d = 1.5 + R() * 3.5
      gx = st.home.x + Math.cos(a) * d; gz = st.home.y + Math.sin(a) * d
    }
    st.goal.set(gx, gz)
  }

  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), t = live.time, o = r.current
    if (!o.root) return
    st.timer -= dt
    // the garden never ends: a bunny left far behind pops up again somewhere ahead of her
    const cx = camera.position.x, cz = camera.position.z
    // where this bunny is meant to be right now (the same for everyone): hopping around its home
    const T = now()
    const b = stroll(700 + seed, wrapNear(st.home0.x, cx, 140), wrapNear(st.home0.z, cz, 140), 3.5, st.hopLen / st.pace * 0.7, 6.5, T, 0.45, st.sched)
    const rp = st.remote === 'me' ? (live.me ? { p: live.me } : null) : st.remote && live.players.get(st.remote)
    if (st.remote && !rp) st.remote = null
    if (st.visiting || rp) st.mode = 'goal'
    if (rp) { // hop over to whoever it's visiting and sit in front of them
      const q = rp.p || { x: rp.s[0], z: rp.s[2], yaw: rp.s[3] }
      if (st.follow) {
        // following a carrot: hop along just behind and beside them, and look up at it
        const sd = seed % 2 ? 0.75 : -0.75, ex = q.x - Math.sin(q.yaw) * 1.1 - Math.cos(q.yaw) * sd, ez = q.z - Math.cos(q.yaw) * 1.1 + Math.sin(q.yaw) * sd
        if (Math.hypot(ex - st.goal.x, ez - st.goal.y) > 0.5 || st.state === 'sit') st.goal.set(ex, ez)
      } else st.goal.set(q.x + Math.sin(q.yaw) * 1.4, q.z + Math.cos(q.yaw) * 1.4)
      st.faceX = q.x; st.faceZ = q.z
      if (st.state === 'sit' || st.state === 'look' || st.state === 'sniff' || st.state === 'hide') st.state = 'turn'
    } else if (st.mode === 'goal' && !st.visiting) {
      // visit over: hop back to where it's meant to be, then follow the shared plan again
      st.goal.set(b.x, b.z)
      if (st.state === 'talk') st.state = 'turn'
      if (Math.hypot(b.x - st.x, b.z - st.z) < 0.45 && st.state !== 'hop') st.mode = 'sched'
      else if (st.state === 'sit' || st.state === 'look' || st.state === 'sniff') st.state = 'turn'
    }
    if (Math.hypot(st.x - cx, st.z - cz) > 120) { st.mode = 'sched' } // far behind: just be where the plan says
    if (st.visiting) {
      // hop over to her and stop in front of her
      st.hiding = false
      st.goal.set(live.visit.x, live.visit.z)
      if (live.visit.phase === 'leave') {
        st.visiting = false; st.state = 'turn'
        const a = R() * Math.PI * 2; st.goal.set(st.x + Math.cos(a) * 5, st.z + Math.sin(a) * 5)
      } else if (st.state === 'sit' || st.state === 'look' || st.state === 'sniff' || st.state === 'hide') st.state = 'turn'
    }
    let bodyPitch = 0, lift = 0, legF = 0, legB = 0, breathe = Math.sin(t * 2.4 + seed) * 0.015

    if (st.mode === 'sched') {
      // follow the shared plan: hop along while it moves, otherwise sit, look around or sniff
      st.x = b.x; st.z = b.z
      let d = b.yaw - st.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); st.yaw += d * Math.min(1, dt * 6)
      if (b.moving) {
        const k = (b.walked % st.hopLen) / st.hopLen
        lift = Math.sin(Math.PI * k) * 0.22
        bodyPitch = Math.sin(Math.PI * 2 * k) * 0.28
        legB = Math.sin(Math.PI * k) * 1.1; legF = -Math.sin(Math.PI * k) * 0.7
        st.earT = -0.35 * Math.sin(Math.PI * k); st.state = 'hop'; st.headPitchT = 0; st.sniff = 0
      } else {
        const r = hash(seed, b.k, 4)
        st.state = r < 0.35 ? 'look' : r < 0.6 ? 'sniff' : 'sit'
        st.headYawT = st.state === 'look' ? (hash(seed, b.k, 5) - 0.5) * 1.6 * Math.sin(Math.min(1, b.tin / 3) * Math.PI) : st.headYawT * 0.98
        st.headPitchT = st.state === 'sniff' ? 0.55 : 0
        st.sniff = st.state === 'sniff' ? Math.sin(t * 28) * 0.012 : 0
        if (Math.sin(t * 0.9 + seed * 3) > 0.97) st.earT = Math.sin(t * 2 + seed) * 0.45
        st.earT *= 0.995
      }
    } else if (st.state === 'sit' || st.state === 'look' || st.state === 'sniff' || st.state === 'hide') {
      if (st.timer < 0) {
        const roll = R()
        if (st.state === 'hide' || roll < 0.35) {
          pickGoal()
          st.state = 'turn'
        } else if (roll < 0.65) {
          st.state = 'look'
          st.headYawT = (R() - 0.5) * 1.6
          st.timer = 1.2 + R() * 1.8
        } else if (roll < 0.85) {
          st.state = 'sniff'
          st.timer = 1.5 + R() * 2
        } else {
          st.state = 'sit'
          st.timer = 1.5 + R() * 3
        }
        if (st.hiding && st.state === 'turn') {}
      }
      st.headPitchT = st.state === 'sniff' ? 0.55 : 0
      if (st.state !== 'look') st.headYawT *= 0.98
      st.sniff = st.state === 'sniff' ? Math.sin(t * 28) * 0.012 : 0
      // ears: mostly up, swivel and twitch now and then
      if (R() < dt * 0.6) st.earT = (R() - 0.5) * 0.9
      st.earT *= 0.995
    } else if (st.state === 'turn') {
      const want = Math.atan2(st.goal.x - st.x, st.goal.y - st.z)
      let d = want - st.yaw
      d = Math.atan2(Math.sin(d), Math.cos(d))
      st.yaw += d * Math.min(1, dt * 4)
      if (Math.abs(d) < 0.1) {
        st.state = 'hop'
        st.hopT = 0
        if (st.visiting) sfx.hop()
        st.from.set(st.x, st.z)
        const dir = new THREE.Vector2(st.goal.x - st.x, st.goal.y - st.z)
        const L = Math.min(st.hopLen, dir.length())
        st.to.copy(st.from).add(dir.normalize().multiplyScalar(L))
      }
    } else if (st.state === 'hop') {
      st.hopT += dt / st.pace
      const k = Math.min(1, st.hopT)
      const e = k * k * (3 - 2 * k)
      st.x = THREE.MathUtils.lerp(st.from.x, st.to.x, e)
      st.z = THREE.MathUtils.lerp(st.from.y, st.to.y, e)
      lift = Math.sin(Math.PI * k) * 0.22
      bodyPitch = Math.sin(Math.PI * 2 * k) * 0.28 // push off nose-up, land nose-down
      legB = Math.sin(Math.PI * k) * 1.1
      legF = -Math.sin(Math.PI * k) * 0.7
      st.earT = -0.35 * Math.sin(Math.PI * k)
      if (k >= 1) {
        const left = Math.hypot(st.goal.x - st.x, st.goal.y - st.z)
        if ((st.visiting || st.remote) && left < 0.4) {
          st.state = 'talk'
        } else if (left < 0.25) {
          st.state = st.hiding ? 'hide' : 'sit'
          st.timer = st.hiding ? 4 + R() * 5 : 1.5 + R() * 3
          if (!st.hiding) st.home.set(THREE.MathUtils.lerp(st.home.x, st.x, 0.3), THREE.MathUtils.lerp(st.home.y, st.z, 0.3))
        } else {
          // short pause between hops, then the next one
          st.state = 'pause'
          st.timer = 0.08 + R() * 0.25
        }
      }
    } else if (st.state === 'pause') {
      if (st.timer < 0) st.state = 'turn'
    } else if (st.state === 'talk') {
      // face her, look up, ears perked; a happy little bounce while talking
      const fx = st.visiting ? live.visit.cx : st.faceX ?? st.x, fz = st.visiting ? live.visit.cz : st.faceZ ?? st.z
      const want = Math.atan2(fx - st.x, fz - st.z)
      let d = want - st.yaw; d = Math.atan2(Math.sin(d), Math.cos(d))
      st.yaw += d * Math.min(1, dt * 4)
      st.headPitchT = 0.12; st.headYawT = Math.sin(t * 1.3) * 0.15
      st.earT = Math.sin(t * 5) * 0.12
      lift = Math.max(0, Math.sin(t * 7)) * 0.012 * (live.visit.talking || st.remote ? 1 : 0)
      if (!st.visiting && !st.remote) st.state = 'turn'
      // she turned or walked away: hop back round in front of her
      else if (Math.hypot(st.goal.x - st.x, st.goal.y - st.z) > 1.5) st.state = 'turn'
    }

    // sitting up on its hind legs while it talks to her, front paws tucked to its chest
    st.sitUp = (st.sitUp || 0) + ((st.state === 'talk' ? 1 : 0) - (st.sitUp || 0)) * Math.min(1, dt * 5)
    bodyPitch += st.sitUp * 0.5; lift += st.sitUp * 0.07; legF -= st.sitUp * 1.1; legB += st.sitUp * 0.3
    st.headYaw += (st.headYawT - st.headYaw) * Math.min(1, dt * 3)
    st.headPitch += (st.headPitchT - st.headPitch) * Math.min(1, dt * 4)
    st.earL += (st.earT + Math.sin(t * 0.7 + seed) * 0.05 - st.earL) * Math.min(1, dt * 6)
    st.earR += (-st.earT * 0.6 + Math.sin(t * 0.9 + seed * 2) * 0.05 - st.earR) * Math.min(1, dt * 5)

    o.root.position.set(st.x, heightAt(st.x, st.z) + lift, st.z)
    o.root.rotation.y = st.yaw
    o.body.rotation.x = -bodyPitch
    o.body.scale.set(1 + breathe, 1 + breathe, 1)
    o.head.rotation.set(st.headPitch * 0.8 + (st.state === 'look' ? -0.1 : 0), st.headYaw, 0)
    o.nose.position.y = 0.0 + st.sniff
    o.earL.rotation.set(-0.25 + st.earL, 0, 0.18 + st.earL * 0.3)
    o.earR.rotation.set(-0.25 + st.earR, 0, -0.18 - st.earR * 0.3)
    o.legFL.rotation.x = legF
    o.legFR.rotation.x = legF
    o.legBL.rotation.x = legB
    o.legBR.rotation.x = legB
    o.tail.rotation.x = Math.sin(t * 6 + seed) * 0.08
  })

  const M = useMemo(() => ({
    fur: new THREE.MeshStandardMaterial({ color: fur.fur, roughness: 0.95, emissive: fur.fur, emissiveIntensity: 0.22 }),
    belly: new THREE.MeshStandardMaterial({ color: fur.belly, roughness: 0.95, emissive: fur.belly, emissiveIntensity: 0.28 }),
    ear: new THREE.MeshStandardMaterial({ color: fur.ear, roughness: 0.9 }),
    eye: new THREE.MeshStandardMaterial({ color: '#120c08', roughness: 0.15, metalness: 0.1 }),
    glint: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    nose: new THREE.MeshStandardMaterial({ color: '#e5858f', roughness: 0.5 }),
    tail: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.3 }),
  }), [fur])
  const S = (props) => <mesh castShadow {...props}><sphereGeometry args={[1, 16, 12]} /></mesh>

  return (
    <group ref={ref('root')} scale={st.scale}>
      <group ref={ref('body')} position={[0, 0.02, 0]}>
        <S material={M.fur} position={[0, 0.17, -0.04]} scale={[0.16, 0.15, 0.21]} />
        <S material={M.belly} position={[0, 0.14, 0.04]} scale={[0.12, 0.11, 0.14]} />
        <S material={M.fur} position={[0, 0.2, 0.1]} scale={[0.12, 0.13, 0.12]} />
        {/* haunches */}
        <S material={M.fur} position={[0.09, 0.13, -0.1]} scale={[0.07, 0.1, 0.12]} />
        <S material={M.fur} position={[-0.09, 0.13, -0.1]} scale={[0.07, 0.1, 0.12]} />
        {/* back feet */}
        <group ref={ref('legBL')} position={[0.09, 0.07, -0.08]}><S material={M.fur} position={[0, -0.05, 0.05]} scale={[0.035, 0.025, 0.08]} /></group>
        <group ref={ref('legBR')} position={[-0.09, 0.07, -0.08]}><S material={M.fur} position={[0, -0.05, 0.05]} scale={[0.035, 0.025, 0.08]} /></group>
        {/* front legs */}
        <group ref={ref('legFL')} position={[0.05, 0.13, 0.14]}><S material={M.belly} position={[0, -0.06, 0.01]} scale={[0.024, 0.07, 0.026]} /></group>
        <group ref={ref('legFR')} position={[-0.05, 0.13, 0.14]}><S material={M.belly} position={[0, -0.06, 0.01]} scale={[0.024, 0.07, 0.026]} /></group>
        {/* fluffy tail */}
        <group ref={ref('tail')} position={[0, 0.2, -0.24]}>
          <S material={M.tail} scale={0.055} />
          <S material={M.tail} position={[0.02, 0.015, -0.015]} scale={0.035} />
          <S material={M.tail} position={[-0.02, 0.01, -0.01]} scale={0.035} />
        </group>
        {/* head */}
        <group ref={ref('head')} position={[0, 0.3, 0.16]}>
          <S material={M.fur} scale={[0.1, 0.095, 0.11]} />
          <S material={M.belly} position={[0.035, -0.035, 0.07]} scale={[0.045, 0.04, 0.045]} />
          <S material={M.belly} position={[-0.035, -0.035, 0.07]} scale={[0.045, 0.04, 0.045]} />
          <group ref={ref('nose')}>
            <S material={M.nose} position={[0, -0.012, 0.106]} scale={[0.016, 0.011, 0.01]} />
          </group>
          {[1, -1].map((s) => (
            <group key={s} position={[s * 0.062, 0.022, 0.06]}>
              <S material={M.eye} scale={0.022} />
              <mesh position={[s * 0.004, 0.009, 0.016]} material={M.glint}><sphereGeometry args={[0.005, 6, 4]} /></mesh>
            </group>
          ))}
          {/* ears pivot at the skull */}
          <group ref={ref('earL')} position={[0.035, 0.07, -0.02]}>
            <S material={M.fur} position={[0, 0.1, 0]} scale={[0.03, 0.11, 0.016]} />
            <S material={M.ear} position={[0, 0.1, 0.009]} scale={[0.018, 0.085, 0.008]} />
          </group>
          <group ref={ref('earR')} position={[-0.035, 0.07, -0.02]}>
            <S material={M.fur} position={[0, 0.1, 0]} scale={[0.03, 0.11, 0.016]} />
            <S material={M.ear} position={[0, 0.1, 0.009]} scale={[0.018, 0.085, 0.008]} />
          </group>
        </group>
      </group>
    </group>
  )
}

const pick = (a) => a[Math.floor(Math.random() * a.length)]
/** every couple of minutes the nearest white rabbit hops up to her and says a few words from Mahin */
function Visit() {
  const { camera, size } = useThree()
  const v = live.visit
  const tmp = useMemo(() => ({ f: new THREE.Vector3(), p: new THREE.Vector3() }), [])
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), t = live.time, S = useValley.getState()
    camera.getWorldDirection(tmp.f); tmp.f.y = 0; tmp.f.normalize()
    // the spot she'd see: on the open walkway a few steps ahead of her
    // in front of her (her character, in the game view)
    const ox = live.me ? live.me.x : camera.position.x, oz = live.me ? live.me.z : camera.position.z
    const tx = ox + tmp.f.x * 2.2, tz = oz + tmp.f.z * 2.2
    v.cx = ox; v.cz = oz
    // holding a carrot: up to three bunnies nearby come and follow (everyone sees them follow)
    if (t > (v.carrotT || 0)) {
      v.carrotT = t + 0.8
      const mine = (live.rabbits || []).filter((r) => r && r.remote === 'me')
      if (live.carrot && live.me) {
        if (mine.length < 3) {
          let best = null, bd = 45
          for (const r of live.rabbits || []) if (r && !r.remote && !r.visiting) { const d = Math.hypot(r.x - live.me.x, r.z - live.me.z); if (d < bd) { bd = d; best = r } }
          if (best) { best.remote = 'me'; best.follow = true; best.mode = 'goal'; animalEvent({ a: best.key, kind: 'follow' }); sfx.hop?.() }
        }
      } else for (const r of mine) { r.remote = null; r.follow = false; animalEvent({ a: r.key, kind: 'free' }) }
    }
    if (v.phase === 'idle') {
      if (t < v.next || !S.started || !S.entered || S.focus) return
      let best = null, bd = 1e9
      for (const st of live.rabbits || []) if (st && !st.remote) { const d = Math.hypot(st.x - tx, st.z - tz); if (d < bd) { bd = d; best = st } }
      if (!best) return
      if (bd > 9) { // too far: bring one in from just out of view, behind the flowers at the side
        best.x = tx - tmp.f.z * 5 + tmp.f.x * 2; best.z = tz + tmp.f.x * 5 + tmp.f.z * 2; best.state = 'turn'
      }
      best.visiting = true; best.mode = 'goal'; v.st = best; v.phase = 'come'; v.started = t
      animalEvent({ a: best.key, kind: 'visit', x: tx, z: tz })
    }
    if (v.phase === 'come' || v.phase === 'talk') { v.x = tx; v.z = tz }
    if (v.phase === 'come') {
      if (v.st.state === 'talk') {
        v.phase = 'talk'; v.talking = true
        const mid = [...CHAT.middle].sort(() => Math.random() - 0.5).slice(0, 2)
        // the personal chat is for her; friends get a warm welcome by name
        const who = (useNet.getState().me?.name || '').trim()
        const lines = !who || who.toLowerCase() === HER.toLowerCase() ? [pick(CHAT.hello), ...mid, CHAT.ask] : CHAT.guest(who)
        S.set({ chat: { lines, i: 0, key: Math.random() } })
      } else if (t - v.started > 25) v.phase = 'leave'
    }
    if (v.phase === 'talk' && !useValley.getState().chat) v.phase = 'leave'
    if (v.phase === 'leave' && v.st && !v.st.freed) { v.st.freed = true; animalEvent({ a: v.st.key, kind: 'free' }) }
    if (v.phase === 'leave' && !v.st.visiting) { v.st.freed = false; v.phase = 'idle'; v.talking = false; v.next = t + 100 + Math.random() * 60; v.st = null }
    // the flowers lean aside around the visiting bunny, so she can see it
    const near = v.st && (v.phase === 'come' || v.phase === 'talk') && Math.hypot(v.st.x - v.cx, v.st.z - v.cz) < 5
    const cu = windUniforms.uClear.value
    cu.w += ((near ? 1 : 0) - cu.w) * Math.min(1, dt * 2)
    if (v.st) { cu.x = v.st.x; cu.y = v.st.z }
    // keep the speech bubble above the rabbit's head
    const el = document.getElementById('bunny-bubble')
    if (el && v.st) {
      tmp.p.set(v.st.x, heightAt(v.st.x, v.st.z) + 0.72, v.st.z).project(camera)
      const x = (tmp.p.x * 0.5 + 0.5) * size.width, y = (-tmp.p.y * 0.5 + 0.5) * size.height
      el.style.transform = `translate(${Math.min(size.width - 130, Math.max(130, x))}px, ${Math.min(size.height * 0.62, Math.max(270, y))}px)`
    }
  })
  return null
}

export default function Rabbits({ count = 9 }) {
  return <>
    {Array.from({ length: count }, (_, i) => <Rabbit key={i} seed={i + 1} t0={0.04 + (i / count) * 0.9} />)}
    <Visit />
  </>
}
