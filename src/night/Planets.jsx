import { useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import * as THREE from 'three'
import { tod, sm } from './tod'

// The planets of the night sky. Saturn and Mars are her photos; the others are painted here
// (banded Jupiter with its red spot, creamy Venus, blue Neptune, pale Uranus, cratered Mercury).
// They travel with her like the stars do, and only come out once the sky is dark.

function hashR(seed) { let a = seed; return () => { a = (a * 16807) % 2147483647; return a / 2147483647 } }
function painted(kind, S = 256) {
  const c = document.createElement('canvas'); c.width = c.height = S
  const x = c.getContext('2d'), r = S / 2 - 2, R = hashR(kind.length * 977 + 13)
  x.save(); x.beginPath(); x.arc(S / 2, S / 2, r, 0, Math.PI * 2); x.clip()
  const P = {
    jupiter: [[236, 218, 190], [205, 160, 112], [168, 112, 72], [230, 200, 160], [190, 140, 96], [244, 230, 206]],
    venus: [[246, 232, 196], [236, 214, 170], [250, 240, 214], [228, 204, 158]],
    neptune: [[54, 92, 200], [70, 118, 226], [44, 76, 176], [92, 140, 236]],
    uranus: [[172, 222, 228], [160, 214, 222], [186, 230, 234]],
    mercury: [[150, 146, 142], [128, 124, 120], [170, 166, 160]],
  }[kind]
  const bands = kind === 'jupiter' ? 15 : kind === 'neptune' ? 7 : 4
  for (let y = 0; y < S; y++) {
    const t = y / S, w = Math.sin(t * bands * Math.PI + Math.sin(t * 31) * 0.6)
    const i = Math.floor((w * 0.5 + 0.5) * (P.length - 1) + (R() - 0.5) * 0.4)
    const col = P[Math.max(0, Math.min(P.length - 1, i))]
    for (let k = 0; k < 6; k++) { // a little turbulence along each band
      const xx = R() * S, len = 20 + R() * 90, j = (R() - 0.5) * 14
      x.fillStyle = `rgb(${col[0] + j},${col[1] + j},${col[2] + j})`
      x.fillRect(xx - len / 2, y, len, 1.4)
    }
    x.globalAlpha = 0.55; x.fillStyle = `rgb(${col})`; x.fillRect(0, y, S, 1); x.globalAlpha = 1
  }
  if (kind === 'jupiter') { // the Great Red Spot
    x.fillStyle = 'rgba(196,96,64,0.9)'; x.beginPath(); x.ellipse(S * 0.62, S * 0.64, S * 0.1, S * 0.055, 0, 0, Math.PI * 2); x.fill()
    x.strokeStyle = 'rgba(240,210,180,0.7)'; x.lineWidth = 2; x.stroke()
  }
  if (kind === 'neptune') { x.fillStyle = 'rgba(20,36,110,0.7)'; x.beginPath(); x.ellipse(S * 0.4, S * 0.58, S * 0.08, S * 0.045, 0, 0, Math.PI * 2); x.fill() }
  if (kind === 'mercury') for (let i = 0; i < 60; i++) { // craters
    const cx = R() * S, cy = R() * S, cr = 2 + Math.pow(R(), 3) * 16
    x.fillStyle = 'rgba(70,66,62,0.45)'; x.beginPath(); x.arc(cx, cy, cr, 0, Math.PI * 2); x.fill()
    x.fillStyle = 'rgba(210,206,200,0.35)'; x.beginPath(); x.arc(cx - cr * 0.25, cy - cr * 0.25, cr * 0.7, 0, Math.PI * 2); x.fill()
  }
  // a round body: lit from the upper left, darkening toward the limb
  const g = x.createRadialGradient(S * 0.36, S * 0.34, S * 0.05, S / 2, S / 2, r)
  g.addColorStop(0, 'rgba(255,255,255,0.18)'); g.addColorStop(0.55, 'rgba(0,0,0,0)'); g.addColorStop(0.85, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0.85)')
  x.fillStyle = g; x.fillRect(0, 0, S, S)
  x.restore()
  if (kind !== 'mercury') { // a thin bright rim of atmosphere
    x.strokeStyle = kind === 'neptune' ? 'rgba(140,180,255,0.35)' : kind === 'uranus' ? 'rgba(200,250,255,0.35)' : 'rgba(255,240,210,0.3)'
    x.lineWidth = 2; x.beginPath(); x.arc(S / 2, S / 2, r - 1, Math.PI * 0.75, Math.PI * 1.6); x.stroke()
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}

const dir = (az, el) => { const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180; return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)) }
const D = 800 // how far away they hang (well inside the sky dome)
// azimuth 180 = straight ahead from the start; sizes are angular diameters in degrees
const LIST = [
  { name: 'saturn', az: 268, el: 24, deg: 11, tilt: -0.18 },
  { name: 'jupiter', az: 322, el: 31, deg: 5.2 },
  { name: 'mars', az: 96, el: 17, deg: 3.4 },
  { name: 'venus', az: 196, el: 7, deg: 2.6 },
  { name: 'neptune', az: 32, el: 36, deg: 2.8 },
  { name: 'uranus', az: 64, el: 50, deg: 3 },
  { name: 'mercury', az: 160, el: 5, deg: 1.6 },
]

export default function Planets() {
  const [saturn, mars] = useLoader(THREE.TextureLoader, ['/sky/saturn.webp', '/sky/mars.webp'])
  const items = useMemo(() => {
    for (const t of [saturn, mars]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8 }
    return LIST.map((p) => {
      const map = p.name === 'saturn' ? saturn : p.name === 'mars' ? mars : painted(p.name)
      const aspect = map.image.width / map.image.height
      const h = 2 * D * Math.tan(((p.deg / aspect) * Math.PI) / 360), w = h * aspect
      const mat = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, opacity: 0, rotation: p.tilt || 0, alphaTest: 0.02 })
      return { ...p, pos: dir(p.az, p.el).multiplyScalar(D), w, h, mat }
    })
  }, [saturn, mars])
  const grp = useRef()
  useFrame(({ camera }) => {
    grp.current?.position.copy(camera.position)
    const k = sm(0.55, 0.95, tod.uNight.value)
    items.forEach((p, i) => { p.mat.opacity = k * (0.96 + 0.04 * Math.sin(performance.now() * 0.0007 + i)); p.mat.visible = k > 0.002 })
  })
  return (
    <group ref={grp}>
      {items.map((p) => <sprite key={p.name} position={p.pos} scale={[p.w, p.h, 1]} material={p.mat} renderOrder={-8} />)}
    </group>
  )
}
