import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { heightAt, wrapNear } from '../world/terrain'
import { now, hash, stroll, onAnimal, animalEvent } from '../world/shared'
import { live } from '../store'
import { sfx } from '../audio/ambience'

// Peacocks wander through the garden pecking at seeds. Now and then — or when someone taps one — a
// peacock turns to her, raises its train into a shimmering fan of eye feathers and calls. Every minute
// or two one takes off and glides in a wide loop, wings beating, its long train streaming behind.
// Everything follows the shared garden clock, so everyone sees the same peacock in the same place.

/** one train feather: a golden-green shaft of barbs ending in the famous eye */
function featherTexture() {
  const W = 96, H = 384, c = document.createElement('canvas'); c.width = W; c.height = H
  const x = c.getContext('2d'), cx = W / 2
  // barbs: fine strands from the shaft, bronze-green, thinning toward the base
  for (let y = 70; y < H; y += 2) {
    const k = 1 - (y - 70) / (H - 70), len = 8 + 34 * Math.pow(1 - k, 0.6) * (0.55 + 0.45 * k)
    x.strokeStyle = `rgba(${90 + 60 * k},${150 + 40 * k},${70},${0.35 + 0.5 * k})`
    x.lineWidth = 1
    for (const s of [-1, 1]) { x.beginPath(); x.moveTo(cx, y); x.quadraticCurveTo(cx + s * len * 0.6, y - 4, cx + s * len, y - 10 - k * 6); x.stroke() }
  }
  // the eye
  const eye = [[34, 46, '#a8782a'], [29, 40, '#2f9a3a'], [22, 31, '#2fb8b0'], [15, 22, '#1d5fc4'], [9, 13, '#0b1a5a']]
  x.fillStyle = 'rgba(160,190,90,0.5)'; x.beginPath(); x.ellipse(cx, 60, 44, 56, 0, 0, Math.PI * 2); x.fill()
  for (const [rx, ry, col] of eye) { x.fillStyle = col; x.beginPath(); x.ellipse(cx, 60 + (46 - ry) * 0.35, rx, ry, 0, 0, Math.PI * 2); x.fill() }
  // the shaft
  x.strokeStyle = 'rgba(235,230,200,0.9)'; x.lineWidth = 2; x.beginPath(); x.moveTo(cx, 100); x.lineTo(cx, H); x.stroke()
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}

const SH = (() => {
  const blue = new THREE.MeshStandardMaterial({ color: '#1c4fc0', roughness: 0.35, metalness: 0.35, emissive: '#0a2a80', emissiveIntensity: 0.25 })
  const teal = new THREE.MeshStandardMaterial({ color: '#1a8a7a', roughness: 0.4, metalness: 0.3, emissive: '#0a4a40', emissiveIntensity: 0.2 })
  const wing = new THREE.MeshStandardMaterial({ color: '#c2a978', roughness: 0.8 })
  const leg = new THREE.MeshStandardMaterial({ color: '#b8a690', roughness: 0.7 })
  const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 })
  const beak = new THREE.MeshStandardMaterial({ color: '#9a948a', roughness: 0.5 })
  const eye = new THREE.MeshStandardMaterial({ color: '#100c0a', roughness: 0.2 })
  const fmat = new THREE.MeshStandardMaterial({ map: featherTexture(), alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.45, metalness: 0.15, emissive: '#ffffff', emissiveIntensity: 0.08 })
  fmat.emissiveMap = fmat.map
  const fgeo = new THREE.PlaneGeometry(1, 1, 1, 4); fgeo.translate(0, 0.5, 0)
  const neck = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.05, 0.16), new THREE.Vector3(0, 0.2, 0.25), new THREE.Vector3(0, 0.36, 0.27), new THREE.Vector3(0, 0.46, 0.25)]), 16, 0.042, 10)
  return { blue, teal, wing, leg, white, beak, eye, fmat, fgeo, neck, sph: new THREE.SphereGeometry(1, 20, 14) }
})()
const S = ({ m, p, s, r }) => <mesh geometry={SH.sph} material={m} position={p} scale={s} rotation={r} castShadow />

