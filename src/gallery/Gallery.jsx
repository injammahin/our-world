import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { PATH, heightAt, TILE, wrapNear } from '../world/terrain'
import { GALLERY } from '../config'
import { live } from '../store'
import { tod } from '../night/tod'

const FRAME_H = 1.45          // photo height (m)
const OFF = 2.7               // distance from the walkway

/** where each frame stands: shared with the flower planting so the space in front stays open */
export const SPOTS = GALLERY.map((g) => {
  const p = PATH.getPointAt(g.place), t = PATH.getTangentAt(g.place)
  const x = p.x - t.z * OFF * g.side, z = p.z + t.x * OFF * g.side
  // turn toward someone walking up the path
  const look = PATH.getPointAt(Math.max(0, g.place - 0.012))
  const n = new THREE.Vector3(look.x - x, 0, look.z - z).normalize()
  return { ...g, x, z, y: heightAt(x, z), n }
})

const reliefVert = /* glsl */ `
  uniform sampler2D uDepthMap; uniform float uDepth, uTime;
  varying vec2 vUv; varying float vD;
  void main(){
    vUv = uv;
    float d = texture2D(uDepthMap, uv).r;
    // keep the edges flat against the frame, let the middle come forward
    float edge = smoothstep(0.0, 0.08, uv.x) * smoothstep(1.0, 0.92, uv.x) * smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);
    vD = d;
    vec3 p = position + vec3(0.0, 0.0, 0.004 + d * uDepth * edge);   // only ever comes forward, never sinks behind the frame
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`
const reliefFrag = /* glsl */ `
  uniform sampler2D uMap; uniform float uNight, uGlow;
  varying vec2 vUv; varying float vD;
  void main(){
    vec3 c = texture2D(uMap, vUv).rgb;
    c = pow(c, vec3(2.2));
    vec2 q = vUv - 0.5;
    c *= 1.0 - dot(q, q) * 0.5;                        // soft vignette
    c *= mix(1.0, 1.9, uNight) * (0.92 + 0.08 * vD);    // the fairy lights keep the photo lit at night
    c += vec3(1.0, 0.8, 0.55) * uGlow * 0.05;
    gl_FragColor = vec4(c, 1.0);
  }`

function captionTexture(title, note) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256
  const g = c.getContext('2d')
  g.fillStyle = '#fbf4ea'; g.fillRect(0, 0, 1024, 256)
  g.strokeStyle = '#c9a46a'; g.lineWidth = 6; g.strokeRect(14, 14, 996, 228)
  g.fillStyle = '#5a3b2a'; g.textAlign = 'center'
  g.font = 'italic 600 78px "Cormorant Garamond", Georgia, serif'; g.fillText(title, 512, 118)
  g.font = '500 40px Manrope, sans-serif'; g.fillStyle = '#8a6a55'; g.fillText(note, 512, 190)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

// A frame shows its photo (src / depth in config.js) when one is set,
// otherwise a soft painted card with its caption.
function placeholder(title) {
  const c = document.createElement('canvas'); c.width = 640; c.height = 800
  const g = c.getContext('2d')
  const bg = g.createLinearGradient(0, 0, 0, 800)
  bg.addColorStop(0, '#ffd6e0'); bg.addColorStop(0.55, '#ffe9d2'); bg.addColorStop(1, '#f7c6d9')
  g.fillStyle = bg; g.fillRect(0, 0, 640, 800)
  for (let i = 0; i < 26; i++) { // little petals
    g.fillStyle = `hsla(${330 + Math.random() * 40}, 80%, ${70 + Math.random() * 15}%, 0.55)`
    g.beginPath(); g.ellipse(Math.random() * 640, Math.random() * 800, 10 + Math.random() * 14, 6 + Math.random() * 8, Math.random() * 3, 0, 7); g.fill()
  }
  g.fillStyle = '#e8577e'; g.font = '200px serif'; g.textAlign = 'center'; g.fillText('\u2665', 320, 440)
  g.fillStyle = '#7a4a5a'; g.font = 'italic 600 56px "Cormorant Garamond", Georgia, serif'; g.fillText(title, 320, 560)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace
  return t
}
const FLAT = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); FLAT.needsUpdate = true

function usePhoto(spot) {
  const [tex, setTex] = useState(() => [placeholder(spot.title), FLAT])
  useEffect(() => {
    if (!spot.src) return // no photo set: keep the painted card
    let alive = true
    const L = new THREE.TextureLoader()
    L.load(spot.src, (map) => {
      L.load(spot.depth, (depth) => alive && setTex([map, depth]), undefined, () => alive && setTex([map, FLAT]))
    }, undefined, () => {})
    return () => { alive = false }
  }, [spot])
  return tex
}

const wood = '#6b4429', gold = '#d8b06a'
const B = ({ p, s, c = wood }) => <mesh position={p} castShadow><boxGeometry args={s} /><meshStandardMaterial color={c} roughness={0.55} metalness={c === gold ? 0.6 : 0} /></mesh>

