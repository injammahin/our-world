// Real 3D animals living in the garden, built and animated like the bunnies: cats, puppies, squirrels,
// hedgehogs, hens, ducks, pigeons, little birds, and some extra-cute friends — pandas, reindeer, foxes,
// lambs and piglets. Legs really walk (each in its own rhythm), cats sit and lie down and swish their
// tails, dogs wag, squirrels nibble, hens peck, ducks waddle, birds fly off when startled.
// Where every animal is comes from the shared garden clock, so everyone sees the same animal in the
// same place; taps and scares are shared too.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { heightAt, rng, wrapNear } from '../world/terrain'
import { live } from '../store'
import { sfx } from '../audio/ambience'
import { now, hash, stroll, onAnimal, animalEvent } from '../world/shared'
import { Bird, palette } from './Cockatiels'

const TILE = 140
const SEE = 48 // metres: further than this, an animal isn't drawn (they're tiny by then)
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const damp = THREE.MathUtils.damp, lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp

/* ------------------------------------------------------------------ shared shapes */
// a sphere whose poles point along the body (so coat stripes wrap around it like a real tabby's)
const SPH = (() => { const g = new THREE.SphereGeometry(1, 28, 18); g.rotateX(Math.PI / 2); return g })()
const BALL = new THREE.SphereGeometry(1, 14, 10)
// limbs: a rounded tube hanging down from its joint (0 .. -1), or reaching up
const LIMB = (() => { const g = new THREE.CapsuleGeometry(0.5, 1, 4, 10); g.translate(0, -1, 0); g.scale(1, 0.5, 1); return g })()
const UPL = (() => { const g = new THREE.CapsuleGeometry(0.5, 1, 4, 10); g.translate(0, 1, 0); g.scale(1, 0.5, 1); return g })()
const EAR = (() => { const g = new THREE.ConeGeometry(0.5, 1, 4, 1); g.translate(0, 0.5, 0); g.scale(1, 1, 0.35); return g })()
const FLOP = (() => { const g = new THREE.SphereGeometry(1, 12, 8); g.scale(0.45, 1, 0.16); g.translate(0, -0.8, 0); return g })()
const CONE = new THREE.ConeGeometry(1, 1, 10)
const SHADOW = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 32)
  g.addColorStop(0, 'rgba(20,14,8,0.5)'); g.addColorStop(0.6, 'rgba(20,14,8,0.2)'); g.addColorStop(1, 'rgba(20,14,8,0)')
  x.fillStyle = g; x.fillRect(0, 0, 64, 64)
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false })
})()
const FLAT = (() => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); return g })()

/** fur: a soft coat texture — speckled hairs, optional tabby stripes or patches */
function coatTex({ base, stripe, patches, spots, seed = 1 }) {
  const W = 128, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H
  const x = c.getContext('2d'), R = rng(seed)
  x.fillStyle = base; x.fillRect(0, 0, W, H)
  if (patches) for (const [col, n] of patches) for (let i = 0; i < n; i++) {
    x.fillStyle = col; x.beginPath(); x.ellipse(R() * W, R() * H, 14 + R() * 26, 20 + R() * 40, R() * 3, 0, Math.PI * 2); x.fill()
  }
  if (stripe) {
    x.strokeStyle = stripe; x.lineCap = 'round'; x.globalAlpha = 0.55
    for (let y = 8; y < H; y += 16 + R() * 12) {
      x.lineWidth = 2 + R() * 3.5; x.beginPath()
      for (let u = 0; u <= W; u += 8) x.lineTo(u, y + Math.sin(u * 0.08 + y) * 4 + (R() - 0.5) * 3)
      x.stroke()
    }
    x.globalAlpha = 1
  }
  if (spots) { x.fillStyle = spots; for (let i = 0; i < 26; i++) { x.beginPath(); x.arc(R() * W, R() * H, 2 + R() * 4, 0, Math.PI * 2); x.fill() } }
  // fine hairs: light and dark flecks make it read as fur, not plastic
  for (let i = 0; i < 2600; i++) {
    x.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.12)'
    x.fillRect(R() * W, R() * H, 1, 2 + R() * 3)
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}
const fur = (opt) => new THREE.MeshStandardMaterial({ map: coatTex(opt), roughness: 0.95, metalness: 0 })
const solid = (c, r = 0.8, e = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, emissive: c, emissiveIntensity: e })
const M = {
  nose: solid('#2a1c1c', 0.35), pinkNose: solid('#e48c96', 0.45), black: solid('#151212', 0.5), pupil: solid('#050404', 0.2),
  glint: new THREE.MeshBasicMaterial({ color: '#ffffff' }), innerEar: solid('#f0a9a9', 0.7), tongue: solid('#e8788a', 0.5),
  hoof: solid('#2b2420', 0.6), antler: solid('#c9b089', 0.8), red: solid('#d42a2a', 0.5, 0.25), redNose: solid('#ff2a2a', 0.3, 1.2),
  yellow: solid('#f2b632', 0.5), orange: solid('#f08a24', 0.55), comb: solid('#d8262e', 0.6, 0.1), bamboo: solid('#7fb84a', 0.6),
}
const irisM = Object.fromEntries(['#9bc23c', '#e0a526', '#6aa6d8', '#5a3a1e', '#1a1410'].map((c) => [c, solid(c, 0.25, 0.15)]))

