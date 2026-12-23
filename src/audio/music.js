// A gentle garden song everyone hears in sync. Nothing is streamed: every phone plays the same notes,
// worked out from the shared clock, so beat 1 lands at the same moment for everyone.
import { create } from 'zustand'
import { now, hash } from '../world/shared'
import { live } from '../store'

export const BPM = 84
const SPB = 60 / BPM
export const useMusic = create((set) => ({ on: false, set }))
live.music = { on: false, beat: 0 }

// C major, 8 bars: C G Am F C Em F G (as MIDI roots and chord tones)
const CHORDS = [[48, 52, 55], [43, 50, 55], [45, 52, 57], [41, 48, 53], [48, 52, 55], [40, 47, 52], [41, 48, 53], [43, 50, 55]]
const SCALE = [60, 62, 64, 67, 69, 72, 74, 76] // pentatonic-ish melody notes
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12)

let ctx = null, out = null, timer = null, next = 0, noise = null
function setup() {
  ctx = new (window.AudioContext || window.webkitAudioContext)()
  out = ctx.createGain(); out.gain.value = 0
  const comp = ctx.createDynamicsCompressor()
  // a little room: a short feedback delay
  const dl = ctx.createDelay(1), fb = ctx.createGain(), wet = ctx.createGain()
  dl.delayTime.value = SPB * 0.75; fb.gain.value = 0.28; wet.gain.value = 0.22
  out.connect(comp); out.connect(dl); dl.connect(fb).connect(dl); dl.connect(wet).connect(comp)
  comp.connect(ctx.destination)
  const b = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate), d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  noise = b
}
function note(type, f, t, dur, vol, attack = 0.01) {
  const o = ctx.createOscillator(), g = ctx.createGain()
  o.type = type; o.frequency.value = f
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0005, t + dur)
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05)
}
function kick(t) {
  const o = ctx.createOscillator(), g = ctx.createGain()
  o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.18)
  g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3)
  o.connect(g).connect(out); o.start(t); o.stop(t + 0.35)
}
function shaker(t, v) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
  s.buffer = noise; f.type = 'highpass'; f.frequency.value = 6000
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08)
  s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + 0.1)
}
/** everything that sounds on (half-)beat number h — the same on every phone */
function play(h, t) {
  const beat = Math.floor(h / 2), half = h % 2, bar = Math.floor(beat / 4), inBar = beat % 4
  const ch = CHORDS[bar % 8], section = Math.floor(bar / 8) % 4
  if (!half) {
    if (inBar === 0) { for (const m of ch) note('triangle', hz(m + 12), t, SPB * 4.2, 0.045, 0.4); note('sine', hz(ch[0] - 12), t, SPB * 1.8, 0.16, 0.02) }
    if (inBar === 2) note('sine', hz(ch[0] - 12), t, SPB * 1.6, 0.12, 0.02)
    if (section > 0 && (inBar === 0 || inBar === 2)) kick(t)
  }
  // a music-box arpeggio on the half beats
  const arp = [0, 1, 2, 1][(h + bar) % 4]
  note('sine', hz(ch[arp] + 24), t, 0.5, 0.05)
  if (section > 0) shaker(t, half ? 0.05 : 0.025)
  // the melody: a few notes per bar, chosen by the clock
  if (section !== 1 && hash(bar % 16, h % 8, 5) < (half ? 0.25 : 0.55)) {
    const m = SCALE[Math.floor(hash(bar % 16, h % 8, 6) * SCALE.length)]
    note('triangle', hz(m), t, SPB * 1.4, 0.06, 0.015)
    note('sine', hz(m + 12), t, SPB * 0.9, 0.018, 0.01)
  }
}
function schedule() {
  const T = now(), ahead = 0.35
  const h0 = Math.floor((T / SPB) * 2) + 1
  if (next < h0 - 4 || next > h0 + 8) next = h0 // first run, or the clock jumped
  while (next * SPB / 2 < T + ahead) {
    const at = ctx.currentTime + (next * SPB / 2 - T)
    if (at > ctx.currentTime) play(next, at)
    next++
  }
}

export function setMusic(on) {
  if (on && !ctx) setup()
  if (!ctx) return
  ctx.resume?.()
  useMusic.getState().set({ on })
  live.music.on = on
  out.gain.cancelScheduledValues(ctx.currentTime)
  out.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.4)
  clearInterval(timer); timer = null
  if (on) { next = 0; schedule(); timer = setInterval(schedule, 100) }
  try { localStorage.setItem('garden-music', on ? '1' : '0') } catch { /* */ }
}
export const toggleMusic = () => setMusic(!useMusic.getState().on)
/** the beat everyone is on (for dancing to it) */
export function beatTick() { live.music.beat = now() / SPB }
