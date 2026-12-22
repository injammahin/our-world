// Poppies, cosmos, buds and foliage drawn from the supplied photo asset library.
//
// All 17 cut-outs live in ONE texture (public/garden/atlas.webp, rects in src/garden-atlas.json),
// so every photo flower in the garden is one draw call, plus one for the 3D stems.
//
//  - "plant" sprites (full plants with their own stems) and "leaf" sprays stand on the ground
//    as upright cards that turn to face the camera around their stem and bend in the wind.
//  - "head" sprites (flower heads / buds only) sit on top of a real, lightweight 3D stem
//    (a camera-facing ribbon) that sways with exactly the same GPU wind as the head.
//  - Density falls off with distance from the camera path; beyond ~45 m the existing
//    point-sprite flowers take over, recoloured from the same photos.
import { useMemo, useEffect } from 'react'
import { useLoader, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import atlas from '../garden-atlas.json'
import herAtlas from '../her-atlas.json'
import { SPOTS } from '../gallery/Gallery'
import { windUniforms, windGLSL } from '../shaders/wind'
import { rng, noise2p, heightAt, TILE, wrapNear } from '../world/terrain'
import { SUN, FOG } from '../world/Landscape'
import { setHeads, live } from '../store'

const SPR = Object.fromEntries([
  ...atlas.sprites.map((s) => [s.name, { ...s, tex: 0 }]),
  ...herAtlas.sprites.map((s) => [s.name, { ...s, tex: 1 }]),
])
const rectOf = (s) => { const A = s.tex ? herAtlas : atlas; return [s.x / A.width, 1 - (s.y + s.h) / A.height, s.w / A.width, s.h / A.height] }
// her favourites, from her own photos (upscaled and cut out): roses, lilies and sunflowers
const ROSE = { plants: ['rose_bud', 'rose_trio'], heads: ['rose_red', 'rose_red', 'rose_red', 'rose_pink', 'rose_pink', 'rose_pink', 'rose_red', 'rose_pink', 'rose_red', 'rose_pink', 'rose_red', 'rose_pink', 'rose_red', 'rose_pink', 'rose_red', 'rose_pink', 'rose_red', 'rose_pink', 'rose_black'] }
const LILY = { heads: ['lily_yellow', 'lily_white', 'lily_white', 'lily_tiger_a', 'lily_tiger_b', 'lily_orange_a', 'lily_orange_c'], plants: ['spider_blue'] }
const SUNF = { plants: ['sunflower_plant'], heads: ['sunflower_ember', 'sunflower_gold', 'sunflower_gold', 'sunflower_yellow'] }
const HER_H = { rose_bud: [0.5, 0.75], rose_trio: [0.55, 0.8], spider_blue: [0.55, 0.75], sunflower_plant: [1.15, 1.6] }

// what each species is made of (all names are atlas sprites)
const POPPY = {
  warm: { plants: ['poppy_peach'], heads: ['poppy_coral'], buds: ['bud_peach', 'bud_poppy_coral'] },
  red: { plants: ['poppy_crimson'], heads: ['poppy_red', 'poppy_crimson_gold'], buds: ['bud_scarlet', 'bud_poppy_coral'] },
}
const COSMOS = ['cosmos_pink', 'cosmos_magenta', 'cosmos_white', 'cosmos_lavender']
// card height range (m) for full-plant sprites, tuned so their flower heads match the head sprites
const PLANT_H = { poppy_peach: [0.75, 1.05], poppy_crimson: [0.44, 0.6], bud_peach: [0.42, 0.6], bud_scarlet: [0.55, 0.8], bud_cosmos: [0.62, 0.92] }

const QUALITY = { low: { flowers: 9000, leaves: 5000 }, medium: { flowers: 16000, leaves: 9000 }, high: { flowers: 24000, leaves: 13000 } }

const SUN_YAW = Math.atan2(SUN.x, SUN.z)
const fogNear = FOG.near.toFixed(1), fogFar = FOG.far.toFixed(1)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/* ------------------------------------------------------------------ planting */
function plantGarden(q) {
  const R = rng(2024)
  const T = TILE.flowers, rnd = () => (R() - 0.5) * T
  // the photo frames repeat every 160 m, so keep their copies clear in this 80 m tile
  const clear = (x, z) => SPOTS.some((f) => {
    for (const [fx, fz, r] of [[f.x, f.z, 1.5], [f.x + f.n.x * 1.2, f.z + f.n.z * 1.2, 1.3]]) {
      if (Math.hypot(wrapNear(fx, x, T) - x, wrapNear(fz, z, T) - z) < r) return true
    }
    return false
  })
  const cards = [], stems = [], heads = []
  const card = (o) => cards.push(o)

  // flowers: sampled around random points of the path, so they are densest where the camera goes
  let tries = 0
  while (cards.length < q.flowers && tries++ < q.flowers * 14) {
    const x = rnd(), z = rnd(), dp = 9
    if (clear(x, z)) continue // keep the photo frames clear
    const fp = noise2p(x * 0.0875 + 11.3, z * 0.0875 - 4.1, 7), fc = noise2p(x * 0.0875 - 27.7, z * 0.0875 + 19.2, 7)
    const wp = smooth(0.38, 0.62, fp) * 0.55, wc = smooth(0.4, 0.64, fc) * 0.65
    const wr = smooth(0.36, 0.6, noise2p(x * 0.075 + 41.1, z * 0.075 - 13.7, 6)) * 1.25
    const wl = smooth(0.36, 0.6, noise2p(x * 0.075 - 52.3, z * 0.075 + 33.9, 6)) * 1.2
    const ws = dp > 2.6 ? smooth(0.4, 0.64, noise2p(x * 0.0625 + 71.7, z * 0.0625 + 61.1, 5)) * 1.0 : 0
    const wsum = wp + wc + wr + wl + ws
    if (R() > Math.max(wp, wc, wr, wl, ws) * 0.8 + 0.12) continue
    const y = heightAt(x, z)
    const near = dp < 1.6 ? 0.72 : 1 // keep the way ahead open
    const bright = 0.9 + R() * 0.12
    let roll0 = R() * wsum
    const kind = (roll0 -= wp) < 0 ? 'poppy' : (roll0 -= wc) < 0 ? 'cosmos' : (roll0 -= wr) < 0 ? 'rose' : (roll0 -= wl) < 0 ? 'lily' : 'sunflower'
    const pickOf = (a) => a[Math.floor(R() * a.length)]
    const plant = (n) => { const hr = HER_H[n]; card({ s: SPR[n], x, y, z, h: (hr[0] + R() * (hr[1] - hr[0])) * near, bright, yaw: (R() - 0.5) * 0.5 }) }
    if (kind === 'rose') {
      if (R() < 0.25) plant(pickOf(ROSE.plants))
      else headOnStem(pickOf(ROSE.heads), x, y, z, (0.45 + R() * 0.38) * near, 0.17 + R() * 0.06, bright, 'rose')
    } else if (kind === 'lily') {
      if (R() < 0.1) plant('spider_blue')
      else headOnStem(pickOf(LILY.heads), x, y, z, (0.6 + R() * 0.4) * near, 0.22 + R() * 0.08, bright, 'lily')
    } else if (kind === 'sunflower') {
      if (R() < 0.3) plant('sunflower_plant')
      else headOnStem(pickOf(SUNF.heads), x, y, z, 1.0 + R() * 0.55, 0.26 + R() * 0.1, bright, 'sunflower')
    } else if (kind === 'poppy') {
      const pal = noise2p(x * 0.05 + 5, z * 0.05 + 9, 4) < 0.47 ? POPPY.red : POPPY.warm
      const roll = R()
      if (roll < 0.3) {
        const n = pal.plants[Math.floor(R() * pal.plants.length)], hr = PLANT_H[n]
        card({ s: SPR[n], x, y, z, h: (hr[0] + R() * (hr[1] - hr[0])) * near, bright, yaw: (R() - 0.5) * 0.5 })
      } else if (roll < 0.48) {
        const n = pal.buds[Math.floor(R() * pal.buds.length)]
        if (SPR[n].kind === 'plant') {
          const hr = PLANT_H[n]
          card({ s: SPR[n], x, y, z, h: (hr[0] + R() * (hr[1] - hr[0])) * near, bright, yaw: (R() - 0.5) * 0.5 })
        } else headOnStem(n, x, y, z, 0.38 + R() * 0.34, 0.13 + R() * 0.05, bright, 'poppy')
      } else {
        const n = pal.heads[Math.floor(R() * pal.heads.length)]
        headOnStem(n, x, y, z, (0.42 + R() * 0.42) * near, 0.21 + R() * 0.08, bright, 'poppy')
      }
    } else {
      if (R() < 0.15) {
        const hr = PLANT_H.bud_cosmos
        card({ s: SPR.bud_cosmos, x, y, z, h: (hr[0] + R() * (hr[1] - hr[0])) * near, bright, yaw: (R() - 0.5) * 0.5 })
      } else {
        // each patch has a dominant colour, with a few others mixed through it
        const dom = Math.floor(noise2p(x * 0.05 - 3, z * 0.05 + 17, 4) * 3.999 + 0.0001) % 4
        const n = COSMOS[R() < 0.7 ? dom : Math.floor(R() * 4)]
        headOnStem(n, x, y, z, (0.58 + R() * 0.42) * near, 0.19 + R() * 0.07, bright, 'cosmos')
      }
    }
  }

  function headOnStem(n, x, y, z, H, D, bright, type) {
    const s = SPR[n]
    const la = R() * Math.PI * 2, lm = 0.03 + R() * 0.1
    const lx = Math.cos(la) * lm, lz = Math.sin(la) * lm
    const flex = 0.16 * (H / 0.8)
    const w = (s.w >= s.h ? D : (D * s.w) / s.h), h = (s.w >= s.h ? (D * s.h) / s.w : D)
    const squash = type === 'cosmos' ? 0.78 + R() * 0.22 : type === 'sunflower' ? 0.85 + R() * 0.15 : 1 // faces seen a little from the side
    // real flowers turn toward the sun and tip their faces up to the sky (sunflowers stand more upright)
    const face = SUN_YAW + (R() - 0.5) * (type === 'sunflower' ? 1.2 : 3.2)
    const tilt = type === 'sunflower' ? 0.1 + R() * 0.2 : type === 'lily' ? 0.25 + R() * 0.3 : 0.35 + R() * 0.4
    card({ s, x, y, z, w, h: h * squash, head: true, H, lx, lz, flex, bright, roll: (R() - 0.5) * (type === 'cosmos' ? 0.6 : 0.25), face, tilt })
    stems.push({ x, y, z, H, lx, lz, flex, thick: type === 'cosmos' ? 0.0055 : type === 'sunflower' ? 0.014 : 0.0085, tint: 0.85 + R() * 0.25 })
    heads.push({ bx: x + lx, bz: z + lz, x: x + lx, y: y + H, z: z + lz, type, s: flex / 0.16 })
  }

  // foliage: poppy leaves under poppies, feathery cosmos leaves under cosmos, broad leaves between
  const nFlowers = cards.length
  tries = 0
  while (cards.length - nFlowers < q.leaves && tries++ < q.leaves * 8) {
    const x = rnd(), z = rnd(), dp = 9
    const fp = noise2p(x * 0.0875 + 11.3, z * 0.0875 - 4.1, 7), fc = noise2p(x * 0.0875 - 27.7, z * 0.0875 + 19.2, 7)
    const pick = R()
    const n = fp > 0.5 && pick < 0.7 ? 'leaf_poppy' : fc > 0.5 && pick < 0.7 ? 'leaf_cosmos' : R() < 0.55 ? 'leaf_broad' : 'leaf_stem'
    card({ s: SPR[n], x, y: heightAt(x, z), z, h: (0.26 + R() * 0.36) * (dp < 1.2 ? 0.7 : 1), bright: 0.72 + R() * 0.2, yaw: (R() - 0.5) * 1.1 })
  }
  return { cards, stems, heads }
}

/* ------------------------------------------------------------------ shaders */
const cardVert = /* glsl */ `
  ${windGLSL}
  attribute vec3 iPos0;   // ground root (in the garden tile)
  attribute vec4 iRect;  // atlas uv rect
  attribute vec4 iSize;  // width, height (m), anchor u, anchor v
  attribute vec4 iStem;  // stem height (0 = stands on the ground), lean x, lean z, flex
  attribute vec4 iMisc;  // brightness, yaw jitter, roll, unused
  attribute vec2 iFace;  // heads: the way the flower faces (yaw), how far it tips up to the sky
  uniform vec3 uSun;
  varying vec2 vUv; varying float vFog; varying float vShade; varying float vBack;
  varying vec3 vN; varying vec3 vR; varying vec3 vU; varying vec2 vC; varying float vHead; varying vec3 vView;
  void main() {
    vec3 iPos = wrapPos(iPos0, ${TILE.flowers.toFixed(1)});
    vec2 c = uv;
    vec2 local = vec2((c.x - iSize.z) * iSize.x, (c.y - iSize.w) * iSize.y) * wrapFade(iPos, ${TILE.flowers.toFixed(1)});
    vec3 toCam = cameraPosition - iPos;
    float yaw = atan(toCam.x, toCam.z) + iMisc.y;
    vec3 fwd = vec3(sin(yaw), 0.0, cos(yaw));
    vec3 right = vec3(fwd.z, 0.0, -fwd.x);
    vec3 wp;
    vC = c; vHead = 0.0;
    vN = fwd; vR = right; vU = vec3(0.0, 1.0, 0.0);
    if (iStem.x <= 0.0) {
      // upright card on the ground; the top bends most
      float bow = c.x - 0.5;
      wp = iPos + right * local.x + vec3(0.0, local.y, 0.0) - fwd * (bow * bow * iSize.x * 0.35);
      vec2 off = windAt(iPos.xz, c.y, iStem.w, uTime) + pointerPush(iPos.xz, c.y, iStem.w * 2.2);
      wp.xz += off;
      wp.y -= dot(off, off) * 0.6;
      vShade = mix(0.5, 1.0, smoothstep(0.0, 0.4, local.y)) * iMisc.x;
    } else {
      // flower head riding on the tip of its 3D stem (same wind maths as the stem)
      vec2 off = windAt(iPos.xz, 1.0, iStem.w, uTime) + pointerPush(iPos.xz, 1.0, iStem.w * 2.2);
      vec3 tip = iPos + vec3(iStem.y, iStem.x, iStem.z) * wrapFade(iPos, ${TILE.flowers.toFixed(1)}) + vec3(off.x, -dot(off, off) * 0.6, off.y);
      float cr = cos(iMisc.z), sr = sin(iMisc.z);
      vec2 l = vec2(cr * local.x - sr * local.y, sr * local.x + cr * local.y);
      // the head keeps its own direction: it turns only part of the way toward her, so walking
      // past a flower shows it from the side, and it tips its face up toward the sky
      vec3 toTip = cameraPosition - tip;
      float camYaw = atan(toTip.x, toTip.z);
      float d = camYaw - iFace.x; d = atan(sin(d), cos(d));
      float hy = camYaw - clamp(d, -1.1, 1.1) * 0.6;
      vec3 f2 = vec3(sin(hy), 0.0, cos(hy)), r2 = vec3(f2.z, 0.0, -f2.x);
      float ct = cos(iFace.y), st = sin(iFace.y);
      vec3 n2 = f2 * ct + vec3(0.0, st, 0.0), u2 = vec3(0.0, ct, 0.0) - f2 * st;
      wp = tip + r2 * l.x + u2 * l.y + n2 * 0.018;
      vN = n2; vR = r2 * cr + u2 * sr; vU = u2 * cr - r2 * sr;
      vHead = 1.0;
      vShade = iMisc.x;
    }
    vec4 mv = viewMatrix * vec4(wp, 1.0);
    gl_Position = projectionMatrix * mv;
    vUv = iRect.xy + c * iRect.zw;
    vFog = smoothstep(${fogNear}, ${fogFar}, -mv.z);
    vBack = pow(max(dot(normalize(wp - cameraPosition), uSun), 0.0), 5.0);
    vView = normalize(cameraPosition - wp);
  }
`
const cardFrag = /* glsl */ `
  uniform sampler2D uMap; uniform vec3 uFog; uniform vec3 uLight; uniform vec3 uGlow; uniform vec3 uSun; uniform vec2 uTexel;
  varying vec2 vUv; varying float vFog; varying float vShade; varying float vBack;
  varying vec3 vN; varying vec3 vR; varying vec3 vU; varying vec2 vC; varying float vHead; varying vec3 vView;
  const vec3 W = vec3(0.3, 0.59, 0.11);
  void main() {
    vec4 t = texture2D(uMap, vUv, -0.7);   // a sharper mip: crisp petals at a distance too
    if (t.a < 0.5) discard;   // cut on the solid part of the edge: no bright fringe
    float a = clamp((t.a - 0.5) / max(fwidth(t.a), 1e-4) + 0.5, 0.0, 1.0);
    vec3 c = t.rgb * uLight * vShade;
    c *= mix(0.82, 1.0, smoothstep(0.5, 0.95, t.a)); // edges sit slightly in shadow, like a real petal rim
    c += t.rgb * uGlow * vBack * 0.35;  // a little light through the petals toward the sun
    if (vHead > 0.5) {
      // light the flower as a real 3D cup: petals curve up at the rim, and their veins and folds
      // (read from the photo's own light and dark) catch the sun
      float l0 = dot(t.rgb, W);
      float lx = dot(texture2D(uMap, vUv + vec2(uTexel.x, 0.0), -0.7).rgb, W) - l0;
      float ly = dot(texture2D(uMap, vUv + vec2(0.0, uTexel.y), -0.7).rgb, W) - l0;
      vec2 q = vC - 0.5;
      vec3 n = normalize(vN - (q.x * vR + q.y * vU) * 1.1 - (lx * vR + ly * vU) * 3.0);
      float dif = max(dot(n, uSun), 0.0);
      c *= 0.7 + 0.5 * dif;
      float sheen = pow(max(dot(reflect(-uSun, n), vView), 0.0), 14.0);
      c += uLight * sheen * 0.16 * (0.4 + l0);
      c *= 1.0 - 0.22 * smoothstep(0.08, 0.0, length(q)) * (1.0 - l0); // a little depth in the heart of the flower
    }
    gl_FragColor = vec4(mix(c, uFog, vFog), a);
  }
`
const stemVert = /* glsl */ `
  ${windGLSL}
  attribute vec3 iPos0; attribute vec4 iStem0; attribute vec2 iLook; // thickness, tint
  uniform vec3 uSun;
  varying float vSide; varying float vK; varying float vFog; varying float vBack; varying float vTint;
  void main() {
    vec3 iPos = wrapPos(iPos0, ${TILE.flowers.toFixed(1)});
    vec4 iStem = iStem0 * vec4(wrapFade(iPos, ${TILE.flowers.toFixed(1)}), 1.0, 1.0, 1.0);
    float k = uv.y;
    vec2 off = windAt(iPos.xz, k, iStem.w, uTime) + pointerPush(iPos.xz, k, iStem.w * 2.2);
    vec3 p = iPos + vec3(iStem.y * k * k, iStem.x * k, iStem.z * k * k) + vec3(off.x, -dot(off, off) * 0.6, off.y);
    vec3 tang = normalize(vec3(2.0 * iStem.y * k, iStem.x, 2.0 * iStem.z * k));
    vec3 side = normalize(cross(tang, normalize(cameraPosition - p)) + 1e-5);
    p += side * (uv.x - 0.5) * iLook.x * mix(1.15, 0.75, k);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vSide = uv.x; vK = k; vTint = iLook.y;
    vFog = smoothstep(${fogNear}, ${fogFar}, -mv.z);
    vBack = pow(max(dot(normalize(p - cameraPosition), uSun), 0.0), 5.0);
  }
`
const stemFrag = /* glsl */ `
  uniform vec3 uFog; uniform vec3 uLight; uniform vec3 uGlow; uniform vec3 uStemA; uniform vec3 uStemB;
  varying float vSide; varying float vK; varying float vFog; varying float vBack; varying float vTint;
  void main() {
    float r = vSide * 2.0 - 1.0;
    float round_ = 0.55 + 0.45 * sqrt(max(1.0 - r * r, 0.0));
    vec3 c = mix(uStemA, uStemB, vK) * vTint * round_ * uLight * mix(0.55, 1.0, smoothstep(0.0, 0.5, vK));
    c += uStemB * uGlow * vBack * (1.0 - abs(r)) * 0.5; // backlit rim
    gl_FragColor = vec4(mix(c, uFog, vFog), 1.0);
  }
`

/* ------------------------------------------------------------------ meshes */
function cardMesh(cards, tex, uniforms) {
  const base = new THREE.PlaneGeometry(1, 1, 2, 6)
  base.translate(0.5, 0.5, 0)
  const g = new THREE.InstancedBufferGeometry()
  g.index = base.index
  g.setAttribute('position', base.attributes.position)
  g.setAttribute('uv', base.attributes.uv)
  const n = cards.length
  const pos = new Float32Array(n * 3), rect = new Float32Array(n * 4), size = new Float32Array(n * 4), stem = new Float32Array(n * 4), misc = new Float32Array(n * 4), face = new Float32Array(n * 2)
  cards.forEach((c, i) => {
    const s = c.s
    const h = c.h, w = c.w ?? (h * s.w) / s.h
    pos.set([c.x, c.y - 0.01, c.z], i * 3)
    rect.set(rectOf(s), i * 4)
    size.set([w, h, s.ax, s.ay], i * 4)
    stem.set(c.head ? [c.H, c.lx, c.lz, c.flex] : [0, 0, 0, 0.16 * (h / 0.8)], i * 4)
    misc.set([c.bright, c.head ? 0 : c.yaw, c.roll || 0, 0], i * 4)
    face.set([c.face || 0, c.tilt || 0], i * 2)
  })
  g.setAttribute('iPos0', new THREE.InstancedBufferAttribute(pos, 3))
  g.setAttribute('iRect', new THREE.InstancedBufferAttribute(rect, 4))
  g.setAttribute('iSize', new THREE.InstancedBufferAttribute(size, 4))
  g.setAttribute('iStem', new THREE.InstancedBufferAttribute(stem, 4))
  g.setAttribute('iMisc', new THREE.InstancedBufferAttribute(misc, 4))
  g.setAttribute('iFace', new THREE.InstancedBufferAttribute(face, 2))
  g.instanceCount = n
  const m = new THREE.ShaderMaterial({
    vertexShader: cardVert, fragmentShader: cardFrag, side: THREE.DoubleSide,
    uniforms: { ...windUniforms, ...uniforms, uMap: { value: tex }, uTexel: { value: new THREE.Vector2(1 / tex.image.width, 1 / tex.image.height) } },
  })
  m.alphaToCoverage = true
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  return mesh
}
function stemMesh(stems, uniforms) {
  const base = new THREE.PlaneGeometry(1, 1, 1, 10)
  base.translate(0.5, 0.5, 0)
  const g = new THREE.InstancedBufferGeometry()
  g.index = base.index
  g.setAttribute('position', base.attributes.position)
  g.setAttribute('uv', base.attributes.uv)
  const n = stems.length
  const pos = new Float32Array(n * 3), stem = new Float32Array(n * 4), look = new Float32Array(n * 2)
  stems.forEach((s, i) => {
    pos.set([s.x, s.y - 0.02, s.z], i * 3)
    stem.set([s.H, s.lx, s.lz, s.flex], i * 4)
    look.set([s.thick, s.tint], i * 2)
  })
  g.setAttribute('iPos0', new THREE.InstancedBufferAttribute(pos, 3))
  g.setAttribute('iStem0', new THREE.InstancedBufferAttribute(stem, 4))
  g.setAttribute('iLook', new THREE.InstancedBufferAttribute(look, 2))
  g.instanceCount = n
  const m = new THREE.ShaderMaterial({
    vertexShader: stemVert, fragmentShader: stemFrag, side: THREE.DoubleSide,
    uniforms: { ...windUniforms, ...uniforms, uStemA: { value: new THREE.Color('#3d5e1c') }, uStemB: { value: new THREE.Color('#7fa040') } },
  })
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  return mesh
}

export default function PhotoFlowers({ quality = 'high' }) {
  const [tex, herTex] = useLoader(THREE.TextureLoader, ['/garden/atlas.webp', '/garden/her-atlas.webp'])
  const { cards, herCards, stems } = useMemo(() => {
    for (const t of [tex, herTex]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true }
    const q = QUALITY[quality] || QUALITY.high
    const { cards, stems, heads } = plantGarden(q)
    setHeads('photo', heads)
    const uniforms = {
      uSun: { value: SUN },
      uFog: { value: FOG.color },
      uLight: { value: new THREE.Color('#ffe7c4').multiplyScalar(1.02) }, // warm golden-hour grade
      uGlow: { value: new THREE.Color('#ffb060').multiplyScalar(0.6) },
    }
    console.info('[garden] photo cards:', cards.length, ' 3D stems:', stems.length)
    return { cards: cardMesh(cards.filter((c) => !c.s.tex), tex, uniforms), herCards: cardMesh(cards.filter((c) => c.s.tex), herTex, uniforms), stems: stemMesh(stems, uniforms) }
  }, [tex, herTex, quality])
  useEffect(() => () => setHeads('photo', []), [])
  let tick = 0
  useFrame(({ camera }) => {
    if (tick++ % 8) return
    const T = TILE.flowers, cx = camera.position.x, cz = camera.position.z
    for (const h of live.headSets.photo || []) { h.x = wrapNear(h.bx, cx, T); h.z = wrapNear(h.bz, cz, T) }
  })
  return (
    <group>
      <primitive object={stems} />
      <primitive object={cards} />
      <primitive object={herCards} />
    </group>
  )
}