/* ------------------------------------------------------------------ the four-legged animals */
// sizes in metres: hip = leg length, b = half-width / half-height / half-length of the body
const QUAD = {
  cat: { hip: 0.2, legR: 0.026, thigh: 1.5, b: [0.085, 0.085, 0.2], head: 0.066, headS: [1.05, 0.93, 0.95], muzzle: [0.034, 0.03, 0.026], snout: -0.022,
    ear: { type: 'pointy', h: 0.052, w: 0.04, x: 0.04, y: 0.045, z: -0.005, tilt: 0.28 }, eye: { x: 0.03, y: 0.014, z: 0.054, r: 0.016, slit: true },
    neck: { y: 0.08, z: 0.05 }, tail: { n: 9, seg: 0.036, r: 0.019, taper: 0.65, kind: 'cat' }, stride: 0.42, sound: 'meow', rests: ['sit', 'lie', 'stand'] },
  dog: { hip: 0.34, legR: 0.042, thigh: 1.45, b: [0.13, 0.14, 0.32], head: 0.095, headS: [1, 0.95, 1.05], muzzle: [0.05, 0.045, 0.1], snout: -0.035,
    ear: { type: 'flop', h: 0.1, w: 0.06, x: 0.078, y: 0.03, z: -0.01 }, eye: { x: 0.042, y: 0.03, z: 0.078, r: 0.014 },
    neck: { y: 0.13, z: 0.08 }, tail: { n: 7, seg: 0.055, r: 0.03, taper: 0.5, kind: 'dog' }, stride: 0.75, sound: 'bark', rests: ['sit', 'lie', 'sit'], tongue: true },
  squirrel: { hip: 0.062, legR: 0.013, thigh: 1.9, b: [0.045, 0.05, 0.085], head: 0.036, headS: [0.92, 0.95, 1.12], muzzle: [0.017, 0.016, 0.016], snout: -0.008,
    ear: { type: 'pointy', h: 0.022, w: 0.012, x: 0.02, y: 0.03, z: -0.01, tilt: 0.1 }, eye: { x: 0.022, y: 0.012, z: 0.022, r: 0.0085 },
    neck: { y: 0.04, z: 0.025 }, tail: { n: 11, seg: 0.03, r: 0.03, taper: 1, kind: 'squirrel' }, stride: 0.22, sound: 'squeak', rests: ['nibble'], bound: true },
  panda: { hip: 0.36, legR: 0.07, thigh: 1.35, b: [0.24, 0.21, 0.38], head: 0.18, headS: [1.08, 0.98, 0.95], muzzle: [0.07, 0.06, 0.06], snout: -0.05,
    ear: { type: 'round', h: 0.06, w: 0.06, x: 0.13, y: 0.12, z: -0.03 }, eye: { x: 0.062, y: 0.035, z: 0.14, r: 0.017, patch: true },
    neck: { y: 0.16, z: 0.08 }, tail: { n: 2, seg: 0.04, r: 0.045, taper: 0.8, kind: 'stub' }, stride: 0.6, sound: 'squeak', rests: ['eat', 'lie', 'eat'], waddle: 0.06 },
  reindeer: { hip: 0.72, legR: 0.038, thigh: 1.7, b: [0.18, 0.21, 0.48], head: 0.1, headS: [0.85, 0.9, 1.25], muzzle: [0.055, 0.06, 0.12], snout: -0.03,
    ear: { type: 'pointy', h: 0.08, w: 0.045, x: 0.07, y: 0.06, z: -0.06, tilt: 1.1 }, eye: { x: 0.06, y: 0.035, z: 0.06, r: 0.017 },
    neck: { y: 0.36, z: 0.28, long: 0.34 }, tail: { n: 2, seg: 0.05, r: 0.04, taper: 0.8, kind: 'stub' }, stride: 1.3, sound: 'squeak', rests: ['graze', 'stand', 'graze'], antlers: true, hooves: true },
  fox: { hip: 0.26, legR: 0.026, thigh: 1.5, b: [0.09, 0.1, 0.26], head: 0.075, headS: [1.05, 0.9, 1], muzzle: [0.035, 0.03, 0.085], snout: -0.025,
    ear: { type: 'pointy', h: 0.075, w: 0.05, x: 0.045, y: 0.05, z: -0.015, tilt: 0.18 }, eye: { x: 0.036, y: 0.022, z: 0.058, r: 0.014, slit: true },
    neck: { y: 0.1, z: 0.07 }, tail: { n: 9, seg: 0.05, r: 0.04, taper: 1, kind: 'fox' }, stride: 0.6, sound: 'squeak', rests: ['sit', 'lie', 'sit'], dark: true },
  lamb: { hip: 0.26, legR: 0.024, thigh: 1.3, b: [0.15, 0.15, 0.24], head: 0.07, headS: [0.9, 0.95, 1.15], muzzle: [0.04, 0.04, 0.05], snout: -0.02,
    ear: { type: 'side', h: 0.07, w: 0.035, x: 0.07, y: 0.02, z: -0.02 }, eye: { x: 0.04, y: 0.02, z: 0.05, r: 0.012 },
    neck: { y: 0.12, z: 0.06 }, tail: { n: 2, seg: 0.04, r: 0.03, taper: 0.8, kind: 'wag' }, stride: 0.45, sound: 'baa', rests: ['graze', 'lie', 'stand'], hooves: true, wool: true },
  piglet: { hip: 0.14, legR: 0.03, thigh: 1.3, b: [0.12, 0.12, 0.2], head: 0.085, headS: [1, 0.95, 1], muzzle: [0.045, 0.04, 0.04], snout: -0.02,
    ear: { type: 'flop', h: 0.05, w: 0.05, x: 0.05, y: 0.065, z: 0.01 }, eye: { x: 0.04, y: 0.03, z: 0.068, r: 0.011 },
    neck: { y: 0.06, z: 0.05 }, tail: { n: 5, seg: 0.016, r: 0.007, taper: 0.8, kind: 'curl' }, stride: 0.3, sound: 'oink', rests: ['graze', 'lie', 'stand'], hooves: true, pigNose: true, waddle: 0.05 },
}
// coats: how each one looks
const COATS = {
  cat: [
    { body: { base: '#d98a3a', stripe: '#a8561c' }, light: '#f6e6cf', iris: '#9bc23c', nose: 'pink' }, // ginger tabby
    { body: { base: '#8e8a85', stripe: '#4f4b47' }, light: '#e8e4de', iris: '#e0a526', nose: 'pink' }, // grey tabby
    { body: { base: '#1d1b1a' }, light: '#1d1b1a', iris: '#e0a526' }, // black
    { body: { base: '#f4f1ec' }, light: '#ffffff', iris: '#6aa6d8', nose: 'pink' }, // white
    { body: { base: '#1d1b1a' }, light: '#f7f4ef', iris: '#9bc23c', nose: 'pink', socks: true }, // tuxedo
    { body: { base: '#f4efe6', patches: [['#d8843a', 5], ['#2a2422', 4]] }, light: '#ffffff', iris: '#e0a526', nose: 'pink' }, // calico
    { body: { base: '#8a6a4a', stripe: '#3e2c1e' }, light: '#e7d6bd', iris: '#9bc23c', nose: 'pink' }, // brown tabby
    { body: { base: '#e9d8bf' }, light: '#f6ecdc', iris: '#6aa6d8', nose: 'pink', points: '#5a4030' }, // siamese
  ],
  dog: [
    { body: { base: '#d9a25a' }, light: '#f0cf98', iris: '#5a3a1e' }, // golden
    { body: { base: '#f4efe8', patches: [['#8a5a32', 5]] }, light: '#ffffff', iris: '#5a3a1e' }, // brown & white
    { body: { base: '#222020' }, light: '#c98a4a', iris: '#5a3a1e' }, // black & tan
    { body: { base: '#c9b49a' }, light: '#efe4d4', iris: '#1a1410' }, // cream
  ],
  squirrel: [{ body: { base: '#b5602a' }, light: '#f3e4cc', iris: '#1a1410' }, { body: { base: '#8a8580' }, light: '#efebe6', iris: '#1a1410' }],
  panda: [{ body: { base: '#f5f2ea' }, light: '#f5f2ea', iris: '#1a1410', limbs: '#161414' }],
  reindeer: [{ body: { base: '#7a5a3e', spots: 'rgba(60,40,25,0.4)' }, light: '#e9dcc8', iris: '#1a1410', limbs: '#4e3a28' }, { body: { base: '#8e6a4a' }, light: '#efe2cf', iris: '#1a1410', limbs: '#5a4430', redNose: true }],
  fox: [{ body: { base: '#e2742a' }, light: '#fbf3ea', iris: '#e0a526', limbs: '#2a1c16' }],
  lamb: [{ body: { base: '#f8f3e8', spots: 'rgba(230,220,200,0.6)' }, light: '#f2e3d0', iris: '#1a1410', limbs: '#efe2d2', face: '#f2e3d0' }],
  piglet: [{ body: { base: '#f6bcc0', spots: 'rgba(230,150,160,0.35)' }, light: '#f9cfd2', iris: '#1a1410', limbs: '#f6bcc0' }],
}
const coatCache = new Map()
function coatMats(kind, i) {
  const k = kind + i
  if (coatCache.has(k)) return coatCache.get(k)
  const c = COATS[kind][i % COATS[kind].length]
  const body = c.body.stripe || c.body.patches || c.body.spots ? fur({ ...c.body, seed: i * 7 + kind.length }) : fur({ base: c.body.base, seed: i + 3 })
  const light = fur({ base: c.light, seed: i + 11 })
  const out = {
    body, light, head: c.face ? fur({ base: c.face, seed: 5 }) : c.points ? fur({ base: c.body.base, seed: 9 }) : body,
    limbs: c.limbs ? fur({ base: c.limbs, seed: 21 }) : c.socks ? light : c.points ? fur({ base: c.points, seed: 22 }) : body,
    ears: c.points ? fur({ base: c.points, seed: 23 }) : kind === 'panda' ? fur({ base: '#161414', seed: 24 }) : kind === 'fox' ? fur({ base: '#2a1c16', seed: 25 }) : null,
    iris: irisM[c.iris] || irisM['#1a1410'], nose: c.redNose ? M.redNose : c.nose === 'pink' ? M.pinkNose : kind === 'piglet' ? solid('#e79aa2', 0.5) : M.nose,
    tailTip: kind === 'fox' ? fur({ base: '#fbf3ea', seed: 26 }) : null,
    muzzle: c.points ? fur({ base: c.points, seed: 27 }) : light,
  }
  coatCache.set(k, out)
  return out
}

