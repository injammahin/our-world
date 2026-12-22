// Synthesised garden ambience (no audio files): wind, rustling leaves and distant birdsong.
// Created only after a user gesture, as browsers require.
let ctx = null, master = null, timers = []

function noiseBuffer(c, seconds = 3) {
  const b = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate)
  const d = b.getChannelData(0)
  let last = 0
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1
    last = (last + 0.02 * w) / 1.02 // brown-ish noise
    d[i] = last * 3.5
  }
  return b
}
function loopNoise(c, buf) {
  const s = c.createBufferSource()
  s.buffer = buf
  s.loop = true
  s.start(0, Math.random() * 2)
  return s
}
function lfo(c, freq, depth, target, offset = 0) {
  const o = c.createOscillator(), g = c.createGain()
  o.frequency.value = freq
  g.gain.value = depth
  o.connect(g).connect(target)
  o.start(c.currentTime + offset)
}

function build() {
  ctx = new (window.AudioContext || window.webkitAudioContext)()
  master = ctx.createGain()
  master.gain.value = 0
  master.connect(ctx.destination)
  const nb = noiseBuffer(ctx)

  // wind: low-passed noise whose brightness and loudness breathe slowly
  const wind = loopNoise(ctx, nb), wf = ctx.createBiquadFilter(), wg = ctx.createGain()
  wf.type = 'lowpass'; wf.frequency.value = 420; wg.gain.value = 0.22
  wind.connect(wf).connect(wg).connect(master)
  lfo(ctx, 0.06, 260, wf.frequency); lfo(ctx, 0.045, 0.12, wg.gain, 1.3)

  // leaves rustling: a light, high, breathy layer
  const rust = loopNoise(ctx, nb), hp = ctx.createBiquadFilter(), rg = ctx.createGain()
  hp.type = 'highpass'; hp.frequency.value = 2600; rg.gain.value = 0.03
  rust.connect(hp).connect(rg).connect(master)
  lfo(ctx, 0.09, 0.025, rg.gain, 0.6)

  // birds: little chirp phrases from random directions
  const chirp = () => {
    const t0 = ctx.currentTime, notes = 2 + Math.floor(Math.random() * 5), base = 2400 + Math.random() * 2200
    const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 2 - 1; p.connect(master)
    for (let i = 0; i < notes; i++) {
      const t = t0 + i * (0.09 + Math.random() * 0.08), o = ctx.createOscillator(), g = ctx.createGain()
      const f = base * (0.85 + Math.random() * 0.4)
      o.type = 'sine'
      o.frequency.setValueAtTime(f, t)
      o.frequency.exponentialRampToValueAtTime(f * (Math.random() < 0.5 ? 1.45 : 0.7), t + 0.07)
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.045, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085)
      o.connect(g).connect(p); o.start(t); o.stop(t + 0.1)
    }
    timers.push(setTimeout(chirp, 1500 + Math.random() * 5500))
  }
  timers.push(setTimeout(chirp, 800))

}

export function setAmbience(on) {
  if (on && !ctx) build()
  if (!ctx) return
  if (on) ctx.resume()
  const t = ctx.currentTime
  master.gain.cancelScheduledValues(t)
  master.gain.setValueAtTime(master.gain.value, t)
  master.gain.linearRampToValueAtTime(on ? 0.9 : 0, t + 1.5)
}

