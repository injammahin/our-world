// Anime-style 3D characters: real body proportions with jointed hips, knees, shoulders and elbows,
// big expressive eyes that blink, layered anime hair, soft cel shading and an ink outline.
// The walk / run cycle is driven by how far the character actually moves, so the feet never slide.
import { useMemo } from 'react'
import * as THREE from 'three'

/* ------------------------------------------------------------------ shared pieces */
const ramp = (a) => {
  const t = new THREE.DataTexture(new Uint8Array(a.flatMap((v) => [v, v, v, 255])), a.length, 1)
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true
  return t
}
const TOON = ramp([120, 200, 255]), TOON_SKIN = ramp([170, 225, 255])
const toon = (c, skin) => new THREE.MeshToonMaterial({ color: c, gradientMap: skin ? TOON_SKIN : TOON, emissive: new THREE.Color(c).multiplyScalar(skin ? 0.22 : 0.1) })

// ink outline: the back faces pushed out along their normals, a constant width on screen
const OUTLINE = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { uColor: { value: new THREE.Color('#2b1a1e') } },
  vertexShader: /* glsl */ `
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vec3 n = normalize(normalMatrix * normal);
      mv.xyz += n * clamp(-mv.z * 0.0024, 0.0035, 0.05);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `uniform vec3 uColor; void main() { gl_FragColor = vec4(uColor, 1.0); }`,
})

const limb = (r1, r2, len) => { const g = new THREE.CylinderGeometry(r1, r2, len, 14, 1); g.translate(0, -len / 2, 0); return g }
const BALL = new THREE.SphereGeometry(1, 20, 14)
// anime head: round cranium, soft V-shaped jaw and a small pointed chin
const HEAD = (() => {
  const g = new THREE.SphereGeometry(1, 40, 30), p = g.attributes.position, v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    if (v.y < 0) { const k = -v.y; v.x *= 1 - 0.36 * Math.pow(k, 1.5); v.z *= 1 - 0.12 * k; v.y *= 1.1 }
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
})()
// one lock of hair: a flat, tapered blade hanging down from its root
const STRAND = (() => { const g = new THREE.ConeGeometry(1, 1, 8, 4); g.rotateX(Math.PI); g.translate(0, -0.5, 0); return g })() // root at 0, tip at y = -1
const CAP = (theta) => new THREE.SphereGeometry(1, 32, 20, 0, Math.PI * 2, 0, theta)
const CAPS = { 1.55: CAP(1.55), 1.85: CAP(1.85), 2.2: CAP(2.2) }
const lathe = (pts, seg = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg)

// torso profiles [radius, height above the hip joints]
const TORSO = {
  f: { pelvis: lathe([[0.001, -0.07], [0.1, -0.06], [0.132, 0.0], [0.128, 0.09], [0.1, 0.19]]), chest: lathe([[0.1, 0.0], [0.108, 0.08], [0.122, 0.17], [0.118, 0.23], [0.128, 0.28], [0.07, 0.315], [0.03, 0.325]]), depth: 0.74 },
  m: { pelvis: lathe([[0.001, -0.07], [0.105, -0.06], [0.128, 0.0], [0.122, 0.09], [0.113, 0.19]]), chest: lathe([[0.113, 0.0], [0.122, 0.09], [0.135, 0.17], [0.148, 0.25], [0.148, 0.285], [0.08, 0.318], [0.035, 0.33]]), depth: 0.68 },
}
const SKIRT = new THREE.LatheGeometry([[0.236, -0.215], [0.232, -0.2], [0.19, -0.1], [0.13, 0.07], [0.104, 0.17]].map(([r, y]) => new THREE.Vector2(r, y)), 32)
const LEG = { thigh: limb(0.066, 0.048, 0.4), shin: limb(0.046, 0.033, 0.38) }
const ARM = { upper: limb(0.04, 0.034, 0.26), fore: limb(0.031, 0.026, 0.24) }
const NECK = limb(0.034, 0.038, 0.09)

/* ------------------------------------------------------------------ face textures */
const faceCache = new Map()
function eyeTexture(iris, g) {
  const key = iris + g
  if (faceCache.has(key)) return faceCache.get(key)
  const c = document.createElement('canvas'); c.width = 128; c.height = 128
  const x = c.getContext('2d'), tall = g === 'f' ? 1 : 0.8
  x.translate(64, 66)
  // white of the eye
  x.fillStyle = '#fffaf6'
  x.beginPath(); x.ellipse(0, 4, 40, 44 * tall, 0, 0, 7); x.fill()
  // big iris: dark at the top, glowing colour at the bottom
  const ir = x.createLinearGradient(0, -40 * tall, 0, 44 * tall)
  const col = new THREE.Color(iris)
  ir.addColorStop(0, '#' + col.clone().multiplyScalar(0.25).getHexString())
  ir.addColorStop(0.55, '#' + col.getHexString())
  ir.addColorStop(1, '#' + col.clone().lerp(new THREE.Color('#ffffff'), 0.45).getHexString())
  x.fillStyle = ir
  x.beginPath(); x.ellipse(0, 6, 29, 40 * tall, 0, 0, 7); x.fill()
  x.fillStyle = 'rgba(20,10,20,0.85)'
  x.beginPath(); x.ellipse(0, 4, 13, 21 * tall, 0, 0, 7); x.fill()
  // sparkles
  x.fillStyle = '#ffffff'
  x.beginPath(); x.ellipse(-11, -14 * tall, 10, 12 * tall, -0.4, 0, 7); x.fill()
  x.beginPath(); x.ellipse(12, 22 * tall, 5, 5, 0, 0, 7); x.fill()
  // upper lash line (thick, with a flick at the outer corner) and a light lower line
  x.strokeStyle = '#1e1216'; x.lineCap = 'round'
  x.lineWidth = g === 'f' ? 11 : 8
  x.beginPath(); x.moveTo(-44, -10 * tall); x.quadraticCurveTo(0, -60 * tall, 46, -22 * tall); x.lineTo(56, -30 * tall); x.stroke()
  x.lineWidth = 3
  x.beginPath(); x.moveTo(-24, 50 * tall); x.quadraticCurveTo(4, 56 * tall, 30, 46 * tall); x.stroke()
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  faceCache.set(key, t)
  return t
}
function mouthTexture(open) {
  const key = 'mouth' + open
  if (faceCache.has(key)) return faceCache.get(key)
  const c = document.createElement('canvas'); c.width = 64; c.height = 64
  const x = c.getContext('2d')
  if (open) {
    x.fillStyle = '#8a2a3a'; x.beginPath(); x.moveTo(14, 22); x.quadraticCurveTo(32, 28, 50, 22); x.quadraticCurveTo(32, 62, 14, 22); x.fill()
    x.fillStyle = '#ff8a9a'; x.beginPath(); x.ellipse(32, 40, 9, 5, 0, 0, 7); x.fill()
  } else {
    x.strokeStyle = '#6a2430'; x.lineWidth = 6; x.lineCap = 'round'
    x.beginPath(); x.moveTo(20, 30); x.quadraticCurveTo(32, 38, 44, 30); x.stroke()
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  faceCache.set(key, t)
  return t
}
const PLANE = new THREE.PlaneGeometry(1, 1)
const BLUSH = new THREE.MeshBasicMaterial({ color: '#ff7f96', transparent: true, opacity: 0.35, depthWrite: false })
const BROW = new THREE.MeshBasicMaterial({ color: '#2a1a1a' })

/* ------------------------------------------------------------------ hair */
// one lock: root position on the scalp, direction, size
function Lock({ m, p, r, w, len, d = 0.45 }) {
  return (
    <group position={p} rotation={[r[0], r[1], r[2], 'YXZ']}>
      <mesh geometry={STRAND} material={m} scale={[w * 0.6, len, w * 0.6 * d]} castShadow />
      <mesh geometry={STRAND} material={OUTLINE} scale={[w * 0.6, len, w * 0.6 * d]} />
    </group>
  )
}
const arc = (n, a0, a1) => Array.from({ length: n }, (_, i) => a0 + ((a1 - a0) * i) / Math.max(1, n - 1))

function Hair({ a, M, parts }) {
  const st = a.style, f = a.g === 'f'
  const H = M.hair
  const locks = []
  const add = (k, p, r, w, len, d) => locks.push(<Lock key={k + locks.length} m={H} p={p} r={r} w={w} len={len} d={d} />)
  // bangs across the forehead
  if (st !== 'buzz' && st !== 'cap') {
    const side = st === 'side' ? 0.35 : 0
    arc(f ? 7 : 6, -0.95, 0.95).forEach((ang, i) => {
      const L = (f ? 0.085 : 0.07) - Math.abs(ang) * 0.012 + ((i * 37) % 5) * 0.004
      add('b', [Math.sin(ang) * 0.084, 0.072 - Math.abs(ang) * 0.018, Math.cos(ang) * 0.086], [-0.32, ang, -ang * 0.35 - side], 0.032, L)
    })
    // side locks framing the face
    for (const s of [1, -1]) add('s', [s * 0.088, 0.035, 0.045], [-0.12, s * 1.2, s * 0.12], 0.03, f ? 0.19 : 0.11)
  }
  // nape: short locks at the back of the head
  if (!['long', 'bob'].includes(st)) arc(6, 2.2, 4.1).forEach((ang) => add('n', [Math.sin(ang) * 0.09, 0.0, Math.cos(ang) * 0.092], [-0.25, ang, 0], 0.04, f ? 0.12 : 0.085))
  if (st === 'long') arc(9, 1.6, 4.7).forEach((ang, i) => add('l', [Math.sin(ang) * 0.092, 0.04, Math.cos(ang) * 0.094], [-0.16, ang, 0], 0.06, 0.4 + (i % 3) * 0.03))
  if (st === 'bob') arc(9, 1.3, 5.0).forEach((ang) => add('o', [Math.sin(ang) * 0.094, 0.05, Math.cos(ang) * 0.096], [-0.3, ang, 0], 0.055, 0.17))
  if (st === 'spiky') arc(7, -1.4, 1.4).forEach((ang, i) => add('k', [Math.sin(ang) * 0.06, 0.09, Math.cos(ang) * 0.03 - 0.02], [2.4 + (i % 2) * 0.3, ang * 0.6, -ang * 0.5], 0.04, 0.1))
  if (st === 'short' || st === 'side') arc(5, -0.9, 0.9).forEach((ang) => add('t', [Math.sin(ang) * 0.05, 0.1, -0.02], [2.2, ang * 0.4, -ang * 0.5], 0.045, 0.07))
  const capLen = st === 'buzz' ? 1.55 : st === 'bob' || st === 'long' ? 2.2 : 1.85
  return (
    <group>
      <mesh geometry={CAPS[capLen]} material={st === 'cap' ? M.accent : H} scale={[0.104, 0.113, 0.108]} rotation={[-0.55, 0, 0]} position={[0, 0.012, -0.008]} castShadow />
      <mesh geometry={CAPS[capLen]} material={OUTLINE} scale={[0.104, 0.113, 0.108]} rotation={[-0.55, 0, 0]} position={[0, 0.012, -0.008]} />
      {st === 'cap' && <mesh material={M.accent} position={[0, 0.06, 0.12]} rotation={[0.2, 0, 0]} castShadow><boxGeometry args={[0.17, 0.012, 0.1]} /></mesh>}
      {locks}
      {st === 'pony' && (
        <group ref={(o) => (parts.current.tail = o)} position={[0, 0.07, -0.105]}>
          <mesh geometry={BALL} material={M.accent} scale={0.022} />
          {[-0.25, 0, 0.25].map((z, i) => <Lock key={i} m={H} p={[0, 0, 0]} r={[0.35, 0, z]} w={0.045} len={0.32 - i * 0.03} />)}
        </group>
      )}
      {st === 'braids' && [1, -1].map((s) => (
        <group key={s} ref={(o) => (parts.current[s > 0 ? 'twinL' : 'twinR'] = o)} position={[s * 0.088, 0.075, -0.04]}>
          <mesh geometry={BALL} material={M.accent} scale={0.02} />
          {[-0.2, 0.15].map((z, i) => <Lock key={i} m={H} p={[0, 0, 0]} r={[0.25, 0, s * (0.35 + z)]} w={0.04} len={0.34 - i * 0.04} />)}
        </group>
      ))}
      {st === 'bun' && <><mesh geometry={BALL} material={H} position={[0, 0.115, -0.07]} scale={0.052} castShadow /><mesh geometry={BALL} material={OUTLINE} position={[0, 0.115, -0.07]} scale={0.052} /><mesh material={M.accent} position={[0, 0.09, -0.085]} rotation={[0.9, 0, 0]}><torusGeometry args={[0.035, 0.008, 6, 20]} /></mesh></>}
      {st === 'curly' && [[0, 0.1, -0.02], [0.07, 0.08, 0.02], [-0.07, 0.08, 0.02], [0.09, 0.02, -0.04], [-0.09, 0.02, -0.04], [0, 0.06, -0.09], [0.06, 0.09, -0.06], [-0.06, 0.09, -0.06], [0.05, -0.02, -0.08], [-0.05, -0.02, -0.08]].map((p, i) => (
        <group key={i} position={p}><mesh geometry={BALL} material={H} scale={0.05} castShadow /><mesh geometry={BALL} material={OUTLINE} scale={0.05} /></group>
      ))}
      {f && st !== 'bun' && st !== 'pony' && st !== 'braids' && <mesh geometry={BALL} material={M.accent} position={[0.075, 0.075, 0.05]} scale={[0.022, 0.014, 0.01]} />}
    </group>
  )
}

/* ------------------------------------------------------------------ body */
const IRIS = ['#9a4a14', '#1f62e0', '#14a05a', '#8a3ae0', '#e0761a', '#e0306a']
const P = ({ g, m, p, r, s, o = true }) => (
  <group position={p} rotation={r} scale={s}>
    <mesh geometry={g} material={m} castShadow />
    {o && <mesh geometry={g} material={OUTLINE} />}
  </group>
)

export function AnimeBody({ a, index = 0, parts }) {
  const f = a.g === 'f'
  const M = useMemo(() => ({
    skin: toon(a.skin, true), hair: toon(a.hair), top: toon(a.top), bottom: toon(a.bottom), accent: toon(a.accent),
    shoe: toon(f ? a.accent : '#3a3036'), sock: toon('#fbf6f0'),
    eye: new THREE.MeshBasicMaterial({ map: eyeTexture(IRIS[index % IRIS.length], a.g), alphaTest: 0.5, transparent: false }),
    mouth: new THREE.MeshBasicMaterial({ map: mouthTexture(false), alphaTest: 0.3 }),
    mouthO: new THREE.MeshBasicMaterial({ map: mouthTexture(true), alphaTest: 0.3 }),
  }), [a, f, index])
  const T = TORSO[a.g]
  const ref = (k) => (o) => (parts.current[k] = o)
  const legTop = f ? M.skin : M.bottom
  return (
    <group scale={f ? 1 : 1.07}>
      {/* hips: everything above the legs hangs from here */}
      <group ref={ref('hips')} position={[0, 0.8, 0]}>
        <P g={T.pelvis} m={M.bottom} s={[1, 1, T.depth]} />
        {f && <P g={SKIRT} m={M.bottom} s={[1, 1, 0.86]} />}
        {[1, -1].map((s) => (
          <group key={s} ref={ref(s > 0 ? 'thighL' : 'thighR')} position={[s * 0.075, -0.02, 0]}>
            <P g={LEG.thigh} m={legTop} />
            <group ref={ref(s > 0 ? 'shinL' : 'shinR')} position={[0, -0.4, 0]}>
              <P g={BALL} m={legTop} s={0.047} o={false} />
              <P g={LEG.shin} m={f ? M.sock : M.bottom} />
              <group ref={ref(s > 0 ? 'footL' : 'footR')} position={[0, -0.375, 0]}>
                <P g={BALL} m={M.shoe} p={[0, -0.012, 0.035]} s={[0.046, 0.038, 0.1]} />
              </group>
            </group>
          </group>
        ))}
        {/* chest: leans and twists against the hips as she walks */}
        <group ref={ref('chest')} position={[0, 0.18, 0]}>
          <P g={T.chest} m={M.top} s={[1, 1, T.depth]} />
          <group position={[0, 0.31, 0]}><P g={NECK} m={M.skin} r={[Math.PI, 0, 0]} p={[0, 0.08, 0]} o={false} /></group>
          {[1, -1].map((s) => (
            <group key={s} ref={ref(s > 0 ? 'armL' : 'armR')} position={[s * (f ? 0.145 : 0.165), 0.27, 0]}>
              <P g={BALL} m={M.top} s={0.046} o={false} />
              <P g={ARM.upper} m={M.top} />
              <group ref={ref(s > 0 ? 'foreL' : 'foreR')} position={[0, -0.26, 0]}>
                <P g={BALL} m={M.skin} s={0.032} o={false} />
                <P g={ARM.fore} m={M.skin} />
                <P g={BALL} m={M.skin} p={[0, -0.265, 0.005]} s={[0.026, 0.042, 0.02]} />
              </group>
            </group>
          ))}
          {/* head */}
          <group ref={ref('head')} position={[0, 0.48, 0.005]} scale={1.13}>
            <P g={HEAD} m={M.skin} s={[0.09, 0.103, 0.096]} />
            {[1, -1].map((s) => <mesh key={s} geometry={BALL} material={M.skin} position={[s * 0.088, -0.005, -0.005]} scale={[0.014, 0.024, 0.016]} />)}
            <group ref={ref('eyes')} position={[0, -0.014, 0]}>
              {[1, -1].map((s) => (
                <mesh key={s} geometry={PLANE} material={M.eye} position={[s * 0.037, 0, 0.09]} rotation={[0, s * 0.4, 0]} scale={[s * 0.056, f ? 0.066 : 0.054, 1]} />
              ))}
            </group>
            {[1, -1].map((s) => <mesh key={s} geometry={PLANE} material={BROW} position={[s * 0.038, 0.037, 0.091]} rotation={[0, s * 0.38, s * -0.1]} scale={[0.03, 0.005, 1]} />)}
            {[1, -1].map((s) => <mesh key={s} geometry={PLANE} material={BLUSH} position={[s * 0.05, -0.045, 0.078]} rotation={[0, s * 0.55, 0]} scale={[0.024, 0.011, 1]} />)}
            <mesh ref={ref('mouth')} geometry={PLANE} material={M.mouth} position={[0, -0.058, 0.084]} rotation={[-0.2, 0, 0]} scale={0.03} />
            <mesh ref={ref('mouthO')} geometry={PLANE} material={M.mouthO} position={[0, -0.058, 0.084]} rotation={[-0.2, 0, 0]} scale={0.032} visible={false} />
            <Hair a={a} M={M} parts={parts} />
          </group>
        </group>
      </group>
    </group>
  )
}

/* ------------------------------------------------------------------ motion */
const sstep = THREE.MathUtils.smoothstep, damp = THREE.MathUtils.damp
/**
 * Pose the body for this frame.
 * st: persistent state; speed in m/s (what the body is really doing); wave 0..1; t time; dt step
 */
export function animate(P, st, speed, wave, t, dt) {
  if (!P.hips) return
  const sprint = sstep(speed, 2.7, 5.6)
  st.sprint = damp(st.sprint || 0, sprint, 5, dt)
  st.amp = damp(st.amp || 0, sstep(speed, 0.05, 0.9), 8, dt)
  const S = st.sprint, A = st.amp
  // one full cycle (two steps) covers this much ground: the feet stay planted, no sliding
  const cycle = THREE.MathUtils.lerp(1.55, 2.6, S)
  st.phase = (st.phase || 0) + (speed / cycle) * Math.PI * 2 * dt
  const ph = st.phase
  const sw = Math.sin(ph), cw = Math.cos(ph)

  // legs: thigh swings, the knee folds during the forward swing, the foot rolls heel to toe
  const thighAmp = (0.42 + 0.42 * S) * A
  const leg = (thigh, shin, foot, phase) => {
    const s = Math.sin(phase), c = Math.cos(phase)
    const th = -s * thighAmp
    const knee = A * (0.12 + (0.75 + 1.05 * S) * Math.pow(Math.max(0, c), 1.6)) + S * 0.15
    thigh.rotation.x = th - 0.1 * S
    shin.rotation.x = knee
    foot.rotation.x = -(th + knee) * 0.55 + A * 0.25 * Math.max(0, -c) * (s > 0 ? 0 : 1)
  }
  leg(P.thighL, P.shinL, P.footL, ph)
  leg(P.thighR, P.shinR, P.footR, ph + Math.PI)

  // hips: rise as the legs pass, dip at each footfall; a little twist and sway
  const bob = A * (0.022 + 0.035 * S) * Math.cos(2 * ph) - A * (0.01 + 0.05 * S)
  const breathe = Math.sin(t * 1.9) * 0.004
  P.hips.position.y = 0.8 + bob + breathe * (1 - A)
  P.hips.rotation.set(0.04 * S, 0.12 * sw * A, 0.045 * Math.sin(ph) * A * (1 - S * 0.5) + Math.sin(t * 0.7) * 0.012 * (1 - A))

  // chest: leans into a run, turns against the hips, breathes
  P.chest.rotation.set(0.04 * A + 0.26 * S + Math.sin(2 * ph) * 0.03 * A, -0.2 * sw * A, -0.02 * Math.sin(ph) * A)
  P.chest.scale.set(1, 1 + Math.sin(t * 1.9) * 0.008, 1)

  // arms: swing against the legs, elbows bend more as she speeds up; the right one waves hello
  const armAmp = (0.38 + 0.55 * S) * A
  st.wave = damp(st.wave || 0, wave ? 1 : 0, 6, dt)
  const W = st.wave
  P.armL.rotation.set(sw * armAmp - 0.1 * S, 0, 0.09 + 0.04 * (1 - A))
  P.foreL.rotation.set(-(0.18 + 0.3 * A + 1.15 * S), 0, 0)
  const ar = -sw * armAmp - 0.1 * S
  P.armR.rotation.set(ar * (1 - W), 0, -0.09 - 0.04 * (1 - A) - W * 2.6)
  P.foreR.rotation.set(-(0.18 + 0.3 * A + 1.15 * S) * (1 - W), 0, -W * (0.5 + Math.sin(t * 12) * 0.45))

  // head: steady (it counters the bounce and the lean), looks around now and then when standing
  const look = (st.look || 0)
  P.head.rotation.set(-0.12 * S - 0.03 * A + Math.sin(t * 0.8) * 0.03 * (1 - A), look + Math.sin(t * 0.45) * 0.18 * (1 - A), Math.sin(t * 0.6) * 0.04 * (1 - A))
  // blink every few seconds
  if (t > (st.blinkAt || 0)) { st.blinkAt = t + 2.5 + Math.random() * 3.5; st.blinkT = t }
  const bk = t - (st.blinkT || -9)
  if (P.eyes) P.eyes.scale.y = bk < 0.16 ? Math.max(0.08, Math.abs(1 - bk / 0.08)) : 1
  // greeting: the mouth opens
  if (P.mouth) { P.mouth.visible = W < 0.5; P.mouthO.visible = W >= 0.5 }
  // hair follows the motion
  const flow = 0.18 * A + 0.35 * S
  if (P.tail) P.tail.rotation.set(flow + Math.sin(ph * 2) * 0.12 * A, 0, Math.sin(ph) * 0.15 * A)
  if (P.twinL) { P.twinL.rotation.set(flow * 0.8 + Math.sin(ph * 2) * 0.1 * A, 0, 0.1 + Math.sin(ph) * 0.12 * A); P.twinR.rotation.set(flow * 0.8 + Math.sin(ph * 2 + 1) * 0.1 * A, 0, -0.1 + Math.sin(ph) * 0.12 * A) }
}
