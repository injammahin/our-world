import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { now, hash } from './shared'
import { live } from '../store'
import { SUN } from './Landscape'
import { useValley } from '../store'
import { setWeatherSound } from '../audio/ambience'
import { create } from 'zustand'

// The garden's weather, the same for everyone: it follows the shared clock. Every eight minutes the
// sky decides again — clear, a drift of petals, or a light shower that leaves a rainbow behind.
// The season follows the calendar: spring and summer blossoms, autumn leaves, winter snow.

const SEASONS = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter']
const Q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '')
export function season() {
  const s = Q.get('season')
  return SEASONS.includes(s) ? s : SEASONS[new Date().getMonth()]
}
/** what this visitor wants: the garden's own changing sky ('auto'), or one fixed weather / time */
const loadSky = () => { try { return { weather: 'auto', time: 'auto', ...JSON.parse(localStorage.getItem('garden-sky') || '{}') } } catch { return { weather: 'auto', time: 'auto' } } }
export const useSky = create((set) => ({ ...loadSky(), set }))
export function setSky(p) {
  useSky.getState().set(p)
  const { weather, time } = useSky.getState()
  try { localStorage.setItem('garden-sky', JSON.stringify({ weather, time })) } catch { /* */ }
  if (p.time === 'day' || p.time === 'night') { live.skySlow = false; useValley.getState().set({ night: p.time === 'night' }) }
  if (p.time === 'auto') skyState.last = null // pick up the garden's own time again
}
// the garden's own day: 13 minutes of daylight, then 7 of night, the same for everyone
const DAY_LEN = 20 * 60, NIGHT_FROM = 13 * 60
export const autoNight = (T) => ((T % DAY_LEN) + DAY_LEN) % DAY_LEN >= NIGHT_FROM
const skyState = { last: null, soundT: 0 }
const PERIOD = 480
/** what the sky is doing at shared time T: { kind: 'clear'|'drift'|'rain'|'snow', amt 0..1, rainbow 0..1 } */
export function weatherAt(T, sea = season()) {
  const pick = useSky.getState().weather
  const q = Q.get('weather') || (pick !== 'auto' ? pick : null)
  if (q === 'rainbow') return { kind: 'clear', amt: 0, rainbow: 1, season: sea }
  const n = Math.floor(T / PERIOD), u = T / PERIOD - n
  const r = hash(n, 77, 3)
  let kind = r < 0.3 ? 'clear' : r < 0.62 ? 'drift' : 'rain'
  if (q === 'clear' || q === 'drift' || q === 'rain' || q === 'snow') kind = q
  if (kind === 'rain' && sea === 'winter' && hash(n, 78) < 0.7 && q !== 'rain') kind = 'snow'
  // showers last the first 60% of the stretch, fading in and out; the rainbow comes after the rain
  const ramp = (a, b) => Math.min(1, Math.max(0, (u - a) / 0.05)) * Math.min(1, Math.max(0, (b - u) / 0.06))
  let amt = 0, rainbow = 0
  if (kind === 'rain' || kind === 'snow') amt = q ? 1 : ramp(0, 0.6)
  else if (kind === 'drift') amt = q ? 1 : ramp(0.05, 0.9)
  if (kind === 'rain') rainbow = q === 'rain' ? 0 : Math.min(1, Math.max(0, (u - 0.6) / 0.05)) * Math.min(1, Math.max(0, (0.97 - u) / 0.12))
  return { kind, amt, rainbow, season: sea }
}

const LOOKS = {
  rain: { color: '#cfe0ff', size: 0.9, fall: 13, sway: 0.15, streak: 1, alpha: 0.5 },
  snow: { color: '#ffffff', size: 1.0, fall: 1.1, sway: 0.7, streak: 0, alpha: 0.95 },
  spring: { color: '#ffc4dc', size: 1.25, fall: 0.9, sway: 1.1, streak: 0, alpha: 0.95, petal: 1 },
  summer: { color: '#fff2b8', size: 1.1, fall: 0.8, sway: 1.2, streak: 0, alpha: 0.9, petal: 1 },
  autumn: { color: '#e8892f', size: 1.4, fall: 1.2, sway: 1.4, streak: 0, alpha: 0.95, petal: 1 },
  winter: { color: '#ffffff', size: 0.95, fall: 0.9, sway: 0.8, streak: 0, alpha: 0.95 },
}
const BOX = 36, HGT = 22