function Leg({ q, m, side, front, refs, k }) {
  const u = q.hip * (front ? 0.5 : 0.48), l = q.hip * (front ? 0.5 : 0.52), r = q.legR
  const th = front ? 1.15 : q.thigh
  return (
    <group ref={(o) => (refs.current[k] = o)}>
      {!front && <mesh geometry={SPH} material={m.limbs === m.light ? m.body : m.limbs} position={[0, -u * 0.15, 0]} scale={[r * 1.5, u * 0.6, r * 2.3]} castShadow />}
      <mesh geometry={LIMB} material={m.limbs} scale={[r * 2 * th, u, r * 2 * th]} />
      <group ref={(o) => (refs.current[k + 'l'] = o)} position={[0, -u, 0]}>
        <mesh geometry={LIMB} material={m.limbs} scale={[r * 1.7, l, r * 1.7]} />
        {q.hooves
          ? <mesh geometry={BALL} material={M.hoof} position={[0, -l + r * 0.5, r * 0.2]} scale={[r * 1.05, r * 0.8, r * 1.2]} />
          : <mesh geometry={BALL} material={m.limbs} position={[0, -l + r * 0.6, r * 0.55]} scale={[r * 1.2, r * 0.75, r * 1.55]} />}
      </group>
    </group>
  )
}

/** antlers: a pair of branching velvet tines */
const ANTLER = (() => {
  const parts = []
  const tube = (pts, r) => parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 10, r, 6))
  tube([[0, 0, 0], [0.04, 0.12, -0.04], [0.1, 0.24, -0.08], [0.13, 0.36, -0.02], [0.1, 0.44, 0.06]], 0.014)
  tube([[0.04, 0.12, -0.04], [0.05, 0.16, 0.05], [0.04, 0.2, 0.1]], 0.01)
  tube([[0.1, 0.24, -0.08], [0.17, 0.28, -0.1], [0.22, 0.34, -0.08]], 0.009)
  tube([[0.13, 0.36, -0.02], [0.2, 0.42, 0.0]], 0.008)
  return mergeGeometries(parts)
})()

