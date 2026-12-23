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
    // fewer birds sing in the rain or snow
    timers.push(setTimeout(chirp, (1500 + Math.random() * 5500) * (1 + wx.rain * 4 + wx.snow * 2)))
  }
  timers.push(setTimeout(chirp, 800))

}

/* ------------------------------------------------------------------ weather you can hear */
const wx = { rain: 0, snow: 0, breeze: 0, nodes: null }
function buildWeather() {
  const white = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = white.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const src = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random()); return s }
  // rain: a soft hiss of countless drops, a low patter on the leaves, and single drops close by
  const hiss = src(white), hf = ctx.createBiquadFilter(), hg = ctx.createGain()
  hf.type = 'bandpass'; hf.frequency.value = 4200; hf.Q.value = 0.6; hg.gain.value = 0
  hiss.connect(hf).connect(hg).connect(master)
  const pat = src(white), pf = ctx.createBiquadFilter(), pg = ctx.createGain()
  pf.type = 'lowpass'; pf.frequency.value = 900; pg.gain.value = 0
  pat.connect(pf).connect(pg).connect(master)
  // snow and breeze: a deep, hushed wind
  const hush = src(noiseBuffer(ctx)), sf = ctx.createBiquadFilter(), sg = ctx.createGain()
  sf.type = 'lowpass'; sf.frequency.value = 320; sg.gain.value = 0
  hush.connect(sf).connect(sg).connect(master)
  lfo(ctx, 0.07, 140, sf.frequency)
  wx.nodes = { hg, pg, sg }
  const drop = () => {
    if (wx.rain > 0.05) {
      const n = 1 + Math.floor(wx.rain * 3)
      for (let i = 0; i < n; i++) {
        const t = ctx.currentTime + Math.random() * 0.2, f = 1800 + Math.random() * 3500
        tone('sine', f, f * 0.55, t, 0.03, 0.02 * wx.rain, Math.random() * 1.6 - 0.8)
      }
    }
    timers.push(setTimeout(drop, 60 + Math.random() * 120))
  }
  drop()
}
/** the sky's sound: kind = 'clear' | 'drift' | 'rain' | 'snow', amt 0..1 */
export function setWeatherSound(kind, amt) {
  wx.rain = kind === 'rain' ? amt : 0; wx.snow = kind === 'snow' ? amt : 0; wx.breeze = kind === 'drift' ? amt : 0
  if (!ctx || !wx.nodes) return
  const t = ctx.currentTime, n = wx.nodes
  n.hg.gain.setTargetAtTime(wx.rain * 0.09, t, 1.5)
  n.pg.gain.setTargetAtTime(wx.rain * 0.16, t, 1.5)
  n.sg.gain.setTargetAtTime(wx.snow * 0.22 + wx.breeze * 0.08, t, 2)
}