function Frame({ spot, index }) {
  const [map, depth] = usePhoto(spot)
  const { w, h, mat, cap, bulbs } = useMemo(() => {
    map.colorSpace = THREE.NoColorSpace; map.anisotropy = 8
    const img = map.image, aspect = img.width / img.height
    const h = FRAME_H, w = h * aspect
    const mat = new THREE.ShaderMaterial({
      vertexShader: reliefVert, fragmentShader: reliefFrag,
      uniforms: { uMap: { value: map }, uDepthMap: { value: depth }, uDepth: { value: 0.05 }, uTime: { value: 0 }, uNight: tod.uNight, uGlow: { value: 0 } },
    })
    const cap = captionTexture(spot.title, spot.note)
    const bulbs = Array.from({ length: 13 }, (_, i) => {
      const k = i / 12, x = (k - 0.5) * (w + 0.3)
      return [x, h / 2 + 0.16 - Math.sin(k * Math.PI) * 0.1, 0.06]
    })
    return { w, h, mat, cap, bulbs }
  }, [map, depth, spot])

  const pos = useMemo(() => new THREE.Vector3(spot.x, spot.y + 0.62 + h / 2, spot.z), [spot, h])
  const yaw = Math.atan2(spot.n.x, spot.n.z)
  // register for clicks / the camera
  useMemo(() => {
    live.frames[index] = { x: pos.x, y: pos.y, z: pos.z, n: spot.n, w, h, title: spot.title, note: spot.note }
  }, [pos, spot, w, h, index])

  const bulbMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9a0'), toneMapped: false }), [])
  const grp = useRef()
  useFrame(({ camera }) => {
    // the gallery repeats every 160 m: stand on the copy nearest her
    const T = TILE.frames, f = live.frames[index]
    f.x = wrapNear(spot.x, camera.position.x, T); f.z = wrapNear(spot.z, camera.position.z, T)
    pos.x = f.x; pos.z = f.z
    grp.current?.position.copy(pos)
    // the photo gains depth as she walks up to it
    const d = camera.position.distanceTo(pos)
    const near = 1 - THREE.MathUtils.smoothstep(d, 2.2, 9)
    mat.uniforms.uDepth.value = THREE.MathUtils.lerp(mat.uniforms.uDepth.value, 0.06 + 0.42 * near, 0.08)
    mat.uniforms.uGlow.value = near
    const n = tod.uNight.value
    bulbMat.color.setRGB(1.0 + n * 1.4, 0.82 + n * 1.0, 0.55 + n * 0.45)
  })

  const t = 0.07
  return (
    <group ref={grp} position={pos} rotation={[0, yaw, 0]}>
      <mesh material={mat}><planeGeometry args={[w, h, 160, Math.round(160 / (w / h))]} /></mesh>
      {/* back board and frame */}
      <B p={[0, 0, -0.03]} s={[w + 0.06, h + 0.06, 0.03]} c="#3a281c" />
      <B p={[0, h / 2 + t / 2, 0]} s={[w + t * 2, t, 0.09]} />
      <B p={[0, -h / 2 - t / 2, 0]} s={[w + t * 2, t, 0.09]} />
      <B p={[-w / 2 - t / 2, 0, 0]} s={[t, h, 0.09]} />
      <B p={[w / 2 + t / 2, 0, 0]} s={[t, h, 0.09]} />
      <B p={[0, h / 2 + 0.005, 0.048]} s={[w + 0.02, 0.012, 0.012]} c={gold} />
      <B p={[0, -h / 2 - 0.005, 0.048]} s={[w + 0.02, 0.012, 0.012]} c={gold} />
      {/* easel legs */}
      <group position={[0, -h / 2, -0.1]}>
        <B p={[-w * 0.32, -0.32, 0.04]} s={[0.05, 0.9, 0.05]} />
        <B p={[w * 0.32, -0.32, 0.04]} s={[0.05, 0.9, 0.05]} />
        <mesh position={[0, -0.1, -0.35]} rotation={[0.5, 0, 0]}><boxGeometry args={[0.045, 1.3, 0.045]} /><meshStandardMaterial color={wood} roughness={0.6} /></mesh>
      </group>
      {/* caption plaque */}
      <mesh position={[0, -h / 2 - 0.2, 0.05]}>
        <planeGeometry args={[0.92, 0.23]} />
        <meshBasicMaterial map={cap} toneMapped={false} />
      </mesh>
      {/* fairy lights */}
      {bulbs.map((b, i) => <mesh key={i} position={b} material={bulbMat}><sphereGeometry args={[0.018, 8, 6]} /></mesh>)}
    </group>
  )
}

export default function Gallery() {
  return SPOTS.map((s, i) => <Frame key={i} spot={s} index={i} />)
}