// three rows of feathers make a full fan
const FEATHERS = (() => {
  const out = []
  ;[[23, 1.45, 0], [19, 1.15, 0.02], [15, 0.85, 0.04]].forEach(([n, L, dz], row) => {
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : i / (n - 1) * 2 - 1
      out.push({ phi: u * 1.5, L: L * (1 - 0.18 * u * u) * (0.94 + ((i * 7 + row * 3) % 5) * 0.03), dz, w: 0.17 - row * 0.02 })
    }
  })
  return out
})()

// a wing: barred coverts near the body, long chestnut flight feathers at the tip (seen when it flies)
const WING = (() => {
  const cov = new THREE.Shape(); cov.moveTo(0, -0.02); cov.quadraticCurveTo(0.2, -0.09, 0.34, -0.05); cov.lineTo(0.32, 0.1); cov.quadraticCurveTo(0.16, 0.13, 0, 0.07); cov.closePath()
  const prim = []
  for (let i = 0; i < 7; i++) {
    const sh = new THREE.Shape(), a = -0.35 + i * 0.11, L = 0.26 + Math.sin(i / 6 * Math.PI) * 0.08
    sh.moveTo(0, -0.018); sh.quadraticCurveTo(L * 0.6, -0.03, L, 0); sh.quadraticCurveTo(L * 0.6, 0.03, 0, 0.018); sh.closePath()
    const g = new THREE.ShapeGeometry(sh, 6); g.rotateZ(a); g.translate(0.3, -0.02 + i * 0.012, 0)
    prim.push(g)
  }
  const flat = (g) => { g.rotateX(-Math.PI / 2); return g } // lie in the horizontal plane: +x out to the tip, z along the body
  return {
    cov: flat(new THREE.ShapeGeometry(cov, 8)), prim: prim.map(flat),
    covM: new THREE.MeshStandardMaterial({ color: '#c9b083', roughness: 0.75, side: THREE.DoubleSide }),
    primM: new THREE.MeshStandardMaterial({ color: '#a4532a', roughness: 0.6, side: THREE.DoubleSide, emissive: '#3a1608', emissiveIntensity: 0.2 }),
  }
})()

const PEA_TILE = 140
// where each peacock lives in every 140 m stretch of the garden (the first one near where she comes in)
const PEA_HOME = [[5, 22], [-38, -30], [44, -48], [-20, 55], [60, 30]]
const FLIGHT = 11 // seconds in the air
const RIDE = 24 // a ride: someone hopped on its back, it grows big and flies a long, high loop

