// One clock and one plan for the whole garden, so everyone sees the same animal in the same
// place at the same moment. Animals don't make random choices on each phone: where they walk,
// when they rest, when a peacock opens its fan or takes flight is all worked out from the shared
// time and the animal's number. When someone taps or startles an animal, everyone is told.

export const clock = { offset: 0 } // server time minus this device's time (ms), set when we join
if (typeof window !== 'undefined') window.__clock = clock // console: __clock.offset += 60000 jumps the animals a minute ahead
const EPOCH = 1.76e12
/** shared time in seconds: the same on every device in the garden */
export const now = () => (Date.now() + clock.offset - EPOCH) / 1000

/** a fixed random number in [0, 1) for these inputs (the same everywhere) */
export function hash(a, b = 0, c = 0) {
  const h = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453123
  return h - Math.floor(h)
}

/**
 * Where a wandering animal is at time T: it walks from one resting spot to the next, then rests.
 * Each leg lasts `period` seconds; some legs it just stays put (rest = chance of staying).
 * Returns { x, z, yaw, moving, k (leg number), tin (seconds into the leg), dur (walking time) }.
 */
export function stroll(seed, hx, hz, range, speed, period, T, rest = 0.35, out = {}) {
  const Tk = T + hash(seed, 9) * period * 50
  const k = Math.floor(Tk / period), tin = Tk - k * period
  const spot = (i) => {
    // a leg where it stays: the same spot as the leg before (looked back a few legs at most)
    let j = i
    for (let n = 0; n < 8 && hash(seed, j, 3) < rest; n++) j--
    const a = hash(seed, j, 1) * Math.PI * 2, r = Math.sqrt(hash(seed, j, 2)) * range
    return [hx + Math.cos(a) * r, hz + Math.sin(a) * r, j]
  }
  const [ax, az, ja] = spot(k), [bx, bz, jb] = spot(k + 1)
  const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz)
  const dur = ja === jb || d < 0.05 ? 0 : Math.min(d / speed, period * 0.8)
  let yaw
  if (dur > 0) yaw = Math.atan2(dx, dz)
  else {
    // resting: still facing the way it last walked (or a calm fixed direction)
    const [px, pz] = spot(ja - 1)
    yaw = Math.hypot(ax - px, az - pz) > 0.05 ? Math.atan2(ax - px, az - pz) : hash(seed, ja, 5) * Math.PI * 2
  }
  const u = dur > 0 ? Math.min(1, tin / dur) : 1
  out.x = ax + dx * u; out.z = az + dz * u; out.yaw = yaw
  out.moving = dur > 0 && tin < dur ? 1 : 0
  out.k = k; out.tin = tin; out.dur = dur; out.walked = d * u
  return out
}

/* ------------------------------------------------------------------ events everyone sees (a tap, a scare) */
const handlers = new Set()
let sender = null
/** net.js plugs in how to tell the others */
export const setSender = (fn) => { sender = fn }
/** listen for animal events: fn(event) where event = { a: animal key, kind, T0, dx, dz } */
export const onAnimal = (fn) => { handlers.add(fn); return () => handlers.delete(fn) }
/** something happened to an animal: show it here and tell everyone */
export function animalEvent(ev) {
  ev = { ...ev, T0: ev.T0 ?? now() }
  for (const fn of handlers) fn(ev)
  sender?.(ev)
}
/** an event from someone else */
export function gotAnimalEvent(ev) {
  if (!ev || typeof ev !== 'object' || typeof ev.a !== 'string' || ev.a.length > 24 || typeof ev.kind !== 'string') return
  const T0 = Number(ev.T0)
  if (!Number.isFinite(T0) || Math.abs(T0 - now()) > 30) return
  const clean = { a: ev.a, kind: ev.kind.slice(0, 12), T0, dx: Math.max(-1, Math.min(1, Number(ev.dx) || 0)), dz: Math.max(-1, Math.min(1, Number(ev.dz) || 0)), x: Number(ev.x) || 0, z: Number(ev.z) || 0, who: ev.who }
  for (const fn of handlers) fn(clean)
}