function Quad({ a }) {
  const { kind, coat, scale, id, home, still } = a
  const q = QUAD[kind], m = useMemo(() => coatMats(kind, coat), [kind, coat])
  const root = useRef(), body = useRef(), head = useRef(), legs = useRef({}), tail = useRef([]), eyes = useRef([]), ears = useRef([]), shadow = useRef(), jaw = useRef()
  const [bx, by, bz] = q.b, D = bz * 1.25
  const drive = useDrive(a, q)
  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(Math.max(dtRaw, 1e-4), 0.05), t = live.time
    const s = drive(camera, dt)
    const o = root.current
    if (!o || !s) return
    o.visible = s.visible
    if (!s.visible) return
    o.position.set(s.x, s.gy + s.y, s.z)
    o.rotation.y = s.yaw
    o.scale.setScalar(scale)
    // gait: walk (one leg after another) or run (diagonal pairs; squirrels bound)
    const run = clamp((s.speed - q.stride * 1.2) / (q.stride * 1.5), 0, 1)
    s.phase += (s.speed / (q.stride * scale)) * Math.PI * 2 * dt * (1 - 0.25 * run)
    const P = s.phase, amp = (0.42 + 0.35 * run) * clamp(s.speed * 4, 0, 1)
    const offs = q.bound ? { fl: 0, fr: 0.25, hl: Math.PI, hr: Math.PI + 0.25 }
      : run > 0.5 ? { fl: 0, hr: 0, fr: Math.PI, hl: Math.PI } : { hl: 0, fl: Math.PI / 2, hr: Math.PI, fr: Math.PI * 1.5 }
    // resting poses: sit, lie, graze, eat bamboo / nibble
    const rest = s.rest, R = (n) => (rest === n ? 1 : 0)
    s.sit = damp(s.sit, R('sit') + R('eat') + R('nibble'), 3, dt)
    s.lie = damp(s.lie, R('lie') + s.curl, 2.5, dt)
    s.graze = damp(s.graze, R('graze') + (s.peck ? 1 : 0), 3, dt)
    const sit = s.sit, lie = s.lie, upright = R('nibble') || R('eat') ? 1 : 0
    const pitch = -(0.55 + 0.6 * upright) * sit
    const bob = Math.abs(Math.sin(P * 2)) * 0.012 * q.hip * (1 + 2 * run) * clamp(s.speed * 4, 0, 1)
    const b = body.current
    if (b) {
      b.position.set(0, lerp(q.hip, q.hip * 0.35 + by * 0.1 * upright, sit) * (1 - lie) + lie * by * 0.75 + bob + s.hop * q.hip * 0.6, -D / 2)
      b.rotation.set(pitch, 0, (q.waddle || 0) * Math.sin(P) * clamp(s.speed * 4, 0, 1))
    }
    const L = legs.current
    for (const k of ['fl', 'fr', 'hl', 'hr']) {
      const up = L[k], lo = L[k + 'l']
      if (!up || !lo) continue
      const front = k[0] === 'f', ph = P + offs[k]
      let ux = -Math.sin(ph) * amp, lx = (front ? 1 : -1) * Math.max(0, Math.cos(ph)) * amp * 1.3
      if (front) { ux = lerp(ux, 0.55 + 0.6 * upright, sit); lx = lerp(lx, upright ? 1.6 : 0, sit) } // straight front legs when sitting; paws up when nibbling
      else { ux = lerp(ux, -0.5, sit); lx = lerp(lx, 2.1, sit) }
      ux = lerp(ux, front ? -1.45 : -1.25, lie); lx = lerp(lx, front ? 0.15 : 2.2, lie)
      if (front && s.graze > 0.01 && !q.bound) ux += 0.12 * s.graze
      up.rotation.x = ux; lo.rotation.x = lx
    }
    // head: looks at her when she's near and it's resting, grazes, pecks around; breathes
    const h = head.current
    if (h) {
      const me = live.me, near = me && Math.hypot(me.x - s.x, me.z - s.z) < 7 && s.speed < 0.1
      let ly = Math.sin(t * 0.35 + id) * 0.5 * (s.speed < 0.1 ? 1 : 0.2)
      if (near) ly = clamp(angle(Math.atan2(me.x - s.x, me.z - s.z) - s.yaw), -1.1, 1.1)
      s.look = damp(s.look, ly, 3, dt)
      h.rotation.y = s.look
      const nib = upright ? Math.max(0, Math.sin(t * 9)) * 0.12 : 0
      h.rotation.x = -pitch * 0.85 + s.graze * (q.neck.long ? 1.25 : 0.9) + lie * 0.15 + nib + Math.sin(P * 2) * 0.04 * clamp(s.speed * 4, 0, 1)
      if (jaw.current) jaw.current.rotation.x = s.graze > 0.5 ? Math.max(0, Math.sin(t * 6)) * 0.2 : 0
    }
    // blink, ears twitch
    const blink = (t * 0.31 + id * 0.17) % 1 < 0.04 ? 0.15 : 1
    eyes.current.forEach((e) => e && (e.scale.y = blink))
    const tw = (t * 0.2 + id * 0.3) % 1 < 0.05 ? Math.sin(t * 40) * 0.25 : 0
    ears.current.forEach((e, i) => e && (e.rotation.z = (i ? -1 : 1) * (q.ear.tilt || 0) + tw))
    // tail
    const T = tail.current, wagK = s.happy > 0 ? 1 : 0
    for (let i = 0; i < T.length; i++) {
      const g = T[i]
      if (!g) continue
      const kd = q.tail.kind
      let rx = 0, ry = 0
      if (kd === 'cat') { rx = i === 0 ? lerp(lerp(0.95, -0.7, sit + lie), 0.9, 0) : lerp(-0.07, 0, sit + lie); ry = Math.sin(t * 1.4 - i * 0.55) * (0.12 + 0.12 * (sit + lie)) + (sit + lie) * 0.22 }
      else if (kd === 'dog') { rx = i === 0 ? 0.55 - 0.6 * lie : 0.06; ry = Math.sin(t * (wagK ? 16 : 5) - i * 0.4) * (wagK ? 0.5 : 0.18) }
      else if (kd === 'fox') { rx = i === 0 ? lerp(-0.2, -0.9, sit + lie) : 0.05 - 0.02 * i; ry = Math.sin(t * 1.2 - i * 0.4) * 0.08 + (sit + lie) * 0.2 }
      else if (kd === 'squirrel') { rx = i === 0 ? 1.45 : i < 6 ? -0.3 : -0.22; ry = Math.sin(t * 3 - i * 0.6) * 0.05 * (1 + s.speed * 4) }
      else if (kd === 'curl') { rx = 0.4; ry = 0.9 }
      else if (kd === 'wag') { rx = -0.6; ry = Math.sin(t * 14) * 0.5 }
      else { rx = 0.4 }
      g.rotation.set(rx, ry, 0)
    }
    if (shadow.current) { shadow.current.scale.set(bx * 3, 1, bz * 2.6); shadow.current.material.opacity = 1 / (1 + s.y * 2) }
  })
  // the body is hinged at the hind hips (so it can sit back on them)
  const ty = by * 0.32, hy = ty + q.neck.y, hz = D + bz * 0.25 + q.neck.z
  const tailSegs = []
  for (let i = 0; i < q.tail.n; i++) tailSegs.push(i)
  const tr = (i) => q.tail.kind === 'squirrel' ? q.tail.r * (0.55 + Math.sin((i / q.tail.n) * Math.PI) * 0.9) : q.tail.kind === 'fox' ? q.tail.r * (0.5 + Math.sin(((i + 1) / q.tail.n) * Math.PI * 0.8) * 0.8) : q.tail.r * (1 - (i / q.tail.n) * q.tail.taper)
  const buildTail = (i) => i >= q.tail.n ? null : (
    <group ref={(o) => (tail.current[i] = o)} position={[0, 0, i ? -q.tail.seg : 0]}>
      <mesh geometry={SPH} material={i >= q.tail.n - 2 && m.tailTip ? m.tailTip : m.body} position={[0, 0, -q.tail.seg * 0.5]} scale={[tr(i), tr(i), q.tail.seg * 0.75]} castShadow={i === 0} />
      {buildTail(i + 1)}
    </group>
  )
  return (
    <group ref={root} visible={false}>
      <mesh ref={shadow} geometry={FLAT} material={SHADOW.clone()} position={[0, 0.02, 0]} renderOrder={1} />
      <group ref={body}>
        {/* torso: chest, belly and haunches */}
        <mesh geometry={SPH} material={m.body} position={[0, ty, D / 2]} scale={[bx, by, bz]} castShadow />
        <mesh geometry={SPH} material={m.body} position={[0, ty + by * 0.05, D * 0.92]} scale={[bx * 1.05, by * 1.02, bz * 0.48]} />
        <mesh geometry={SPH} material={m.light} position={[0, ty - by * 0.3, D * 0.9]} scale={[bx * 0.8, by * 0.72, bz * 0.42]} />
        <mesh geometry={SPH} material={m.light} position={[0, ty - by * 0.35, D / 2]} scale={[bx * 0.82, by * 0.7, bz * 0.85]} />
        {kind === 'panda' && <mesh geometry={SPH} material={m.limbs} position={[0, ty + by * 0.02, D * 0.88]} scale={[bx * 1.08, by * 1.06, bz * 0.3]} />}
        {q.wool && [[-1, 0.35], [1, 0.35], [0, 0.6], [-1, 0.7], [1, 0.7], [0, 0.2], [0, 0.9]].map(([sx, zz], i) => <mesh key={i} geometry={BALL} material={m.body} position={[sx * bx * 0.55, ty + by * (0.45 - (i % 2) * 0.15), D * zz]} scale={[bx * 0.6, by * 0.6, bz * 0.42]} />)}
        {/* legs */}
        {[['fl', 1, true], ['fr', -1, true], ['hl', 1, false], ['hr', -1, false]].map(([k, sd, front]) => (
          <group key={k} position={[sd * bx * 0.58, 0, front ? D : 0]}><Leg q={q} m={m} side={sd} front={front} refs={legs} k={k} /></group>
        ))}
        {/* neck and head */}
        {q.neck.long
          ? <mesh geometry={UPL} material={m.body} position={[0, ty + by * 0.2, D + bz * 0.15]} rotation={[0.75, 0, 0]} scale={[bx * 0.75, q.neck.long, bx * 0.85]} castShadow />
          : <mesh geometry={SPH} material={m.body} position={[0, ty + q.neck.y * 0.55, D + bz * 0.12 + q.neck.z * 0.5]} scale={[bx * 0.62, by * 0.62, bz * 0.38]} />}
        <group ref={head} position={[0, hy, hz]}>
          <mesh geometry={SPH} material={m.head} scale={[q.head * q.headS[0], q.head * q.headS[1], q.head * q.headS[2]]} castShadow />
          {/* cheeks and muzzle */}
          <group ref={jaw} position={[0, q.snout, q.head * 0.72]}>
            <mesh geometry={SPH} material={m.muzzle} position={[0, 0, q.muzzle[2] * 0.5]} scale={q.muzzle} />
            {q.pigNose
              ? <mesh material={m.nose} position={[0, 0.005, q.muzzle[2] * 1.4]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[q.muzzle[0] * 0.75, q.muzzle[0] * 0.8, 0.02, 14]} /></mesh>
              : <mesh geometry={BALL} material={m.nose} position={[0, q.muzzle[1] * 0.55, q.muzzle[2] * 1.38]} scale={[q.muzzle[0] * 0.38, q.muzzle[1] * 0.28, q.muzzle[0] * 0.25]} />}
            {q.tongue && <mesh geometry={BALL} material={M.tongue} position={[0, -q.muzzle[1] * 0.85, q.muzzle[2] * 1.1]} scale={[q.muzzle[0] * 0.35, q.muzzle[1] * 0.1, q.muzzle[2] * 0.35]} />}
            {kind === 'panda' && <mesh material={M.bamboo} position={[0.06, -0.03, 0.08]} rotation={[0, 0, 1.3]} visible={a.bamboo}><cylinderGeometry args={[0.012, 0.012, 0.3, 6]} /></mesh>}
          </group>
          {/* eyes: iris, pupil (a slit for cats and foxes), a sparkle */}
          {[1, -1].map((sd, i) => (
            <group key={sd} position={[sd * q.eye.x, q.eye.y, q.eye.z]} rotation={[0, sd * 0.45, 0]}>
              {q.eye.patch && <mesh geometry={BALL} material={M.black} position={[0, -0.004, -0.008]} rotation={[0, 0, sd * 0.6]} scale={[q.eye.r * 1.9, q.eye.r * 2.6, q.eye.r * 0.9]} />}
              <group ref={(o) => (eyes.current[i] = o)}>
                <mesh geometry={BALL} material={m.iris} scale={[q.eye.r, q.eye.r, q.eye.r * 0.6]} />
                <mesh geometry={BALL} material={M.pupil} position={[0, 0, q.eye.r * 0.45]} scale={q.eye.slit ? [q.eye.r * 0.28, q.eye.r * 0.85, q.eye.r * 0.2] : [q.eye.r * 0.62, q.eye.r * 0.62, q.eye.r * 0.25]} />
                <mesh geometry={BALL} material={M.glint} position={[q.eye.r * 0.3, q.eye.r * 0.35, q.eye.r * 0.62]} scale={q.eye.r * 0.22} />
              </group>
            </group>
          ))}
          {/* ears */}
          {[1, -1].map((sd, i) => (
            <group key={sd} ref={(o) => (ears.current[i] = o)} position={[sd * q.ear.x, q.ear.y, q.ear.z]}>
              {q.ear.type === 'pointy' && <>
                <mesh geometry={EAR} material={m.ears || m.head} scale={[q.ear.w, q.ear.h, q.ear.w]} />
                <mesh geometry={EAR} material={M.innerEar} position={[0, q.ear.h * 0.08, q.ear.w * 0.1]} scale={[q.ear.w * 0.6, q.ear.h * 0.75, q.ear.w * 0.5]} />
              </>}
              {q.ear.type === 'round' && <mesh geometry={BALL} material={m.ears || m.head} scale={[q.ear.w, q.ear.h, q.ear.w * 0.45]} />}
              {(q.ear.type === 'flop' || q.ear.type === 'side') && <mesh geometry={FLOP} material={m.ears || m.head} rotation={[0.15, 0, sd * (q.ear.type === 'side' ? 1.3 : 0.25)]} scale={[q.ear.w * 2, q.ear.h, q.ear.w * 2]} />}
            </group>
          ))}
          {q.antlers && [1, -1].map((sd) => <mesh key={sd} geometry={ANTLER} material={M.antler} position={[sd * 0.04, 0.07, -0.03]} scale={[sd * 1.05, 1.05, 1.05]} castShadow />)}
          {q.wool && <mesh geometry={BALL} material={m.body} position={[0, q.head * 0.75, -q.head * 0.15]} scale={[q.head * 0.75, q.head * 0.45, q.head * 0.6]} />}
        </group>
        {/* tail */}
        <group position={[0, ty + by * (q.tail.kind === 'squirrel' ? 0.1 : 0.45), -bz * 0.3]}>{buildTail(0)}</group>
      </group>
    </group>
  )
}

