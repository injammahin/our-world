// The garden's ground: almost flat, with only a gentle natural roll, stretching to the horizon.
// Everything that stands on the ground (flowers, grass, rabbits, the camera) reads heightAt().
import * as THREE from 'three'

export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash2(x, y) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return h - Math.floor(h)
}
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y)
  const xf = x - xi, yf = y - yi
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
export function fbm(x, y, oct = 4) {
  let s = 0, a = 0.5, f = 1
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x * f, y * f)
    f *= 2.03
    a *= 0.5
  }
  return s
}

/** a soft, winding line through the flowers that the camera wanders along */
export const PATH_POINTS = [
  [0, 34], [-2.5, 24], [-4, 13], [-1.5, 3], [2.5, -7], [4, -18], [1.5, -29], [-3, -39], [-4.5, -50], [-1, -61], [3, -72], [2, -84],
].map(([x, z]) => new THREE.Vector3(x, 0, z))
export const PATH = new THREE.CatmullRomCurve3(PATH_POINTS, false, 'catmullrom', 0.5)
const SAMPLES = PATH.getSpacedPoints(300)
export function distToPath(x, z) {
  let b = 1e9
  for (let i = 0; i < SAMPLES.length; i += 2) {
    const p = SAMPLES[i]
    const d = (p.x - x) ** 2 + (p.z - z) ** 2
    if (d < b) b = d
  }
  return Math.sqrt(b)
}
const FAST = PATH.getSpacedPoints(90)
export function distToPathFast(x, z) {
  let b = 1e9
  for (const p of FAST) b = Math.min(b, (p.x - x) ** 2 + (p.z - z) ** 2)
  return Math.sqrt(b)
}

/* ---------------------------------------------------------------- the infinite garden
 * The garden repeats seamlessly: every layer is planted in a square tile and the GPU wraps each
 * instance to the copy nearest the camera. All tiles are multiples of 40 m, so anything that must
 * line up between layers (the ground's height) repeats every 40 m.
 */
export const TILE = { grass: 40, flowers: 80, frames: 160, far: 480 }
/** the copy of x nearest to c, for something that repeats every T metres */
export const wrapNear = (x, c, T) => x + T * Math.round((c - x) / T)

/** value noise whose lattice repeats every n cells (so it tiles) */
export function noise2p(x, y, n) {
  const xi = Math.floor(x), yi = Math.floor(y)
  const xf = x - xi, yf = y - yi
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
  const w = (i) => ((i % n) + n) % n
  const a = hash2(w(xi), w(yi)), b = hash2(w(xi + 1), w(yi)), c = hash2(w(xi), w(yi + 1)), d = hash2(w(xi + 1), w(yi + 1))
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
/** tiling fbm: x, y already scaled so that `n` cells make one period */
export function fbmp(x, y, n, oct = 4) {
  let s = 0, a = 0.5
  for (let i = 0; i < oct; i++) { s += a * noise2p(x, y, n); x *= 2; y *= 2; n *= 2; a *= 0.5 }
  return s
}

/** nearly flat: a very gentle roll that repeats every 40 m */
export function heightAt(x, z) {
  return (fbmp(x * 0.05, z * 0.05, 2, 3) - 0.5) * 0.6
}

/** under the flowers: rich dark green with earthy patches, carrying the colours of the flower drifts */
export function groundColor(x, z, h, out = new THREE.Color()) {
  const n = fbmp(x * 0.125 + 7, z * 0.125, 60)
  out.setRGB(0.16 + 0.1 * n, 0.32 + 0.12 * n, 0.08 + 0.04 * n, THREE.SRGBColorSpace)
  const d = driftAt(x, z)
  out.lerp(DRIFT_PALETTE[d.idx], 0.04 + 0.1 * d.amount)
  return out
}

/** single-colour drifts of flowers, like a planted garden (repeats every `per` metres) */
export const DRIFT_PALETTE = ['#d8321e', '#ee7aa0', '#8a6ad2', '#f3d24a', '#f1eef6', '#5a7fe0', '#e85a8a', '#f2922a'].map((h) => new THREE.Color(h))
export function driftAt(x, z, per = 480) {
  const amount = THREE.MathUtils.smoothstep(fbmp(x * 0.05, z * 0.05 + 4, per * 0.05), 0.3, 0.6)
  const cn = per / 10
  const cx = Math.floor((x + 6 * noise2p(z * 0.075, 5, per * 0.075)) / 10), cz = Math.floor((z + 6 * noise2p(x * 0.075, 9, per * 0.075)) / 10)
  const wx = ((cx % cn) + cn) % cn, wz = ((cz % cn) + cn) % cn
  const h = Math.sin(wx * 127.1 + wz * 311.7) * 43758.5453
  return { amount, idx: Math.floor((h - Math.floor(h)) * DRIFT_PALETTE.length) }
}

/** the zone of full-detail 3D flowers around the path */
export const DETAIL_BAND = 11
export const NEAR = { z0: -96, z1: 44 }
