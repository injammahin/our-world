// Real animals from real photos (Wikimedia Commons, freely licensed: see public/zoo/CREDITS.md).
// Each animal is a cut-out photo standing in the garden. It shows its side when you see it from the
// side (turned the right way), its face when it looks at you, casts a soft shadow, wanders, pecks,
// hops, and reacts when you tap it or come close. Birds take off and fly away.
// Animals live all over the infinite garden: every 140 m tile has its own residents.
import { useMemo, useRef } from 'react'
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { heightAt, rng, wrapNear } from '../world/terrain'
import { live } from '../store'
import { sfx } from '../audio/ambience'
import { ZOO, SPECIES, POP } from './zoo'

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

/** one animal */
function Animal({ sp, home, mats, id }) {
  const card = useRef(), shadow = useRef(), grp = useRef()
  const { camera } = useThree()
  const R = useMemo(() => rng(id * 7919 + 13), [id])
  const st = useMemo(() => ({
    bx: home[0], bz: home[1], x: home[0], z: home[1], hd: R() * 6.28, mode: 'idle', until: 0,
    tx: 0, tz: 0, phase: R() * 10, y: 0, fly: 0, vy: 0, view: '', flip: 1, peck: 0, hop: 0, gone: 0,
  }), [home, R])
  useMemo(() => {
    live.birds[id] = { pos: new THREE.Vector3(), r: sp.h * 0.45, tap: () => react(true) }
    return () => { live.birds[id] = null }
  }, [id, sp.h])
  const S = SPECIES[sp.kind]
  function react(tapped) {
    if (st.mode === 'fly' || st.mode === 'away') return
    const call = sfx[S.sound]
    if (call) call(0)
    if (mats.fan) { st.fanUntil = live.time + 7; st.mode = 'idle'; st.until = live.time + 7; return } // a peacock opens its tail
    if (S.flies) { st.mode = 'fly'; st.fly = 0; st.hd = Math.atan2(st.x - (live.me?.x ?? 0), st.z - (live.me?.z ?? 0)) + (R() - 0.5); sfx.flutter?.(S.big ? 1.4 : 1); return }
    st.mode = 'hop'; st.hop = 0; st.until = live.time + 0.5
    if (!sp.still && (!tapped || S.shy)) { st.mode = 'run'; st.until = live.time + 1.6; st.hd = Math.atan2(st.x - (live.me?.x ?? 0), st.z - (live.me?.z ?? 0)) }
  }
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), t = live.time, g = grp.current
    if (!g) return
    // the garden repeats: keep this animal's home on the copy of its tile nearest to her
    const cx = camera.position.x, cz = camera.position.z
    const nbx = wrapNear(st.bx, cx, TILE), nbz = wrapNear(st.bz, cz, TILE)
    if (nbx !== st.bx || nbz !== st.bz) { st.x += nbx - st.bx; st.z += nbz - st.bz; st.tx += nbx - st.bx; st.tz += nbz - st.bz; st.bx = nbx; st.bz = nbz }
    const d2 = (st.x - cx) ** 2 + (st.z - cz) ** 2
    g.visible = d2 < 70 * 70 && st.mode !== 'away'
    if (!g.visible && st.mode !== 'away') return
    const me = live.me
    // too close: shy animals and birds move off
    if (me && st.mode !== 'fly' && st.mode !== 'away' && st.mode !== 'run') {
      const dm = Math.hypot(st.x - me.x, st.z - me.z)
      if (!sp.still && dm < (S.flies ? 2.2 : S.shy ? 2.5 : 0.9) && me.speed > 0.4) react(false)
    }
    let speed = 0
    if (st.mode === 'idle' && t > st.until && sp.still) st.until = t + 3 + R() * 6 // sitting / lying: stays put
    else if (st.mode === 'idle' && t > st.until) {
      // what next: wander, peck / sniff, or just sit for a while
      const r = R()
      if (r < 0.55) {
        const a = R() * 6.28, rr = R() * S.range
        st.tx = st.bx + Math.cos(a) * rr; st.tz = st.bz + Math.sin(a) * rr; st.mode = 'walk'
      } else if (r < 0.8 && S.pecks) { st.mode = 'peck'; st.until = t + 1 + R() * 2 }
      else st.until = t + 1.5 + R() * 4
      if (mats.fan && R() < 0.08) { st.fanUntil = t + 6; st.mode = 'idle'; st.until = t + 6 }
    }
    if (st.mode === 'walk') {
      const dx = st.tx - st.x, dz = st.tz - st.z, d = Math.hypot(dx, dz)
      if (d < 0.1) { st.mode = 'idle'; st.until = t + 1 + R() * 3 }
      else {
        st.hd += angle(Math.atan2(dx, dz) - st.hd) * Math.min(1, dt * 5)
        speed = S.speed
      }
    } else if (st.mode === 'run') {
      speed = S.speed * 3
      if (t > st.until) { st.mode = 'idle'; st.until = t + 2 }
    } else if (st.mode === 'peck' && t > st.until) { st.mode = 'idle'; st.until = t + 0.5 }
    else if (st.mode === 'hop') { st.hop += dt; if (t > st.until) { st.mode = 'idle'; st.until = t + 1 } }
    if (st.mode === 'fly') {
      // take off: climb away, then vanish into the sky and come back somewhere else later
      st.fly += dt
      speed = 4 + st.fly * 5
      st.y += (1.5 + st.fly * 2.5) * dt
      if (st.fly > 3.2) { st.mode = 'away'; st.until = t + 8 + R() * 10; st.y = 0; g.visible = false }
    }
    if (st.mode === 'away') {
      if (t > st.until) {
        const a = R() * 6.28, rr = R() * S.range
        st.x = st.bx + Math.cos(a) * rr; st.z = st.bz + Math.sin(a) * rr; st.mode = 'idle'; st.until = t + 2
      }
      return
    }
    st.x += Math.sin(st.hd) * speed * dt; st.z += Math.cos(st.hd) * speed * dt
    st.phase += speed * dt * S.cadence
    const gy = heightAt(st.x, st.z)
    // which photo: its face when it looks toward her, otherwise its side, turned the right way
    const vx = cx - st.x, vz = cz - st.z, toCam = Math.atan2(vx, vz)
    const rel = angle(st.hd - toCam)
    const front = mats.front && Math.abs(rel) < 0.55 && speed < 0.2 && st.mode !== 'fly'
    const view = (st.fanUntil || 0) > t ? 'fan' : st.mode === 'fly' && mats.fly ? 'fly' : st.mode === 'peck' && mats.peck ? 'peck' : front ? 'front' : speed < 0.05 && mats.sit && st.sit ? 'sit' : 'side'
    if (view !== st.view) { st.view = view; card.current.material = mats[view] }
    const right = Math.sin(st.hd) * vz - Math.cos(st.hd) * vx // >0: walking to her right
    if (view !== 'front' && view !== 'fan') st.flip = (right > 0 ? 1 : -1) * (sp.faces === 'left' ? -1 : 1)
    const info = mats.size[view]
    const h = sp.h * (info.hScale || 1), w = (h * info.w) / info.h
    // a gentle step bob and sway while walking; a little hop when tapped
    const bob = speed > 0 ? Math.abs(Math.sin(st.phase)) * 0.025 * sp.h : 0
    const hop = st.mode === 'hop' ? Math.sin(Math.min(1, st.hop / 0.45) * Math.PI) * 0.25 * sp.h : 0
    const breathe = 1 + Math.sin(t * 2.2 + id) * 0.008
    g.position.set(st.x, gy + st.y, st.z)
    card.current.rotation.y = toCam
    card.current.rotation.z = speed > 0 ? Math.sin(st.phase) * 0.025 : 0
    card.current.position.y = bob + hop - 0.02 * sp.h // sits a touch into the grass
    card.current.scale.set(w * st.flip, h * breathe * (st.mode === 'peck' ? 0.97 + Math.sin(t * 9) * 0.03 : 1), 1)
    shadow.current.scale.set(w * 0.9, 1, Math.min(w, h) * 0.55)
    shadow.current.position.y = 0.02 - st.y
    shadow.current.material.opacity = 1 / (1 + st.y * 2)
    live.birds[id].pos.set(st.x, gy + st.y + h * 0.5, st.z)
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
    return { cx: (R() - 0.5) * 200, cz: (R() - 0.5) * 200, r: 14 + R() * 22, y: 14 + R() * 18, a: R() * 6.28, w: (0.12 + R() * 0.1) * (R() < 0.5 ? 1 : -1), bob: R() * 6 }
  }, [seed])
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), o = ref.current, t = live.time
    if (!o) return
    st.a += st.w * dt
    const cx = wrapNear(st.cx, camera.position.x, 200), cz = wrapNear(st.cz, camera.position.z, 200)
    const x = cx + Math.cos(st.a) * st.r, z = cz + Math.sin(st.a) * st.r
    const y = heightAt(x, z) + st.y + Math.sin(t * 0.4 + st.bob) * 1.5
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