/* ------------------------------------------------------------------ hedgehog: a spiky little ball on tiny feet */
const SPIKES = (() => {
  const parts = [], R = rng(77)
  for (let i = 0; i < 150; i++) {
    const u = R(), v = R() * 0.8
    const th = u * Math.PI * 2, ph = Math.acos(1 - v) // upper part of the dome
    const n = new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th))
    if (n.z > 0.75 && n.y < 0.6) continue // leave the face clear
    const g = new THREE.ConeGeometry(0.06, 0.42, 4); g.translate(0, 0.21, 0)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.clone().add(new THREE.Vector3(0, 0, -0.5)).normalize()))
    g.translate(n.x * 0.9, n.y * 0.9, n.z * 0.9)
    parts.push(g)
  }
  return mergeGeometries(parts)
})()
const HEDGE = { spike: solid('#6b5440', 0.8), tip: solid('#d9c8b0', 0.8), face: fur({ base: '#c9a885', seed: 31 }) }
function Hedgehog({ a }) {
  const root = useRef(), feet = useRef([]), face = useRef(), ball = useRef()
  const drive = useDrive(a, { stride: 0.06, hip: 0.03, sound: 'squeak', rests: ['stand'] })
  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(Math.max(dtRaw, 1e-4), 0.05), s = drive(camera, dt), o = root.current
    if (!o || !s) return
    o.visible = s.visible
    if (!s.visible) return
    o.position.set(s.x, s.gy, s.z); o.rotation.y = s.yaw; o.scale.setScalar(a.scale)
    s.phase += s.speed * 60 * dt
    s.curlK = damp(s.curlK || 0, s.curl, 6, dt) // tapped: rolls into a spiky ball
    feet.current.forEach((f, i) => f && (f.position.y = 0.012 + Math.max(0, Math.sin(s.phase + i * Math.PI / 2)) * 0.012 * (1 - s.curlK)))
    if (face.current) { face.current.scale.setScalar(1 - s.curlK * 0.9); face.current.rotation.x = Math.sin(live.time * 3) * 0.08 * (s.speed < 0.05 ? 1 : 0) }
    if (ball.current) { ball.current.scale.set(0.11, 0.08 + s.curlK * 0.03, 0.13 - s.curlK * 0.02); ball.current.position.y = 0.045 + s.curlK * 0.02 }
  })
  return (
    <group ref={root} visible={false}>
      <group ref={ball}>
        <mesh geometry={SPIKES} material={HEDGE.spike} castShadow />
        <mesh geometry={BALL} material={HEDGE.spike} scale={0.92} />
      </group>
      <group ref={face} position={[0, 0.04, 0.1]}>
        <mesh geometry={SPH} material={HEDGE.face} scale={[0.045, 0.04, 0.05]} />
        <mesh material={HEDGE.face} position={[0, -0.005, 0.05]} rotation={[Math.PI / 2, 0, 0]}><coneGeometry args={[0.022, 0.05, 10]} /></mesh>
        <mesh geometry={BALL} material={M.nose} position={[0, -0.005, 0.077]} scale={0.009} />
        {[1, -1].map((sd) => <mesh key={sd} geometry={BALL} material={M.pupil} position={[sd * 0.022, 0.014, 0.035]} scale={0.0065} />)}
        {[1, -1].map((sd) => <mesh key={'e' + sd} geometry={BALL} material={HEDGE.face} position={[sd * 0.03, 0.035, 0.0]} scale={[0.012, 0.012, 0.006]} />)}
      </group>
      {[[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sz], i) => <mesh key={i} ref={(o) => (feet.current[i] = o)} geometry={BALL} material={HEDGE.face} position={[sx * 0.05, 0.012, sz * 0.06]} scale={[0.014, 0.012, 0.02]} />)}
    </group>
  )
}