function Particles({ count }) {
  const pts = useRef()
  const { geo, mat } = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const p = new Float32Array(count * 3), r = new Float32Array(count)
    for (let i = 0; i < count; i++) { p[i * 3] = Math.random() * BOX; p[i * 3 + 1] = Math.random() * HGT; p[i * 3 + 2] = Math.random() * BOX; r[i] = Math.random() }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    g.setAttribute('rnd', new THREE.BufferAttribute(r, 1))
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uColor: { value: new THREE.Color() }, uSize: { value: 1 }, uFall: { value: 1 }, uSway: { value: 1 }, uStreak: { value: 0 }, uAlpha: { value: 1 }, uPetal: { value: 0 }, uPx: { value: 1 } },
      vertexShader: /* glsl */`
        attribute float rnd; uniform float uT, uAmt, uSize, uFall, uSway, uPx; uniform vec3 uCam; varying float vA; varying float vR;
        void main() {
          vec3 p = position;
          p.y -= uT * uFall * (0.75 + 0.5 * rnd);
          p.x += sin(uT * (0.6 + rnd) + rnd * 40.0) * uSway; p.z += cos(uT * (0.5 + rnd * 0.8) + rnd * 23.0) * uSway * 0.8;
          // wrap the box around the camera, so it's always falling around her
          vec3 b = vec3(${BOX.toFixed(1)}, ${HGT.toFixed(1)}, ${BOX.toFixed(1)});
          vec3 o = uCam - vec3(b.x * 0.5, 4.0, b.z * 0.5);
          p = o + mod(p - o, b);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vA = step(rnd, uAmt); vR = rnd;
          gl_PointSize = uSize * uPx * (0.7 + 0.6 * rnd) * 60.0 / max(1.0, -mv.z);
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uStreak, uAlpha, uPetal, uT; varying float vA; varying float vR;
        void main() {
          if (vA < 0.5) discard;
          vec2 c = gl_PointCoord - 0.5;
          float a;
          if (uStreak > 0.5) a = (1.0 - smoothstep(0.02, 0.07, abs(c.x))) * (1.0 - smoothstep(0.3, 0.5, abs(c.y)));
          else if (uPetal > 0.5) {
            float an = vR * 6.28 + uT * (0.8 + vR);
            vec2 q = mat2(cos(an), -sin(an), sin(an), cos(an)) * c;
            q.x *= 1.0 + 0.8 * abs(sin(uT * 3.0 + vR * 20.0)); // tumbling
            a = 1.0 - smoothstep(0.18, 0.26, length(q * vec2(1.0, 1.9)));
          } else a = 1.0 - smoothstep(0.15, 0.45, length(c));
          if (a < 0.02) discard;
          gl_FragColor = vec4(uColor * (0.85 + 0.3 * vR), a * uAlpha);
        }`,
    })
    return { geo: g, mat: m }
  }, [count])
  useFrame(({ camera, gl }) => {
    const w = live.weather
    if (!w) return
    const look = w.kind === 'rain' ? LOOKS.rain : w.kind === 'snow' ? LOOKS.snow : LOOKS[w.season]
    const u = mat.uniforms
    u.uT.value = live.time; u.uCam.value.copy(camera.position)
    u.uAmt.value = w.kind === 'clear' ? 0 : w.amt * (w.kind === 'drift' ? 0.45 : 1)
    u.uColor.value.set(look.color); u.uSize.value = look.size; u.uFall.value = look.fall; u.uSway.value = look.sway
    u.uStreak.value = look.streak; u.uAlpha.value = look.alpha; u.uPetal.value = look.petal || 0
    u.uPx.value = gl.getPixelRatio() * (gl.domElement.height / gl.getPixelRatio()) / 700
    if (pts.current) pts.current.visible = u.uAmt.value > 0.001
  })
  return <points ref={pts} geometry={geo} material={mat} frustumCulled={false} renderOrder={5} />
}

/** a soft rainbow far away, on the side of the sky away from the sun */
function Rainbow() {
  const mesh = useRef()
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uA: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */`
      uniform float uA; varying vec2 vUv;
      vec3 hue(float h){ return clamp(abs(mod(h*6.0+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.); }
      void main(){
        float r = vUv.y; // 0 inner .. 1 outer (ring geometry uv set below)
        vec3 c = hue(0.78 - r * 0.78);
        float edge = smoothstep(0.0, 0.15, r) * smoothstep(1.0, 0.85, r);
        float foot = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x); // fades into the haze at the ends
        gl_FragColor = vec4(c * 0.55, 1.0) * uA * edge * foot;
      }`,
  }), [])
  const geo = useMemo(() => {
    const g = new THREE.RingGeometry(150, 165, 96, 1, 0, Math.PI)
    // uv: x along the arc, y across the bands
    const p = g.attributes.position, uv = g.attributes.uv
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y), a = Math.atan2(y, x); uv.setXY(i, a / Math.PI, (r - 150) / 15) }
    return g
  }, [])
  useFrame(({ camera }) => {
    const w = live.weather, m = mesh.current
    if (!m || !w) return
    mat.uniforms.uA.value = w.rainbow * 0.8
    m.visible = w.rainbow > 0.01
    const ax = -SUN.x, az = -SUN.z, l = Math.hypot(ax, az) || 1
    m.position.set(camera.position.x + (ax / l) * 260, -40, camera.position.z + (az / l) * 260)
    m.rotation.y = Math.atan2(ax, az)
  })
  return <mesh ref={mesh} geometry={geo} material={mat} renderOrder={-1} frustumCulled={false} />
}

export default function Weather({ count = 1600 }) {
  useFrame(() => {
    const T = now(), w = (live.weather = weatherAt(T))
    // day and night come and go slowly by themselves (unless she picked one, or is stargazing)
    const sky = useSky.getState()
    if (sky.time === 'auto' && !live.skyHold) {
      const n = autoNight(T)
      if (skyState.last !== n) {
        if (skyState.last !== null || useValley.getState().night !== n) live.skySlow = skyState.last !== null
        skyState.last = n
        useValley.getState().set({ night: n })
      }
    }
    // the weather's sound, a few times a second
    if (live.time > skyState.soundT) { skyState.soundT = live.time + 0.5; setWeatherSound(w.kind, w.amt) }
  }, -8)
  return <><Particles count={count} /><Rainbow /></>
}