export function setAmbience(on) {
  if (on && !ctx) { build(); buildWeather(); setWeatherSound(wx.rain ? 'rain' : wx.snow ? 'snow' : wx.breeze ? 'drift' : 'clear', Math.max(wx.rain, wx.snow, wx.breeze)) }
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

/** a voiced sound: an oscillator following a pitch contour, shaped by one or two formant filters */
function voice(type, contour, t, dur, peak, pan, f1, q = 3, f2 = 0) {
  const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner(), bp = ctx.createBiquadFilter()
  o.type = type
  contour.forEach(([f, at], i) => (i ? o.frequency.exponentialRampToValueAtTime(f, t + at) : o.frequency.setValueAtTime(f, t)))
  bp.type = 'bandpass'; bp.frequency.value = f1; bp.Q.value = q
  p.pan.value = pan
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.03, dur * 0.2))
  g.gain.setValueAtTime(peak, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(bp).connect(g).connect(p).connect(master)
  if (f2) { const b2 = ctx.createBiquadFilter(); b2.type = 'bandpass'; b2.frequency.value = f2; b2.Q.value = q; o.connect(b2).connect(g) }
  o.start(t); o.stop(t + dur + 0.05)
}
let hitBuf = null
function noiseHit(t, dur, peak, f) {
  if (!hitBuf) { hitBuf = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate); const d = hitBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 }
  const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain()
  src.buffer = hitBuf; bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 1.2
  g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(bp).connect(g).connect(master); src.start(t); src.stop(t + dur + 0.02)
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
  /** pink cockatoo: a cheeky two-part squawk, softened so it stays cute */
  cockatoo(pan = 0) {
    if (!ready()) return
    const t = ctx.currentTime + 0.02
    voice('sawtooth', [[1100, 0], [1500, 0.06], [1250, 0.16]], t, 0.18, 0.04, pan, 2200, 4)
    voice('sawtooth', [[1300, 0], [1700, 0.05], [1100, 0.2]], t + 0.24, 0.22, 0.035, pan, 2400, 4)
  },
  /** hornbill: a deep, hollow "kok-kok-kok" */
  hornbill(pan = 0) {
    if (!ready()) return
    const t = ctx.currentTime + 0.02
    for (let i = 0; i < 3; i++) voice('square', [[420, 0], [330, 0.09]], t + i * 0.2, 0.11, 0.05, pan, 700, 3)
  },
  /** sparrows (chorui): bright little cheeps */
  sparrow(pan = 0) {
    if (!ready()) return
    const t = ctx.currentTime + 0.02, n = 2 + Math.floor(Math.random() * 4)
    for (let i = 0; i < n; i++) { const f = 3600 + Math.random() * 900; tone('sine', f, f * 0.72, t + i * (0.11 + Math.random() * 0.05), 0.06, 0.04, pan + (Math.random() - 0.5) * 0.4) }
  },
  /** peacock: the famous ringing "kee-AWW" (twice) */
  peacock(pan = 0) {
    if (!ready()) return
    const t = ctx.currentTime + 0.02
    for (let k = 0; k < 2; k++) {
      const s = t + k * 0.75
      voice('sawtooth', [[780, 0], [1150, 0.12]], s, 0.16, 0.035, pan, 1600, 5)
      voice('sawtooth', [[1250, 0], [1100, 0.1], [700, 0.36]], s + 0.18, 0.4, 0.045, pan, 1400, 5)
    }
  },
  /** kitten: a soft "mew" */
  meow() {
    if (!ready()) return
    const t = ctx.currentTime + 0.02, b = 620 + Math.random() * 120
    voice('sawtooth', [[b, 0], [b * 1.45, 0.16], [b * 1.3, 0.3], [b * 0.85, 0.55]], t, 0.6, 0.05, 0, 1300, 3, 2600)
  },
  /** puppy: two happy yips */
  bark() {
    if (!ready()) return
    const t = ctx.currentTime + 0.02
    for (let i = 0; i < 2; i++) {
      const s = t + i * 0.22
      voice('sawtooth', [[520, 0], [720, 0.03], [420, 0.12]], s, 0.13, 0.08, 0.2, 1100, 2.5)
      noiseHit(s, 0.06, 0.05, 1500)
    }
  },
  /** a cartoon punch / kick landing: a thump and a slap */
  hit(big = false) {
    if (!ready()) return
    const t = ctx.currentTime
    tone('sine', big ? 150 : 210, 55, t, big ? 0.22 : 0.15, big ? 0.22 : 0.16)
    noiseHit(t, big ? 0.12 : 0.08, big ? 0.16 : 0.11, big ? 900 : 1400)
  },
  /** duck: a nasal "quack-quack" */
  quack(pan = 0) {
    if (!ready()) return
    const t = ctx.currentTime + 0.02
    for (let i = 0; i < 2; i++) voice('sawtooth', [[480, 0], [560, 0.04], [380, 0.16]], t + i * 0.24, 0.17, 0.06, pan, 1100, 6, 2300)
  },
  /** hen: a busy little "buk-buk-bugawk" */
  cluck(pan = 0) {
    if (!ready()) return
    const t = ctx.currentTime + 0.02
    for (let i = 0; i < 3; i++) voice('square', [[520, 0], [440, 0.06]], t + i * 0.13, 0.07, 0.035, pan, 1000, 4)
    voice('sawtooth', [[600, 0], [900, 0.1], [700, 0.3]], t + 0.45, 0.32, 0.04, pan, 1300, 4)
  },
  /** lamb: a wobbly little "baa" */
  baa(pan = 0) {
    if (!ready()) return
    const t = ctx.currentTime + 0.02
    voice('sawtooth', [[520, 0], [560, 0.1], [500, 0.5]], t, 0.6, 0.05, pan, 1500, 14, 2400)
  },
  /** piglet: two snuffly oinks */
  oink(pan = 0) {
    if (!ready()) return
    const t = ctx.currentTime + 0.02
    for (let i = 0; i < 2; i++) { voice('square', [[260, 0], [320, 0.05], [220, 0.14]], t + i * 0.2, 0.16, 0.05, pan, 800, 3); noiseHit(t + i * 0.2, 0.08, 0.03, 600) }
  },
  /** panda / fox / reindeer: a soft, cute squeak */
  squeak(pan = 0) {
    if (!ready()) return
    const t = ctx.currentTime + 0.02
    voice('sine', [[900, 0], [1300, 0.08], [1000, 0.2]], t, 0.25, 0.05, pan, 2400, 6)
  },
  /** a soft footstep in grass (k: 0 walking .. 1 running) */
  step(k = 0) {
    if (!ready()) return
    const t = ctx.currentTime
    noiseHit(t, 0.07 + k * 0.03, 0.035 + k * 0.03, 900 + Math.random() * 500)
    noiseHit(t + 0.012, 0.05, 0.02 + k * 0.02, 3200 + Math.random() * 800)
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