/* ------------------------------------------------------------------ hens and ducks */
const FOWL = {
  hen: [
    { body: fur({ base: '#a8642e', spots: 'rgba(70,35,15,0.45)', seed: 41 }), dark: solid('#4a2a14', 0.7), head: fur({ base: '#b8743a', seed: 42 }), bill: M.yellow, legs: M.yellow },
    { body: fur({ base: '#f4f0e6', seed: 43 }), dark: solid('#d8d0c0', 0.7), head: fur({ base: '#f4f0e6', seed: 44 }), bill: M.yellow, legs: M.yellow },
    { body: fur({ base: '#2a2624', spots: 'rgba(80,110,90,0.35)', seed: 45 }), dark: solid('#14181a', 0.5), head: fur({ base: '#2a2624', seed: 46 }), bill: solid('#4a4440', 0.5), legs: solid('#4a4440', 0.6) },
  ],
  duck: [
    { body: fur({ base: '#9a9590', spots: 'rgba(60,55,50,0.3)', seed: 51 }), dark: solid('#1a1a1a', 0.5), head: solid('#1f6b3a', 0.35, 0.05), chest: fur({ base: '#6a3e24', seed: 52 }), bill: solid('#e8c13a', 0.5), legs: M.orange, ring: true },
    { body: fur({ base: '#fbfaf6', seed: 53 }), dark: solid('#efece4', 0.6), head: fur({ base: '#fbfaf6', seed: 54 }), bill: M.orange, legs: M.orange },
    { body: fur({ base: '#8a6a48', spots: 'rgba(50,35,20,0.5)', seed: 55 }), dark: solid('#4a3420', 0.6), head: fur({ base: '#8a6a48', seed: 56 }), bill: solid('#c8902a', 0.5), legs: M.orange },
  ],
}
const LATHE = (() => {
  const prof = [[0, -1], [0.45, -0.85], [0.8, -0.45], [0.95, 0], [0.85, 0.4], [0.55, 0.75], [0, 0.95]].map(([r, y]) => new THREE.Vector2(r, y))
  const g = new THREE.LatheGeometry(prof, 22); g.rotateX(Math.PI / 2); return g
})()
const WINGF = (() => { const g = new THREE.SphereGeometry(1, 12, 8); g.scale(0.25, 0.6, 1); g.translate(0, 0, -0.4); return g })()
function Fowl({ a }) {
  const duck = a.kind === 'duck', c = FOWL[a.kind][a.coat % FOWL[a.kind].length]
  const root = useRef(), body = useRef(), head = useRef(), legs = useRef([]), wings = useRef([])
  const drive = useDrive(a, { stride: duck ? 0.2 : 0.22, hip: 0.1, sound: duck ? 'quack' : 'cluck', rests: ['stand'], pecks: true })
  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(Math.max(dtRaw, 1e-4), 0.05), s = drive(camera, dt), o = root.current, t = live.time
    if (!o || !s) return
    o.visible = s.visible
    if (!s.visible) return
    o.position.set(s.x, s.gy + s.y, s.z); o.rotation.y = s.yaw; o.scale.setScalar(a.scale)
    const mv = clamp(s.speed * 5, 0, 1)
    s.phase += s.speed / 0.13 * Math.PI * dt
    const fl = s.flying ? 1 : 0
    legs.current.forEach((l, i) => l && (l.rotation.x = lerp(Math.sin(s.phase + i * Math.PI) * 0.55 * mv, 1.2, fl)))
    if (body.current) body.current.rotation.z = duck ? Math.sin(s.phase) * 0.12 * mv : 0 // the waddle
    if (body.current) body.current.position.y = 0.14 + Math.abs(Math.sin(s.phase)) * 0.008 * mv
    const h = head.current
    if (h) {
      // hens thrust the head forward and back with each step, and peck; ducks dabble
      const thrust = duck ? 0 : Math.sin(s.phase * 2) * 0.018 * mv
      s.peckK = damp(s.peckK || 0, s.peck ? (Math.sin(t * 7) > 0 ? 1 : 0.4) : 0, 12, dt)
      h.position.z = (duck ? 0.11 : 0.1) + thrust + s.peckK * 0.03
      h.position.y = (duck ? 0.12 : 0.15) - s.peckK * 0.13
      h.rotation.x = s.peckK * 1.0
      h.rotation.y = s.speed < 0.05 && !s.peck ? Math.sin(t * 0.9 + a.id) * 0.6 : 0
    }
    wings.current.forEach((w, i) => w && (w.rotation.z = (i ? -1 : 1) * (fl ? 0.3 + Math.sin(t * 22) * 0.9 : s.hop > 0.05 ? 0.6 : 0)))
  })
  return (
    <group ref={root} visible={false}>
      <mesh geometry={FLAT} material={SHADOW} position={[0, 0.02, 0]} scale={[0.25, 1, 0.32]} renderOrder={1} />
      <group ref={body} position={[0, 0.14, 0]}>
        <mesh geometry={LATHE} material={c.body} scale={duck ? [0.1, 0.085, 0.16] : [0.1, 0.11, 0.14]} castShadow />
        {c.chest && <mesh geometry={SPH} material={c.chest} position={[0, 0.01, 0.08]} scale={[0.075, 0.07, 0.06]} />}
        {/* tail: a perky fan on a hen, a little curl on a duck */}
        {duck ? <mesh geometry={SPH} material={c.dark} position={[0, 0.04, -0.15]} rotation={[-0.6, 0, 0]} scale={[0.03, 0.015, 0.04]} />
          : [-0.4, -0.15, 0.15, 0.4].map((r, i) => <mesh key={i} geometry={SPH} material={c.dark} position={[r * 0.04, 0.1, -0.12]} rotation={[-1.1, r, 0]} scale={[0.02, 0.012, 0.08]} />)}
        {[1, -1].map((sd, i) => <group key={sd} ref={(o) => (wings.current[i] = o)} position={[sd * 0.085, 0.02, 0.03]}><mesh geometry={WINGF} material={c.dark} scale={[0.05 * sd, 0.07, 0.12]} /></group>)}
      </group>
      <group ref={head} position={[0, 0.15, 0.1]}>
        <mesh geometry={SPH} material={c.head} position={[0, -0.05, -0.01]} scale={[0.035, 0.06, 0.035]} />
        <mesh geometry={SPH} material={c.head} position={[0, 0.03, 0]} scale={[0.04, 0.042, 0.048]} />
        {c.ring && <mesh material={M.glint} position={[0, -0.02, -0.005]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.034, 0.005, 6, 16]} /></mesh>}
        {duck ? <mesh geometry={SPH} material={c.bill} position={[0, 0.02, 0.06]} scale={[0.02, 0.008, 0.035]} />
          : <mesh material={c.bill} position={[0, 0.025, 0.055]} rotation={[Math.PI / 2 - 0.2, 0, 0]}><coneGeometry args={[0.011, 0.03, 8]} /></mesh>}
        {!duck && <>{[0, 1, 2].map((i) => <mesh key={i} geometry={BALL} material={M.comb} position={[0, 0.075, 0.025 - i * 0.017]} scale={[0.006, 0.014 - i * 0.002, 0.009]} />)}
          <mesh geometry={BALL} material={M.comb} position={[0, 0.0, 0.05]} scale={[0.007, 0.014, 0.008]} /></>}
        {[1, -1].map((sd) => <group key={sd} position={[sd * 0.033, 0.04, 0.02]}><mesh geometry={BALL} material={M.pupil} scale={0.0065} /><mesh geometry={BALL} material={M.glint} position={[sd * 0.002, 0.002, 0.004]} scale={0.002} /></group>)}
      </group>
      {[1, -1].map((sd, i) => (
        <group key={sd} ref={(o) => (legs.current[i] = o)} position={[sd * 0.035, 0.1, 0]}>
          <mesh material={c.legs} position={[0, -0.05, 0]}><cylinderGeometry args={[0.005, 0.005, 0.1, 5]} /></mesh>
          {duck ? <mesh geometry={SPH} material={c.legs} position={[0, -0.098, 0.02]} scale={[0.022, 0.003, 0.025]} />
            : [-0.5, 0, 0.5].map((r) => <mesh key={r} material={c.legs} position={[Math.sin(r) * 0.012, -0.098, Math.cos(r) * 0.012]} rotation={[Math.PI / 2, 0, -r]}><cylinderGeometry args={[0.003, 0.003, 0.028, 4]} /></mesh>)}
        </group>
      ))}
    </group>
  )
}

