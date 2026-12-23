// Real animals from real photos (Wikimedia Commons, freely licensed: see public/zoo/CREDITS.md).
// Each animal is a cut-out photo standing in the garden. It shows its side when you see it from the
// side (turned the right way), its face when it looks at you, casts a soft shadow, wanders, pecks,
// hops, and reacts when you tap it or come close. Birds take off and fly away.
// Animals live all over the infinite garden: every 140 m tile has its own residents.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { heightAt, rng, wrapNear } from '../world/terrain'
import { live } from '../store'
import { sfx } from '../audio/ambience'
import { ZOO, SPECIES, POP } from './zoo'
import { now, hash, stroll, onAnimal, animalEvent } from '../world/shared'

const TILE = 140
const LIGHT = new THREE.Color('#fff0dc') // the same warm afternoon light the flowers get
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const PLANE = (() => { const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0); return g })()
const SHADOW = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 32)
  g.addColorStop(0, 'rgba(20,14,8,0.55)'); g.addColorStop(0.6, 'rgba(20,14,8,0.22)'); g.addColorStop(1, 'rgba(20,14,8,0)')
  x.fillStyle = g; x.fillRect(0, 0, 64, 64)
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false })
})()
const FLAT = (() => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); return g })()

function photoMaterial(tex) {
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8
  const m = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false, color: LIGHT, fog: true })
  return m
}