function Peacock({ seed }) {
  const root = useRef(), body = useRef(), head = useRef(), fan = useRef([]), legs = useRef([]), wings = useRef([])
  const key = 'pea' + seed
  const st = useMemo(() => ({ x: 0, z: 0, yaw: 0, show: 0, fly: 0, phase: 0, base: {}, p0: {}, p1: {}, q: {}, lastCall: -99, lastFlight: -1 }), [seed])
  const fanUntil = useRef(0)
  useEffect(() => onAnimal((ev) => {
    if (ev.a === key && ev.kind === 'ride') { st.ride = ev.T0; st.rideA = null; sfx.peacock(0); return }
    if (ev.a !== key || ev.kind !== 'fan') return
    fanUntil.current = ev.T0 + 8
    if (Math.hypot(st.x - (live.me?.x ?? 0), st.z - (live.me?.z ?? 0)) < 40) sfx.peacock(0)
  }), [key])
  useMemo(() => {
    live.birds[30 + seed] = { pos: new THREE.Vector3(), r: 0.55, tap: () => animalEvent({ a: key, kind: 'fan' }) }
  }, [seed])
  const tmp = useMemo(() => ({}), [])
  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), t = live.time, o = root.current
    if (!o) return
    const T = now()
    const cx = camera.position.x, cz = camera.position.z
    const [h0x, h0z] = PEA_HOME[(seed - 1) % PEA_HOME.length]
    const hx = wrapNear(h0x, cx, PEA_TILE), hz = wrapNear(h0z, cz, PEA_TILE)
    const walk = (TT, out) => stroll(500 + seed, hx, hz, 6, 0.55, 11, TT, 0.35, out)
    // now and then it takes off: a long low glide in a wide loop, the train streaming behind
    const FP = 85 + seed * 23, fo = (T + hash(seed, 11) * FP) % FP
    const ru = st.ride !== undefined ? (T - st.ride) / RIDE : -1, riding = ru >= 0 && ru < 1
    const flying = riding || fo < FLIGHT
    // showing off: on its own schedule, or when someone taps it
    const showing = !flying && (T < fanUntil.current || (T + hash(seed, 12) * 70) % 70 < 7)
    let x, z, y = 0, yaw, speed = 0, u = 0, peck = 0
    if (riding) {
      // take off from where it stood, a big climbing loop over the garden, and back down where it lives
      u = ru
      const A = st.rideA || (st.rideA = { ...walk(st.ride, {}) }), B = walk(st.ride + RIDE, st.p1)
      const ang = hash(seed, Math.floor(st.ride), 21) * Math.PI * 2, R = 26, H = 13
      const path = (uu, out) => {
        const e = uu * uu * (3 - 2 * uu), lx = A.x + (B.x - A.x) * e, lz = A.z + (B.z - A.z) * e
        const a = uu * Math.PI * 2, ox = (1 - Math.cos(a)) * R, oz = Math.sin(a) * R * 0.9
        out.x = lx + ox * Math.cos(ang) - oz * Math.sin(ang); out.z = lz + ox * Math.sin(ang) + oz * Math.cos(ang)
        out.y = Math.pow(Math.sin(Math.PI * uu), 0.55) * H
        return out
      }
      const p = path(u, tmp), q = path(Math.min(1, u + 0.005), st.q)
      x = p.x; z = p.z; y = p.y
      yaw = Math.hypot(q.x - x, q.z - z) > 1e-4 ? Math.atan2(q.x - x, q.z - z) : st.yaw
    } else if (flying) {
      u = fo / FLIGHT
      const n = Math.floor((T - fo) / FP)
      const A = walk(T - fo, st.p0), B = walk(T - fo + FLIGHT, st.p1)
      const ang = hash(seed, n, 13) * Math.PI * 2, R = 10 + hash(seed, 14) * 6, H = 4.5 + hash(seed, 15) * 2.5
      const path = (uu, out) => {
        const e = uu * uu * (3 - 2 * uu), lx = A.x + (B.x - A.x) * e, lz = A.z + (B.z - A.z) * e
        // a loop out and back: it starts and ends on the ground where it walks
        const a = uu * Math.PI * 2, ox = (1 - Math.cos(a)) * R, oz = Math.sin(a) * R * 0.8
        out.x = lx + ox * Math.cos(ang) - oz * Math.sin(ang); out.z = lz + ox * Math.sin(ang) + oz * Math.cos(ang)
        out.y = Math.pow(Math.sin(Math.PI * uu), 0.7) * H
        return out
      }
      const p = path(u, tmp), q = path(Math.min(1, u + 0.01), st.q)
      x = p.x; z = p.z; y = p.y
      yaw = Math.hypot(q.x - x, q.z - z) > 1e-4 ? Math.atan2(q.x - x, q.z - z) : st.yaw
      if (st.lastFlight !== n && u < 0.1) { st.lastFlight = n; if (Math.hypot(x - cx, z - cz) < 45) { sfx.flutter?.(1.6); sfx.peacock(0) } }
    } else {
      const b = walk(T, st.base)
      x = b.x; z = b.z; yaw = b.yaw; speed = b.moving ? 0.55 : 0
      if (!b.moving) peck = Math.max(0, Math.sin(t * 5 + seed)) * (hash(seed, b.k, 6) < 0.6 ? 1 : 0)
      if (showing) { // turn to face her and show off
        yaw = Math.atan2(cx - x, cz - z); speed = 0; peck = 0
        if (T - st.lastCall > 20 && Math.hypot(x - cx, z - cz) < 16) { st.lastCall = T; sfx.peacock(0) }
      }
    }
    // smooth the turn so it never snaps
    let dy = yaw - st.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy))
    st.yaw += dy * Math.min(1, dt * (flying ? 5 : showing ? 1.5 : 3))
    st.x = x; st.z = z
    st.show = THREE.MathUtils.damp(st.show, showing ? 1 : 0, showing ? 1.6 : 1.1, dt)
    st.fly = THREE.MathUtils.damp(st.fly, flying ? 1 : 0, 3, dt)
    st.phase += speed * dt * 9
    o.visible = Math.hypot(x - cx, z - cz) < 90
    o.position.set(x, heightAt(x, z) + y, z)
    o.rotation.y = st.yaw
    // big enough to carry two people while it's being ridden
    st.sc = THREE.MathUtils.damp(st.sc ?? 1, riding ? 2.7 : 1, riding ? 2.2 : 1.2, dt)
    o.scale.setScalar(0.9 * st.sc)
    live.pea = live.pea || {}
    const lp = live.pea[seed] || (live.pea[seed] = {})
    lp.x = x; lp.z = z; lp.y = o.position.y; lp.yaw = st.yaw; lp.sc = 0.9 * st.sc; lp.riding = riding; lp.flying = flying && !riding
    if (riding && o.visible === false) o.visible = true
    live.birds[30 + seed].pos.set(x, o.position.y + 0.6, z)
    const F = st.fly
    // in flight: body level and stretched, legs tucked back, wings beating then gliding, banking into turns
    if (body.current) body.current.rotation.z = flying ? THREE.MathUtils.clamp(-dy * 4, -0.5, 0.5) : 0
    legs.current.forEach((l, i) => l && (l.rotation.x = THREE.MathUtils.lerp(Math.sin(st.phase + i * Math.PI) * 0.45 * Math.min(1, speed * 3), 1.3, F)))
    const beat = u < 0.3 || u > 0.82 ? 1 : 0.25 + 0.2 * Math.max(0, Math.sin(t * 0.9))
    const flap = Math.sin(t * (u < 0.3 ? 13 : 9)) * 0.75 * beat
    wings.current.forEach((w, i) => {
      if (!w) return
      const sg = i ? -1 : 1
      w.scale.set(THREE.MathUtils.lerp(0.25, 1.9, F), 1, THREE.MathUtils.lerp(0.25, 1.6, F)) // broad wings spread in flight
      w.rotation.set(0, sg * THREE.MathUtils.lerp(1.2, 0.05, F), sg * (THREE.MathUtils.lerp(-0.9, 0.12, F) + flap * F))
    })
    // head bobs forward with each step, dips to peck; in flight the neck reaches forward
    const h = head.current
    if (h) { h.position.z = 0.28 + Math.sin(st.phase * 2) * 0.03 * Math.min(1, speed * 3) + F * 0.08; h.rotation.x = peck * 1.1 * (1 - F); h.position.y = 0.48 - peck * 0.12 - F * 0.07 }
    // the train: lying back along the ground, raised into a trembling fan, or streaming in the wind
    const k = st.show, s = k * k * (3 - 2 * k), shiver = showing ? Math.sin(t * 38) * 0.012 * s : 0
    if (body.current) body.current.rotation.x = -0.12 * s + F * (u < 0.2 ? -0.25 : u > 0.85 ? -0.3 : 0.05)
    fan.current.forEach((f, i) => {
      if (!f) return
      const Fe = FEATHERS[i]
      const ripple = Math.sin(t * 7 - i * 0.35) * 0.07 * F
      f.rotation.x = -THREE.MathUtils.lerp(THREE.MathUtils.lerp(1.9 + Fe.dz * 2, 0.32 + Fe.dz * 3, s), 1.62 + Fe.dz, F) + ripple
      f.children[0].rotation.z = Fe.phi * THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.12, 1, s), 0.22, F) + shiver * Math.sin(i * 1.7)
    })
  })
  return (
    <group ref={root} scale={0.9}>
      <group ref={body} position={[0, 0.55, 0]}>
        <S m={SH.blue} p={[0, 0, 0.06]} s={[0.15, 0.17, 0.24]} />
        <S m={SH.wing} p={[0.1, 0.01, -0.05]} s={[0.06, 0.11, 0.2]} r={[0.15, 0, 0]} />
        <S m={SH.wing} p={[-0.1, 0.01, -0.05]} s={[0.06, 0.11, 0.2]} r={[0.15, 0, 0]} />
        {[1, -1].map((sg, i) => (
          <group key={i} ref={(g) => (wings.current[i] = g)} position={[sg * 0.11, 0.06, 0.02]}>
            <group scale={[sg, 1, 1]}>
              <mesh geometry={WING.cov} material={WING.covM} castShadow />
              {WING.prim.map((g, j) => <mesh key={j} geometry={g} material={WING.primM} castShadow />)}
            </group>
          </group>
        ))}
        <S m={SH.teal} p={[0, 0.06, -0.15]} s={[0.12, 0.1, 0.14]} />
        <mesh geometry={SH.neck} material={SH.blue} castShadow />
        <group ref={head} position={[0, 0.48, 0.28]}>
          <S m={SH.blue} s={[0.048, 0.05, 0.058]} />
          <S m={SH.white} p={[0.036, 0.012, 0.014]} s={[0.012, 0.007, 0.022]} />
          <S m={SH.white} p={[-0.036, 0.012, 0.014]} s={[0.012, 0.007, 0.022]} />
          <S m={SH.eye} p={[0.036, 0.004, 0.02]} s={0.008} />
          <S m={SH.eye} p={[-0.036, 0.004, 0.02]} s={0.008} />
          <mesh material={SH.beak} position={[0, -0.008, 0.07]} rotation={[Math.PI / 2, 0, 0]}><coneGeometry args={[0.014, 0.04, 8]} /></mesh>
          {/* the crown: little fans on wire-thin stalks */}
          {[-2, -1, 0, 1, 2].map((i) => (
            <group key={i} position={[i * 0.009, 0.04, -0.005]} rotation={[-0.2, 0, i * 0.12]}>
              <mesh material={SH.leg} position={[0, 0.03, 0]}><cylinderGeometry args={[0.0015, 0.0015, 0.06, 4]} /></mesh>
              <S m={SH.blue} p={[0, 0.062, 0]} s={[0.008, 0.01, 0.004]} />
            </group>
          ))}
        </group>
        {/* the train */}
        <group position={[0, 0.04, -0.2]}>
          {FEATHERS.map((F, i) => (
            <group key={i} ref={(g) => (fan.current[i] = g)} position={[0, 0, -F.dz]}>
              <group><mesh geometry={SH.fgeo} material={SH.fmat} scale={[F.w, F.L, 1]} castShadow /></group>
            </group>
          ))}
        </group>
      </group>
      {[0.05, -0.05].map((x, i) => (
        <group key={i} ref={(g) => (legs.current[i] = g)} position={[x, 0.47, 0.04]}>
          <mesh material={SH.leg} position={[0, -0.22, 0]}><cylinderGeometry args={[0.011, 0.009, 0.46, 6]} /></mesh>
          <mesh material={SH.leg} position={[0, -0.46, 0.03]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.006, 0.006, 0.08, 4]} /></mesh>
        </group>
      ))}
    </group>
  )
}

export default function Peacocks({ count = 5 }) {
  return Array.from({ length: count }, (_, i) => <Peacock key={i} seed={i + 1} />)
}