/* ------------------------------------------------------------------ little birds and pigeons (the aviary's bird, hopping on the ground) */
const SMALL = {
  bird: [palette({ body: '#8d9197', dark: '#6c7075', face: '#dcdde0', cheek: '#e8a874', white: '#f4f2ee', beak: '#2b2a2a', crest: '#8d9197', scale: 1.15, crestK: 0, beakK: 0.8, call: 'sparrow', flap: 22 }),
    palette({ body: '#9a6a3e', dark: '#5e3e22', face: '#e8d2b4', cheek: '#c8461e', white: '#f3e6d0', beak: '#3a2a20', crest: '#9a6a3e', scale: 1.1, crestK: 0, beakK: 0.75, call: 'sparrow', flap: 22 }),
    palette({ body: '#3b6fb8', dark: '#244a80', face: '#f0e6c8', cheek: '#e88a3a', white: '#f6f0e0', beak: '#2b2a2a', crest: '#3b6fb8', scale: 1.05, crestK: 0, beakK: 0.75, call: 'sparrow', flap: 22 })],
  pigeon: [palette({ body: '#8a8e99', dark: '#5b5f6b', face: '#7c8090', cheek: '#6a9a8a', white: '#b8bcc6', beak: '#3a3438', crest: '#8a8e99', scale: 2.1, crestK: 0, beakK: 0.8, call: 'sparrow', flap: 14 })],
  parrot: [palette({ body: '#2fa84a', dark: '#1d7a34', face: '#f2d23a', cheek: '#e8402c', white: '#3a8ad8', beak: '#2a2a2a', crest: '#2fa84a', scale: 2.4, crestK: 0, beakK: 1.4, call: 'cockatoo', flap: 12 }),
    palette({ body: '#f4b9bd', dark: '#f6e9e7', face: '#f7c6c4', cheek: '#f4b9bd', white: '#fbf3f1', beak: '#d9cfc8', crest: '#e8402c', scale: 2.2, crestK: 1.9, beakK: 1.3, call: 'cockatoo', flap: 12 })],
}
function SmallBird({ a }) {
  const sp = SMALL[a.kind][a.coat % SMALL[a.kind].length]
  const root = useRef(), tilt = useRef(), wings = useRef([])
  const drive = useDrive(a, { stride: 0.1, hip: 0.05, sound: sp.call, rests: ['stand'], pecks: true, hops: true })
  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(Math.max(dtRaw, 1e-4), 0.05), s = drive(camera, dt), o = root.current, t = live.time
    if (!o || !s) return
    o.visible = s.visible
    if (!s.visible) return
    // little birds hop rather than walk
    const hopY = s.speed > 0.02 && !s.flying ? Math.abs(Math.sin(t * 14)) * 0.035 : 0
    o.position.set(s.x, s.gy + s.y + hopY + 0.07 * sp.scale * a.scale, s.z); o.rotation.y = s.yaw; o.scale.setScalar(sp.scale * a.scale)
    s.peckK = damp(s.peckK || 0, s.peck ? (Math.sin(t * 9) > 0 ? 1 : 0.3) : 0, 14, dt)
    if (tilt.current) tilt.current.rotation.x = s.flying ? 0 : -0.75 + s.peckK * 0.95 // perched upright, tail down; tips forward to peck
    wings.current.forEach((w, i) => { if (!w) return; const k = i ? -1 : 1; if (s.flying) w.rotation.set(0, 0, k * Math.sin(t * sp.flap * 1.6) * 0.9); else w.rotation.set(0.1, k * 1.45, 0) }) // folded along the back
  })
  return <group ref={root} visible={false}><group ref={tilt}><Bird wings={wings} sp={sp} perched /></group></group>
}

/* ------------------------------------------------------------------ the shared behaviour: where it is, what it's doing */
const SPEC = {
  cat: { speed: 0.55, range: 7, shy: false }, dog: { speed: 0.9, range: 9 }, squirrel: { speed: 0.8, range: 6, shy: true }, hedgehog: { speed: 0.22, range: 3 },
  panda: { speed: 0.45, range: 5 }, reindeer: { speed: 0.9, range: 10, shy: true }, fox: { speed: 0.75, range: 8, shy: true }, lamb: { speed: 0.45, range: 5 }, piglet: { speed: 0.5, range: 5 },
  hen: { speed: 0.35, range: 4 }, duck: { speed: 0.32, range: 4 }, bird: { speed: 0.3, range: 3, flies: true, shy: true }, pigeon: { speed: 0.4, range: 4, flies: true }, parrot: { speed: 0.25, range: 3, flies: true },
}
function useDrive(a, q) {
  const S = SPEC[a.kind], key = 'z' + a.id
  const st = useMemo(() => ({ ev: null, base: {}, x: 0, z: 0, yaw: hash(a.id, 7) * 6.28, speed: 0, phase: 0, sit: 0, lie: 0, graze: 0, look: 0, hop: 0, curl: 0, happy: 0, y: 0, gy: 0, rest: 'stand', init: false }), [a.id])
  const period = 7 + hash(a.id, 4) * 6
  useEffect(() => onAnimal((ev) => {
    if (ev.a !== key) return
    const cur = st.ev
    if (cur && ev.T0 - cur.T0 < (cur.kind === 'fly' ? 20 : 4)) return
    st.ev = ev
    if (Math.hypot(st.x - (live.me?.x ?? 0), st.z - (live.me?.z ?? 0)) < 30) { sfx[q.sound]?.(0); if (ev.kind === 'fly') sfx.flutter?.(1) }
  }), [key])
  const react = (tapped) => {
    if (st.ev && now() - st.ev.T0 < (st.ev.kind === 'fly' ? 20 : 4)) return
    const me = live.me
    let dx = st.x - (me?.x ?? st.x + 1), dz = st.z - (me?.z ?? st.z)
    const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L
    const kind = S.flies ? 'fly' : a.kind === 'hedgehog' ? 'curl' : tapped && !S.shy ? 'hop' : 'run'
    animalEvent({ a: key, kind, dx, dz })
  }
  useMemo(() => { live.birds[a.id] = { pos: new THREE.Vector3(), r: Math.max(0.18, (q.hip || 0.1) * 1.4 * a.scale), tap: () => react(true) } }, [a.id])
  return (camera, dt) => {
    if (a.preview) { // the ?zoo showcase: a fixed spot, a chosen gait or pose
      const pv = a.preview
      Object.assign(st, { x: a.home[0], z: a.home[1], gy: 0, y: pv.y || 0, visible: true, speed: pv.speed || 0, rest: pv.rest || 'stand', yaw: pv.yaw ?? 1.2, peck: !!pv.peck, flying: !!pv.fly, curl: pv.curl ? 1 : 0, happy: pv.happy ? 1 : 0 })
      return st
    }
    const T = now(), cx = camera.position.x, cz = camera.position.z
    const hx = wrapNear(a.home[0], cx, TILE), hz = wrapNear(a.home[1], cz, TILE)
    const b = st.base
    if (a.still) { b.x = hx; b.z = hz; b.yaw = hash(a.id, 7) * Math.PI * 2; b.moving = 0; b.tin = 99; b.dur = 0; b.k = 0 }
    else stroll(a.id, hx, hz, S.range, S.speed, period, T, 0.4, b)
    let x = b.x, z = b.z, yaw = b.yaw, y = 0, speed = b.moving ? S.speed : 0, hidden = false, flying = false
    st.hop = 0; st.curl = 0; st.happy = Math.max(0, st.happy - dt)
    const ev = st.ev
    if (ev) {
      const e = T - ev.T0
      if (ev.kind === 'hop') { if (e < 0.6) { st.hop = Math.sin(clamp(e / 0.6, 0, 1) * Math.PI) * 0.5; st.happy = 3 } else if (e < 4) st.happy = 1; else st.ev = null }
      else if (ev.kind === 'curl') { if (e < 5) st.curl = 1; else st.ev = null }
      else if (ev.kind === 'run') {
        const run = S.speed * 3 * 1.6
        if (e < 1.6) { const d = S.speed * 3 * Math.max(0, e); x += ev.dx * d; z += ev.dz * d; yaw = Math.atan2(ev.dx, ev.dz); speed = S.speed * 3 }
        else if (e < 5) { const d = run * (1 - (e - 1.6) / 3.4); x += ev.dx * d; z += ev.dz * d; yaw = Math.atan2(-ev.dx, -ev.dz); speed = S.speed }
        else st.ev = null
      } else if (ev.kind === 'fly') {
        const away = 8 + hash(a.id, Math.floor(ev.T0)) * 10
        if (e < 3.2) { const k = Math.max(0, e), d = 4 * k + 2.5 * k * k; x += ev.dx * d; z += ev.dz * d; y = 1.5 * k + 1.25 * k * k; yaw = Math.atan2(ev.dx, ev.dz); speed = 4 + k * 5; flying = true }
        else if (e < 3.2 + away) hidden = true
        else st.ev = null
      } else st.ev = null
    }
    const d2 = (x - cx) ** 2 + (z - cz) ** 2
    st.visible = d2 < SEE * SEE && !hidden
    // smooth: the plan's corners become gentle turns, and speed eases in and out
    if (!st.init) { st.x = x; st.z = z; st.init = true }
    st.x = x; st.z = z
    let dy = angle(yaw - st.yaw)
    st.yaw += dy * Math.min(1, dt * (speed > 1 ? 8 : 4))
    st.speed = damp(st.speed, speed, 6, dt)
    st.y = y; st.flying = flying
    if (!st.visible) return st
    st.gy = heightAt(x, z)
    // what it does while resting: its own habit for this stretch of time
    const resting = !b.moving && !st.ev && b.tin > b.dur + 0.8
    const rs = q.rests || ['stand']
    st.rest = a.still ? (a.still === true ? rs[0] : a.still) : resting ? rs[Math.floor(hash(a.id, b.k, 9) * rs.length)] : 'stand'
    st.peck = q.pecks && resting && hash(a.id, b.k, 6) < 0.6
    // startled when someone hurries close
    const me = live.me
    if (me && !st.ev && !a.still && me.speed > 0.4 && Math.hypot(x - me.x, z - me.z) < (S.flies ? 2.2 : S.shy ? 2.5 : 0.9)) react(false)
    live.birds[a.id].pos.set(x, st.gy + y + (q.hip || 0.1) * a.scale, z)
    return st
  }
}