/* ---------------------------------------------------------------- cute sound effects (all synthesised) */
let on = false, cricketGain = null, nightLevel = 0, flapBuf = null, recDest = null
const ready = () => ctx && on
function env(g, t, peak, a, d) {
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d)
}
function tone(type, f0, f1, t, dur, peak, pan = 0, dest = master) {
  const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner()
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur)
  p.pan.value = pan; env(g, t, peak, Math.min(0.02, dur * 0.3), dur)
  o.connect(g).connect(p).connect(dest); o.start(t); o.stop(t + dur + 0.05)
}
export const sfx = {
  /** a cockatiel: a rising "wheee" then the cheeky "wit-wooo" wolf whistle, sometimes a chirpy trill */
  cockatiel(pan = 0) {
    if (!ready()) return
    const t = ctx.currentTime + 0.02, r = Math.random()
    if (r < 0.45) {
      tone('sine', 1500, 2900, t, 0.22, 0.05, pan); tone('sine', 2600, 1300, t + 0.3, 0.42, 0.05, pan)
    } else if (r < 0.8) {
      for (let i = 0; i < 4; i++) tone('triangle', 2900 + i * 120, 3500 + i * 90, t + i * 0.075, 0.05, 0.03, pan)
    } else {
      tone('sine', 1900, 2500, t, 0.12, 0.045, pan); tone('sine', 2500, 2100, t + 0.14, 0.12, 0.04, pan); tone('sine', 2100, 3100, t + 0.28, 0.18, 0.045, pan)
    }
  },
  /** the bunny's voice: a tiny squeaky blip per letter, like a little animal babbling */
  babble(ch) {
    if (!ready() || !/[a-z0-9]/i.test(ch)) return
    const t = ctx.currentTime, f = 620 + ((ch.toLowerCase().charCodeAt(0) * 37) % 11) * 42 + Math.random() * 30
    const o = ctx.createOscillator(), g = ctx.createGain(), bp = ctx.createBiquadFilter()
    o.type = 'square'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.25, t + 0.05)
    bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 3
    env(g, t, 0.035, 0.006, 0.055); o.connect(bp).connect(g).connect(master); o.start(t); o.stop(t + 0.08)
  },
  /** soft hop: a little boing */
  hop() { if (ready()) tone('sine', 300, 520, ctx.currentTime, 0.09, 0.03) },
  /** bubble pop when the bunny starts talking */
  pop() { if (ready()) { tone('sine', 500, 1400, ctx.currentTime, 0.07, 0.06); tone('sine', 1800, 2400, ctx.currentTime + 0.05, 0.05, 0.02) } },
  /** magical arpeggio: up for night, down for day */
  chime(toNight) {
    if (!ready()) return
    const notes = [1046, 1318, 1568, 2093, 2637], t = ctx.currentTime
    ;(toNight ? notes : [...notes].reverse()).forEach((f, i) => { tone('sine', f, f, t + i * 0.11, 1.1, 0.04, (i - 2) * 0.25); tone('sine', f * 2, f * 2, t + i * 0.11, 0.5, 0.01) })
  },
  /** a shooting star: a quick sparkling swish */
  shoot() { if (ready()) { const t = ctx.currentTime; tone('sine', 4200, 1800, t, 0.5, 0.018, 0.6); tone('triangle', 6000, 3000, t + 0.05, 0.35, 0.008, 0.4) } },
  /** fireflies gather and write her name: a slow twinkly glissando */
  sparkle() { if (ready()) { const t = ctx.currentTime; for (let i = 0; i < 14; i++) tone('sine', 1400 + i * 160, 1400 + i * 160, t + i * 0.13, 0.6, 0.02, Math.sin(i) * 0.6) } },
  /** wings: a quick train of soft feathery whooshes as a bird takes off (k < 1: a short landing flutter) */
  flutter(k = 1) {
    if (!ready()) return
    if (!flapBuf) { flapBuf = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate); const d = flapBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2) }
    const n = Math.round(9 * k), t0 = ctx.currentTime
    for (let i = 0; i < n; i++) {
      const t = t0 + i * (0.06 + i * 0.004), src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain()
      src.buffer = flapBuf; bp.type = 'bandpass'; bp.frequency.value = 900 + Math.random() * 700; bp.Q.value = 0.9
      g.gain.value = 0.22 * (1 - i / (n + 2))
      src.connect(bp).connect(g).connect(master); src.start(t)
    }
  },
  /** her click on a photo: a warm music-box note */
  bell() { if (ready()) { const t = ctx.currentTime; tone('sine', 880, 880, t, 1.4, 0.05); tone('sine', 1320, 1320, t + 0.12, 1.2, 0.03) } },
}

/** crickets fade in at night */
export function setNightSound(n) {
  nightLevel = n
  if (cricketGain) cricketGain.gain.setTargetAtTime(n * 0.05, ctx.currentTime, 0.5)
}
function crickets() {
  cricketGain = ctx.createGain(); cricketGain.gain.value = nightLevel * 0.05; cricketGain.connect(master)
  const chirp = () => {
    const t = ctx.currentTime, pan = Math.random() * 1.6 - 0.8
    for (let i = 0; i < 3; i++) tone('sine', 4400, 4500, t + i * 0.045, 0.025, 0.5, pan, cricketGain)
    setTimeout(chirp, 260 + Math.random() * 700)
  }
  chirp()
}
export function setSound(v) {
  on = v
  setAmbience(v)
  if (v && ctx && !cricketGain) crickets()
}

/** an audio stream of everything the garden plays, for screen recordings */
export function getAudioStream() {
  if (!ctx) setSound(true)
  if (!ctx.createMediaStreamDestination) return null
  if (!recDest) { recDest = ctx.createMediaStreamDestination(); master.connect(recDest) }
  return recDest.stream
}
