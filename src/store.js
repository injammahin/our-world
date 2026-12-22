import { create } from 'zustand'

// tiny shared state for UI <-> 3D. Per-frame values live in refs/uniforms, never here.
export const useValley = create((set) => ({
  started: false,      // intro flight finished
  scrolled: 0,         // 0..1 journey progress (coarse, for the UI)
  focus: null,         // { name, latin, position } while exploring a flower
  sound: false,
  night: false,        // day / night toggle (explore mode)
  chat: null,          // { lines, i, replies } while the rabbit is talking
  moved: false,        // she has walked at least once (hides the controls hint)
  rec: null,
  view: (typeof localStorage !== 'undefined' && localStorage.getItem('garden-view-v2')) || 'first',       // 'third' (see her character) or 'first' (through her eyes)
  entered: false,      // she has chosen a name and a character           // a finished screen recording { url, blob, name }
  set: (p) => set(p),
}))

// per-frame shared values (no React re-renders)
export const live = {
  time: 0,
  pointer: { x: 0, y: -100, z: 0, active: 0 },
  flowerHeads: [],     // [{ x, y, z, type, scale }] — butterflies land on these, clicks pick them
  headSets: {},
  input: { joy: { x: 0, y: 0 }, lift: 0 }, // on-screen joystick and up / down buttons
  birds: [],           // tappable cockatiels { pos, r, tap }
  frames: [],          // gallery photo frames (for clicks and the camera)
  visit: { phase: 'idle', next: 38, x: 0, z: 0, st: null }, // the rabbit that comes to say hi
}
export function setHeads(key, list) {
  live.headSets[key] = list
  live.flowerHeads = Object.values(live.headSets).flat()
}
// handy for testing in the browser console: __live.visit.next = 0 brings the rabbit right away
if (typeof window !== 'undefined') { window.__live = live; window.__valley = useValley }