/** one animal: where it is comes from the shared garden clock, so everyone sees it in the same place */
function Animal({ sp, home, mats, id }) {
  const card = useRef(), shadow = useRef(), grp = useRef()
  const { camera } = useThree()
  const key = 'z' + id
  const st = useMemo(() => ({ view: '', flip: 1, ev: null, base: {}, heard: 0 }), [])
  const S = SPECIES[sp.kind]
  const period = 7 + hash(id, 4) * 6
  // a tap or a scare, from me or anyone else: everyone sees the same reaction
  useEffect(() => onAnimal((ev) => {
    if (ev.a !== key) return
    const cur = st.ev
    if (cur && ev.T0 - cur.T0 < (cur.kind === 'fly' ? 20 : 4)) return // already reacting
    st.ev = ev
    const d = Math.hypot(st.x - camera.position.x, st.z - camera.position.z)
    if (d < 30) { sfx[S.sound]?.(0); if (ev.kind === 'fly') sfx.flutter?.(S.big ? 1.4 : 1) }
  }), [key])
  const react = (tapped) => {
    const me = live.me
    if (st.ev && now() - st.ev.T0 < (st.ev.kind === 'fly' ? 20 : 4)) return
    let dx = st.x - (me?.x ?? camera.position.x), dz = st.z - (me?.z ?? camera.position.z)
    const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L
    const kind = S.flies ? 'fly' : tapped && mats.fan ? 'fan' : sp.still ? 'hop' : !tapped || S.shy ? 'run' : 'hop'
    animalEvent({ a: key, kind, dx, dz })
  }
  useMemo(() => {
    live.birds[id] = { pos: new THREE.Vector3(), r: sp.h * 0.45, tap: () => react(true) }
    return () => { live.birds[id] = null }
  }, [id, sp.h])
  useFrame(() => {
    const g = grp.current
    if (!g) return
    const T = now(), t = live.time
    // the garden repeats every 140 m: this animal lives on the copy of its tile nearest to her
    const cx = camera.position.x, cz = camera.position.z
    const hx = wrapNear(home[0], cx, TILE), hz = wrapNear(home[1], cz, TILE)
    const b = st.base
    if (sp.still) { b.x = hx; b.z = hz; b.yaw = hash(id, 7) * Math.PI * 2; b.moving = 0; b.tin = T; b.dur = 0; b.k = 0 }
    else stroll(id, hx, hz, S.range, S.speed, period, T, 0.4, b)
    let x = b.x, z = b.z, yaw = b.yaw, y = 0, speed = b.moving ? S.speed : 0, hop = 0, hidden = false, flying = false
    const ev = st.ev
    if (ev) {
      const e = T - ev.T0
      if (ev.kind === 'hop') { if (e < 0.5) hop = Math.sin(Math.max(0, e) / 0.5 * Math.PI) * 0.25 * sp.h; else st.ev = null }
      else if (ev.kind === 'run') {
        // dash away, then stroll back to where it was going
        const run = S.speed * 3 * 1.6
        if (e < 1.6) { const d = S.speed * 3 * Math.max(0, e); x += ev.dx * d; z += ev.dz * d; yaw = Math.atan2(ev.dx, ev.dz); speed = S.speed * 3 }
        else if (e < 5) { const d = run * (1 - (e - 1.6) / 3.4); x += ev.dx * d; z += ev.dz * d; yaw = Math.atan2(-ev.dx, -ev.dz); speed = S.speed }
        else st.ev = null
      } else if (ev.kind === 'fly') {
        // take off, climb away, gone for a while, then back at its usual spot
        const away = 8 + hash(id, Math.floor(ev.T0)) * 10
        if (e < 3.2) { const k = Math.max(0, e), d = 4 * k + 2.5 * k * k; x += ev.dx * d; z += ev.dz * d; y = 1.5 * k + 1.25 * k * k; yaw = Math.atan2(ev.dx, ev.dz); speed = 4 + k * 5; flying = true }
        else if (e < 3.2 + away) hidden = true
        else st.ev = null
      } else if (ev.kind === 'fan') { if (e > 7) st.ev = null }
      else st.ev = null
    }
    st.x = x; st.z = z
    const d2 = (x - cx) ** 2 + (z - cz) ** 2
    g.visible = d2 < 70 * 70 && !hidden
    if (!g.visible) return
    // startled when I come close in a hurry (my screen notices; everyone sees it run)
    const me = live.me
    if (me && !st.ev && !sp.still && me.speed > 0.4 && Math.hypot(x - me.x, z - me.z) < (S.flies ? 2.2 : S.shy ? 2.5 : 0.9)) react(false)
    const gy = heightAt(x, z)
    // which photo: its face when it looks toward her, otherwise its side, turned the right way
    const vx = cx - x, vz = cz - z, toCam = Math.atan2(vx, vz)
    const rel = angle(yaw - toCam)
    const fanning = mats.fan && ((st.ev?.kind === 'fan') || (T + hash(id, 8) * 80) % 80 < 6)
    const pecking = S.pecks && !b.moving && !st.ev && b.tin > b.dur + 0.6 && hash(id, b.k, 6) < 0.6
    const front = mats.front && Math.abs(rel) < 0.55 && speed < 0.2 && !flying
    const view = fanning ? 'fan' : flying && mats.fly ? 'fly' : pecking && mats.peck ? 'peck' : front ? 'front' : 'side'
    if (view !== st.view) { st.view = view; card.current.material = mats[view] }
    const right = Math.sin(yaw) * vz - Math.cos(yaw) * vx // >0: walking to her right
    if (view !== 'front' && view !== 'fan') st.flip = (right > 0 ? 1 : -1) * (sp.faces === 'left' ? -1 : 1)
    const info = mats.size[view]
    const h = sp.h * (info.hScale || 1), w = (h * info.w) / info.h
    // a gentle step bob and sway while walking
    const phase = T * S.cadence * (speed > 0 ? Math.max(1, speed / S.speed) : 0)
    const bob = speed > 0 && !flying ? Math.abs(Math.sin(phase)) * 0.025 * sp.h : 0
    const breathe = 1 + Math.sin(t * 2.2 + id) * 0.008
    g.position.set(x, gy + y, z)
    card.current.rotation.y = toCam
    card.current.rotation.z = speed > 0 && !flying ? Math.sin(phase) * 0.025 : 0
    card.current.position.y = bob + hop - 0.02 * sp.h // sits a touch into the grass
    card.current.scale.set(w * st.flip, h * breathe * (pecking ? 0.97 + Math.sin(t * 9) * 0.03 : 1), 1)
    shadow.current.scale.set(w * 0.9, 1, Math.min(w, h) * 0.55)
    shadow.current.position.y = 0.02 - y
    shadow.current.material.opacity = 1 / (1 + y * 2)
    live.birds[id].pos.set(x, gy + y + h * 0.5, z)
  })
  return (
    <group ref={grp}>
      <mesh ref={shadow} geometry={FLAT} material={SHADOW} renderOrder={1} />
      <mesh ref={card} geometry={PLANE} material={mats.side} castShadow />
    </group>
  )
}

