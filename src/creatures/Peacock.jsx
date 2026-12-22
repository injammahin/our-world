import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { heightAt } from '../world/terrain'
import { live } from '../store'
import { sfx } from '../audio/ambience'

// Peacocks wander through the garden pecking at seeds. Now and then — or when she taps one — a
// peacock turns to her, raises its train into a shimmering fan of eye feathers and calls.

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

function Peacock({ seed }) {
  const root = useRef(), body = useRef(), head = useRef(), fan = useRef([]), legs = useRef([])
  const st = useMemo(() => ({ x: 0, z: 0, yaw: 0, gx: 0, gz: 0, init: false, show: 0, showT: 0, showUntil: 0, next: 25 + seed * 30, phase: 0, peck: 0, wait: 0 }), [seed])
  useMemo(() => {
    live.birds[30 + seed] = { pos: new THREE.Vector3(), r: 0.55, tap: () => { st.showUntil = live.time + 8; sfx.peacock(0) } }
  }, [seed])
  const tmp = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), t = live.time, o = root.current
    if (!o) return
    const cx = camera.position.x, cz = camera.position.z
    camera.getWorldDirection(tmp)
    // keep it somewhere near her in the endless garden
    if (!st.init || Math.hypot(st.x - cx, st.z - cz) > 45) {
      // first one shows up near her; the others (and any she leaves behind) turn up somewhere new around her
      const first = !st.init && seed === 1
      const a = first ? Math.atan2(tmp.x, tmp.z) + 0.5 : Math.random() * Math.PI * 2, d = first ? 9 : 12 + Math.random() * 24
      st.x = cx + Math.sin(a) * d; st.z = cz + Math.cos(a) * d; st.gx = st.x; st.gz = st.z; st.init = true
    }
    const showing = t < st.showUntil
    if (!showing && t > st.next && Math.hypot(st.x - cx, st.z - cz) < 16) { st.showUntil = t + 7; st.next = t + 50 + Math.random() * 40; sfx.peacock(0) }
    st.show = THREE.MathUtils.damp(st.show, showing ? 1 : 0, showing ? 1.6 : 1.1, dt)
    let speed = 0
    if (showing) {
      // turn to face her and show off
      let d = Math.atan2(cx - st.x, cz - st.z) - st.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); st.yaw += d * Math.min(1, dt * 1.5)
    } else {
      const dx = st.gx - st.x, dz = st.gz - st.z, dist = Math.hypot(dx, dz)
      if (dist < 0.2) {
        st.wait -= dt
        st.peck = Math.max(0, Math.sin(t * 5 + seed)) // pecking at seeds
        if (st.wait < 0) {
          const a = Math.random() * Math.PI * 2, r = 1.5 + Math.random() * 3
          st.gx = st.x + Math.cos(a) * r; st.gz = st.z + Math.sin(a) * r; st.wait = 2 + Math.random() * 4
        }
      } else {
        st.peck = 0
        let d = Math.atan2(dx, dz) - st.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); st.yaw += d * Math.min(1, dt * 3)
        if (Math.abs(d) < 0.6) { speed = 0.55; st.x += Math.sin(st.yaw) * speed * dt; st.z += Math.cos(st.yaw) * speed * dt }
      }
    }
    st.phase += speed * dt * 9
    o.position.set(st.x, heightAt(st.x, st.z), st.z)
    o.rotation.y = st.yaw
    live.birds[30 + seed].pos.set(st.x, o.position.y + 0.6, st.z)
    legs.current.forEach((l, i) => l && (l.rotation.x = Math.sin(st.phase + i * Math.PI) * 0.45 * Math.min(1, speed * 3)))
    // head bobs forward with each step, dips to peck
    const h = head.current
    if (h) { h.position.z = 0.28 + Math.sin(st.phase * 2) * 0.03 * Math.min(1, speed * 3); h.rotation.x = st.peck * 1.1; h.position.y = 0.48 - st.peck * 0.12 }
    // the train: lying back along the ground, or raised into a trembling fan
    const k = st.show, s = k * k * (3 - 2 * k), shiver = showing ? Math.sin(t * 38) * 0.012 * s : 0
    if (body.current) body.current.rotation.x = -0.12 * s
    fan.current.forEach((f, i) => {
      if (!f) return
      const F = FEATHERS[i]
      f.rotation.x = -THREE.MathUtils.lerp(1.9 + F.dz * 2, 0.32 + F.dz * 3, s)
      f.children[0].rotation.z = F.phi * THREE.MathUtils.lerp(0.12, 1, s) + shiver * Math.sin(i * 1.7)
    })
  })
  return (
    <group ref={root} scale={0.9}>
      <group ref={body} position={[0, 0.55, 0]}>
        <S m={SH.blue} p={[0, 0, 0.06]} s={[0.15, 0.17, 0.24]} />
        <S m={SH.wing} p={[0.1, 0.01, -0.05]} s={[0.06, 0.11, 0.2]} r={[0.15, 0, 0]} />
        <S m={SH.wing} p={[-0.1, 0.01, -0.05]} s={[0.06, 0.11, 0.2]} r={[0.15, 0, 0]} />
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

export default function Peacocks({ count = 3 }) {
  return Array.from({ length: count }, (_, i) => <Peacock key={i} seed={i + 1} />)
}