/* ------------------------------------------------------------------ who lives where */
// how many of each kind live in every 140 m stretch of the garden
const POP = { cat: 10, dog: 3, squirrel: 3, hedgehog: 2, panda: 2, reindeer: 2, fox: 2, lamb: 3, piglet: 2, hen: 3, duck: 3, bird: 5, pigeon: 2, parrot: 2 }
const FLOCK = { hen: 2, duck: 3, bird: 3, pigeon: 2, lamb: 2 }
const VIEW = { hen: Fowl, duck: Fowl, bird: SmallBird, pigeon: SmallBird, parrot: SmallBird, hedgehog: Hedgehog }

export default function Animals3D({ density = 1 }) {
  const herd = useMemo(() => {
    const R = rng(4243), out = []
    let id = 100
    for (const [kind, n] of Object.entries(POP)) {
      const coats = (COATS[kind] || FOWL[kind] || SMALL[kind] || [0]).length
      for (let j = 0; j < Math.max(1, Math.round(n * density)); j++) {
        const x = (R() - 0.5) * TILE, z = (R() - 0.5) * TILE, coat = Math.floor(R() * coats)
        // some cats just sit or lie in the flowers all day
        const still = kind === 'cat' && R() < 0.35 ? (R() < 0.5 ? 'sit' : 'lie') : false
        const sc = 0.9 + R() * 0.22
        out.push({ kind, coat, home: [x, z], id: id++, scale: sc, still, bamboo: kind === 'panda' })
        for (let f = 1; f < (FLOCK[kind] || 1); f++) out.push({ kind, coat: (coat + f) % coats, home: [x + (R() - 0.5) * 3, z + (R() - 0.5) * 3], id: id++, scale: sc * (0.8 + R() * 0.25), still: false })
      }
    }
    // a few friends start close to where she comes in
    const firsts = ['cat', 'panda', 'dog', 'lamb', 'fox', 'cat', 'piglet', 'reindeer', 'hen', 'duck']
    firsts.forEach((k, i) => { const a = out.find((x) => x.kind === k && !x.placed); if (a) { a.placed = true; a.home = [Math.cos(i * 1.3) * (6 + i * 1.4), 30 + Math.sin(i * 1.3) * (6 + i * 1.4)] } })
    if (typeof window !== 'undefined') window.__herd = out
    return out
  }, [density])
  return herd.map((a) => { const V = VIEW[a.kind] || Quad; return <V key={a.id} a={a} /> })
}

/* ------------------------------------------------------------------ gulls and kites gliding high over the garden */
const GULL = [palette({ body: '#f4f4f2', dark: '#8a9098', face: '#ffffff', cheek: '#ffffff', white: '#2a2a2a', beak: '#f2b632', crest: '#ffffff', scale: 7, crestK: 0, beakK: 1.2, call: 'sparrow', flap: 6 }),
  palette({ body: '#8a5a32', dark: '#5a3a20', face: '#c8a07a', cheek: '#a87a4a', white: '#2a1a10', beak: '#3a2a20', crest: '#8a5a32', scale: 8, crestK: 0, beakK: 1.1, call: 'sparrow', flap: 5 })]
function Glider({ seed }) {
  const ref = useRef(), wings = useRef([])
  const { camera } = useThree()
  const sp = GULL[seed % GULL.length]
  const st = useMemo(() => { const R = rng(seed * 31 + 7); return { cx: (R() - 0.5) * 200, cz: (R() - 0.5) * 200, r: 14 + R() * 22, y: 14 + R() * 18, a0: R() * 6.28, w: (0.12 + R() * 0.1) * (R() < 0.5 ? 1 : -1), bob: R() * 6 } }, [seed])
  useFrame(() => {
    const o = ref.current, t = live.time
    if (!o) return
    const T = now(), a = st.a0 + st.w * T
    const cx = wrapNear(st.cx, camera.position.x, 200), cz = wrapNear(st.cz, camera.position.z, 200)
    const x = cx + Math.cos(a) * st.r, z = cz + Math.sin(a) * st.r
    o.position.set(x, heightAt(x, z) + st.y + Math.sin(T * 0.4 + st.bob) * 1.5, z)
    // fly along the circle, banking into the turn; flap a few beats, then glide
    const dirx = -Math.sin(a) * Math.sign(st.w), dirz = Math.cos(a) * Math.sign(st.w)
    o.rotation.set(0, Math.atan2(dirx, dirz), -Math.sign(st.w) * 0.35)
    const flapping = Math.sin(T * 0.5 + st.bob) > 0.4
    wings.current.forEach((w, i) => w && (w.rotation.z = (i ? -1 : 1) * (flapping ? Math.sin(t * sp.flap) * 0.6 : 0.08)))
  })
  return <group ref={ref}><group scale={sp.scale}><Bird wings={wings} sp={sp} /></group></group>
}
export function Gliders({ count = 10 }) {
  return Array.from({ length: count }, (_, i) => <Glider key={i} seed={i} />)
}

/* ------------------------------------------------------------------ ?zoo: every animal lined up, walking, running and resting */
export function ZooPreview() {
  const kinds = Object.keys(SPEC), list = []
  let id = 5000
  kinds.forEach((kind, row) => {
    const rests = QUAD[kind]?.rests || (SPEC[kind].flies || kind === 'hen' || kind === 'duck' ? ['peck'] : kind === 'hedgehog' ? ['curl'] : ['stand'])
    const modes = [{ speed: 0 }, { speed: SPEC[kind].speed }, { speed: SPEC[kind].speed * 3 }, ...rests.map((r) => (r === 'peck' ? { peck: true } : r === 'curl' ? { curl: true } : { rest: r }))]
    if (SPEC[kind].flies) modes.push({ fly: true, y: 0.5, speed: 3 })
    modes.slice(0, 6).forEach((pv, col) => list.push({ kind, coat: col % 3, home: [col * 1.6, row * 1.4], id: id++, scale: 1, preview: pv, bamboo: kind === 'panda' }))
  })
  return list.map((a) => { const V = VIEW[a.kind] || Quad; return <V key={a.id} a={a} /> })
}