export default function PhotoAnimals({ density = 1 }) {
  const files = useMemo(() => [...new Set(ZOO.flatMap((z) => Object.values(z.views)))], [])
  const texs = useLoader(THREE.TextureLoader, files.map((f) => `/zoo/${f}.webp`))
  const mats = useMemo(() => {
    const byFile = Object.fromEntries(files.map((f, i) => [f, { m: photoMaterial(texs[i]), w: texs[i].image.width, h: texs[i].image.height }]))
    return ZOO.map((z) => {
      const o = { size: {} }
      for (const [v, f] of Object.entries(z.views)) { o[v] = byFile[f].m; o.size[v] = { w: byFile[f].w, h: byFile[f].h, hScale: z.hScale?.[v] } }
      return o
    })
  }, [texs, files])
  // residents of one 140 m tile (it repeats forever): a mix of every kind, spread out
  const herd = useMemo(() => {
    const R = rng(4242), out = []
    let id = 100
    for (const [k, n] of Object.entries(POP)) {
      const kinds = ZOO.map((z, i) => [z, i]).filter(([z]) => z.kind === k)
      if (!kinds.length) continue
      for (let j = 0; j < Math.round(n * density); j++) {
        const [z, i] = kinds[Math.floor(R() * kinds.length)]
        // birds come in little groups, the rest anywhere
        const x = (R() - 0.5) * TILE, zz = (R() - 0.5) * TILE
        out.push({ sp: z, mats: mats[i], home: [x, zz], id: id++ })
        if (SPECIES[k].flock) for (let f = 1; f < SPECIES[k].flock; f++) out.push({ sp: z, mats: mats[i], home: [x + (R() - 0.5) * 3, zz + (R() - 0.5) * 3], id: id++ })
      }
    }
    // a few always start close to where she enters
    out.slice(0, 6).forEach((a, i) => { a.home = [Math.cos(i) * (5 + i), 28 + Math.sin(i) * (5 + i)] })
    return out
  }, [mats, density])
  return herd.map((a) => <Animal key={a.id} {...a} />)
}

/** real birds in flight (gulls, kites, kestrels): circling and gliding over the garden */
function Flyer({ mat, w, h, span, seed, faces }) {
  const ref = useRef()
  const { camera } = useThree()
  const st = useMemo(() => {
    const R = rng(seed * 31 + 7)
    return { cx: (R() - 0.5) * 200, cz: (R() - 0.5) * 200, r: 14 + R() * 22, y: 14 + R() * 18, a0: R() * 6.28, a: 0, w: (0.12 + R() * 0.1) * (R() < 0.5 ? 1 : -1), bob: R() * 6 }
  }, [seed])
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), o = ref.current, t = live.time
    if (!o) return
    st.a = st.a0 + st.w * now()
    const cx = wrapNear(st.cx, camera.position.x, 200), cz = wrapNear(st.cz, camera.position.z, 200)
    const x = cx + Math.cos(st.a) * st.r, z = cz + Math.sin(st.a) * st.r
    const T = now(), y = heightAt(x, z) + st.y + Math.sin(T * 0.4 + st.bob) * 1.5
    o.position.set(x, y, z)
    // face the camera; flip so it flies the way it is going on screen
    const vx = camera.position.x - x, vz = camera.position.z - z
    o.rotation.set(0, Math.atan2(vx, vz), 0)
    const dirx = -Math.sin(st.a) * Math.sign(st.w), dirz = Math.cos(st.a) * Math.sign(st.w)
    const right = dirx * vz - dirz * vx
    const flip = (right > 0 ? 1 : -1) * (faces === 'left' ? -1 : 1)
    o.rotateZ(Math.sin(t * 0.7 + st.bob) * 0.08) // banking on the wind
    const flap = 1 + Math.max(0, Math.sin(t * 9 + st.bob)) * 0.08 * (Math.sin(t * 0.3 + st.bob) > 0.6 ? 1 : 0)
    o.scale.set(span * flip, (span * h) / w * flap, 1)
  })
  return <mesh ref={ref} geometry={PLANE} material={mat} />
}

export function PhotoFlyers({ list }) {
  const texs = useLoader(THREE.TextureLoader, list.map((f) => `/zoo/${f.file}.webp`))
  const mats = useMemo(() => texs.map((t) => photoMaterial(t)), [texs])
  return list.flatMap((f, i) => Array.from({ length: f.n }, (_, k) => (
    <Flyer key={i + '-' + k} mat={mats[i]} w={texs[i].image.width} h={texs[i].image.height} span={f.span} faces={f.faces} seed={i * 10 + k} />
  )))
}
