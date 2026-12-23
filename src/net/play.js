// Things to do together: become partners, then play-fight, dance, hug, race, play tag…
// Nothing happens to anyone without their yes: every activity starts with an invitation that
// the other player accepts. Punches and kicks only land on someone who agreed to a play-fight.
import { create } from 'zustand'
import { live, useValley } from '../store'
import { useNet, onDirect, onPeers, sendTo, setEmote, pushFeed } from './net'
import { EMOTE } from './Anime'
import { sfx } from '../audio/ambience'
import { record } from './score'
import { keepItem } from './keep'
import { animalEvent, hash } from '../world/shared'
import { heightAt } from '../world/terrain'

export const ACTS = {
  pair: { icon: '💞', name: 'Be partners', ask: 'wants to be your partner' },
  fight: { icon: '🥊', name: 'Play-fight', ask: 'wants a play-fight (punch & kick!)' },
  dance: { icon: '💃', name: 'Dance', ask: 'wants to dance with you' },
  high5: { icon: '🙌', name: 'High five', ask: 'wants a high five' },
  hug: { icon: '🤗', name: 'Hug', ask: 'wants to give you a hug' },
  race: { icon: '🏁', name: 'Race', ask: 'challenges you to a race' },
  tag: { icon: '🏃', name: 'Tag', ask: 'wants to play tag' },
  rps: { icon: '✊', name: 'Rock paper scissors', ask: 'wants to play rock paper scissors' },
  sit: { icon: '🌸', name: 'Sit together', ask: 'wants to sit with you' },
  hands: { icon: '🤝', name: 'Hold hands', ask: 'wants to hold your hand and walk together' },
  plant: { icon: '🌷', name: 'Plant a flower', ask: 'wants to plant a flower with you' },
  stars: { icon: '🌌', name: 'Sunset & stars', ask: 'wants to watch the sunset and the stars with you' },
  hide: { icon: '🙈', name: 'Hide & seek', ask: 'wants to play hide and seek (they count, you hide!)' },
  hunt: { icon: '✨', name: 'Flower hunt', ask: 'challenges you to a glowing flower hunt' },
  petals: { icon: '🌸', name: 'Petal fight', ask: 'wants a petal fight (no health, just fun!)' },
  ride: { icon: '🦚', name: 'Fly on a peacock', ask: 'wants to fly on a peacock with you' },
}
export const ACT_LIST = Object.keys(ACTS)
if (typeof window !== 'undefined') queueMicrotask(() => { window.__play = usePlay; window.__playApi = { ask, answer, stopAct, throwPetals, rideAlone, nearestPeacock, keepItem } })
const HP = 100, PUNCH = 8, KICK = 14, TAG_SECS = 60, RACE_LEN = 45
export const HIDE_COUNT = 20, HIDE_SECS = 90, HUNT_N = 19, HUNT_WIN = 10, PETAL_WIN = 10, RIDE_SECS = 24
const myName = () => useNet.getState().me?.name || 'Me'
/** where the other player really is right now (their latest update, not the smoothed drawing) */
const latest = (id) => { const o = live.players.get(id); return o ? { x: o.s[0], z: o.s[2], yaw: o.s[3], speed: o.s[4] } : null }
/** the glowing flowers of a hunt: the same spots for both players */
export function huntSpots(seed, cx, cz) {
  const out = []
  for (let i = 0; i < HUNT_N; i++) {
    const a = hash(seed, i, 1) * Math.PI * 2, r = 7 + Math.sqrt(hash(seed, i, 2)) * 33
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r
    out.push({ x, z, y: heightAt(x, z), c: Math.floor(hash(seed, i, 3) * 5) })
  }
  return out
}

export const usePlay = create((set) => ({
  partner: null,  // id of my partner
  invite: null,   // { from, act, t } someone is asking me
  asking: null,   // { to, act, t } I'm waiting for an answer
  act: null,      // the activity going on: { kind, with, ...state }
  sheet: null,    // the play sheet is open: null | 'all' | an id to show first
  set: (p) => set(p),
}))
const P = () => usePlay.getState()
const nameOf = (id) => live.players.get(id)?.name || 'Someone'
const posOf = (id) => { const o = live.players.get(id); if (!o) return null; const s = o.p || { x: o.s[0], z: o.s[2], yaw: o.s[3] }; return s }
const num = (v, lim = 1e5) => (Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0)
let timers = []
const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id }
const clearTimers = () => { timers.forEach(clearTimeout); timers = [] }
let prevView = null
const thirdPerson = () => { const v = useValley.getState(); if (v.view !== 'third') { prevView = v.view; v.set({ view: 'third' }) } }
const restoreView = () => { if (prevView) { useValley.getState().set({ view: prevView }); prevView = null } }

/* ------------------------------------------------------------------ asking and answering */
export function ask(id, act) {
  if (!ACTS[act] || !live.players.has(id)) return
  if (act === 'pair' && P().partner === id) return
  P().set({ asking: { to: id, act, t: Date.now() }, sheet: null })
  sendTo(id, { k: 'p', a: 'ask', act })
  sfx.pop?.()
  later(() => { const a = P().asking; if (a && a.to === id && a.act === act) { P().set({ asking: null }); pushFeed(nameOf(id), "didn't answer") } }, 20000)
}
export function answer(yes) {
  const inv = P().invite
  if (!inv) return
  P().set({ invite: null })
  sendTo(inv.from, { k: 'p', a: yes ? 'yes' : 'no', act: inv.act })
  if (!yes) return
  if (inv.act === 'pair') becomePartners(inv.from)
  // the one who asked sends 'start' with the details (where the finish line is, who is "it"…)
}
export function unpair() {
  const id = P().partner
  if (!id) return
  sendTo(id, { k: 'p', a: 'unpair' })
  P().set({ partner: null })
  pushFeed(nameOf(id), 'is no longer your partner')
}
export function stopAct(tell = true) {
  const a = P().act
  if (!a) return
  if (tell && a.with) sendTo(a.with, { k: 'p', a: 'end' })
  clearTimers()
  P().set({ act: null })
  setEmote(0); live.freezeUntil = 0
  cleanup(a)
  restoreView()
}
function cleanup(a) {
  if (live.follow) { live.follow = null; live.followRelease = null }
  live.hidden = null
  if (a?.kind === 'stars') { live.skyHold = false; if (a.night0 !== undefined) useValley.getState().set({ night: a.night0 }) }
  if (a?.kind === 'ride') live.riding = null
}
function becomePartners(id) {
  P().set({ partner: id })
  pushFeed(nameOf(id), 'is now your partner 💞')
  sfx.sparkle?.(); setEmote(EMOTE.CHEER, 1.6)
}

/* ------------------------------------------------------------------ starting an activity */
function begin(kind, other, opts, iAsked) {
  clearTimers()
  const me = live.me, o = posOf(other)
  if (!me || !o) return
  const a = { kind, with: other }
  if (P().act) cleanup(P().act)
  // come together: the one who accepted pops over next to the one who asked
  const meet = (gap, side = 0) => {
    // the one who asked turns to the other once they have arrived
    if (iAsked) { const look = () => { const q = posOf(other); if (q && P().act?.with === other) live.face?.(q.x, q.z) }; live.face?.(o.x, o.z); later(look, 450); later(look, 1000); return }
    const fx = Math.sin(o.yaw || 0), fz = Math.cos(o.yaw || 0)
    const x = o.x + fx * gap + fz * side, z = o.z + fz * gap - fx * side
    if (Math.hypot(me.x - x, me.z - z) > 0.6) live.teleport?.(x, z)
    live.face?.(o.x, o.z)
  }
  if (kind === 'fight') { meet(1.3); a.hp = HP; a.foe = HP; a.round = 1; a.cool = 0; thirdPerson() }
  else if (kind === 'dance') { meet(1.6); setEmote(EMOTE.DANCE, 10); thirdPerson(); later(() => stopAct(false), 10000) }
  else if (kind === 'hug') { meet(0.62); setEmote(EMOTE.HUG, 3.5); thirdPerson(); sfx.sparkle?.(); later(() => stopAct(false), 3600) }
  else if (kind === 'high5') { meet(0.95); setEmote(EMOTE.HIGH5, 1.4); thirdPerson(); later(() => sfx.pop?.(), 330); later(() => stopAct(false), 1800) }
  else if (kind === 'sit') { meet(0, iAsked ? 0 : 0.85); later(() => { live.face?.(me.x + Math.sin(o.yaw || 0), me.z + Math.cos(o.yaw || 0)); setEmote(EMOTE.SIT) }, 60); thirdPerson() }
  else if (kind === 'rps') { meet(1.4); a.mine = null; a.theirs = null; a.score = [0, 0] }
  else if (kind === 'race') {
    if (!iAsked) { // stand beside them, facing the same way
      const fx = Math.sin(o.yaw || 0), fz = Math.cos(o.yaw || 0)
      live.teleport?.(o.x + fz * 1.6, o.z - fx * 1.6, o.yaw || 0)
    }
    a.goal = { x: num(opts.gx), z: num(opts.gz) }
    a.phase = 'count'; a.go = Date.now() + 3000
    live.freezeUntil = live.time + 3
    later(() => { const c = P().act; if (c?.kind === 'race') { P().set({ act: { ...c, phase: 'go' } }); sfx.sparkle?.() } }, 3000)
  } else if (kind === 'hands') {
    // the one who asked leads; the other walks on their right, hand in hand
    a.lead = iAsked
    thirdPerson()
    if (iAsked) setEmote(EMOTE.HAND_R)
    else {
      setEmote(EMOTE.HAND_L)
      live.followFrom = live.time
      live.follow = () => {
        const q = latest(other)
        if (!q) return null
        const rx = -Math.cos(q.yaw), rz = Math.sin(q.yaw)
        // a little ahead of their last update, so we stay side by side while walking
        const lead = Math.min(q.speed || 0, 6) * 0.12
        return { x: q.x + rx * 0.62 + Math.sin(q.yaw) * lead, z: q.z + rz * 0.62 + Math.cos(q.yaw) * lead, yaw: q.yaw }
      }
      live.followRelease = () => stopAct()
    }
    live.myGreet = { text: '💕', t: live.time }
  } else if (kind === 'plant') {
    meet(1.05); thirdPerson()
    later(() => setEmote(EMOTE.PLANT, 3.4), 80)
    if (iAsked) later(() => {
      const q = posOf(other), m = live.me
      if (!q || !m || P().act?.kind !== 'plant') return
      keepItem({ type: 'flower', x: +((q.x + m.x) / 2).toFixed(2), z: +((q.z + m.z) / 2).toFixed(2), kind: Math.floor(Math.random() * 8), names: [myName(), nameOf(other)] })
    }, 2600)
    later(() => { sfx.sparkle?.(); live.myGreet = { text: '🌷💕', t: live.time } }, 2700)
    later(() => { stopAct(false); pushFeed('🌷', `You planted a flower with ${nameOf(other)}! It stays in the garden.`) }, 3800)
  } else if (kind === 'stars') {
    // lie down side by side; the sun sets and the stars come out (for the two of us)
    meet(0, iAsked ? 0 : 0.9)
    a.night0 = useValley.getState().night
    live.skyHold = true
    later(() => { live.face?.(me.x + Math.sin(o.yaw || 0), me.z + Math.cos(o.yaw || 0)); setEmote(EMOTE.LIE) }, 60)
    later(() => useValley.getState().set({ night: true }), 900)
    thirdPerson()
  } else if (kind === 'hide') {
    // the one who asked counts; the other hides in the tall flowers
    a.role = iAsked ? 'seek' : 'hide'
    a.phase = 'count'; a.go = Date.now() + HIDE_COUNT * 1000
    if (iAsked) { live.freezeUntil = live.time + HIDE_COUNT; live.hidden = other }
    thirdPerson()
    later(() => { const c = P().act; if (c?.kind === 'hide') { P().set({ act: { ...c, phase: 'seek', end: Date.now() + HIDE_SECS * 1000 } }); sfx.chime?.(true) } }, HIDE_COUNT * 1000)
    later(() => endHide(), (HIDE_COUNT + HIDE_SECS) * 1000)
  } else if (kind === 'hunt') {
    a.seed = num(opts.seed); a.spots = huntSpots(a.seed, num(opts.cx), num(opts.cz))
    a.taken = []; a.mine = 0; a.theirs = 0
    a.phase = 'count'; a.go = Date.now() + 3000
    later(() => { const c = P().act; if (c?.kind === 'hunt') { P().set({ act: { ...c, phase: 'go' } }); sfx.sparkle?.() } }, 3000)
  } else if (kind === 'petals') {
    meet(4); a.mine = 0; a.theirs = 0; a.cool = 0; thirdPerson()
  } else if (kind === 'ride') {
    const seed = Math.floor(num(opts.seed))
    if (!startRide(seed, iAsked ? 0 : 1, a)) return
  } else if (kind === 'tag') {
    a.it = opts.it === 'asker' ? (iAsked ? 'me' : other) : (iAsked ? other : 'me')
    a.end = Date.now() + TAG_SECS * 1000; a.safe = Date.now() + 2500
    later(() => endTag(), TAG_SECS * 1000)
  }
  a.t0 = live.time
  P().set({ act: a, sheet: null })
  pushFeed(ACTS[kind].icon, `${ACTS[kind].name} with ${nameOf(other)}!`)
}

/* ------------------------------------------------------------------ play-fight */
let comboL = false
export function attack(kind) {
  const a = P().act
  if (a?.kind !== 'fight' || a.over) return
  const now = performance.now()
  if (now < a.cool || live.time < (live.freezeUntil || 0)) return
  a.cool = now + (kind === 'kick' ? 650 : 330)
  comboL = !comboL
  setEmote(kind === 'kick' ? EMOTE.KICK : comboL ? EMOTE.PUNCH_L : EMOTE.PUNCH_R, kind === 'kick' ? 0.6 : 0.4)
  sfx.step?.(1)
  // does it land? close enough and roughly in front of me
  setTimeout(() => {
    const c = P().act, me = live.me, o = posOf(a.with)
    if (c?.kind !== 'fight' || c.over || !me || !o) return
    const dx = o.x - me.x, dz = o.z - me.z, d = Math.hypot(dx, dz)
    let ang = Math.atan2(dx, dz) - me.yaw; ang = Math.atan2(Math.sin(ang), Math.cos(ang))
    if (d > (kind === 'kick' ? 2.15 : 1.8) || Math.abs(ang) > 1.2) return
    const dmg = kind === 'kick' ? KICK : PUNCH
    sendTo(a.with, { k: 'p', a: 'hit', dmg, kind, dx: dx / (d || 1), dz: dz / (d || 1) })
    P().set({ act: { ...c, foe: Math.max(0, c.foe - dmg) } }) // shown right away; they confirm their real health
    const ob = live.players.get(a.with); if (ob) { ob.greet = kind === 'kick' ? '💥 KICK!' : '👊 POW!'; ob.greetT = live.time }
    sfx.hit?.(kind === 'kick')
  }, kind === 'kick' ? 220 : 130)
}
function gotHit(from, d) {
  const a = P().act
  if (a?.kind !== 'fight' || a.with !== from || a.over) return
  const dmg = Math.min(20, Math.max(0, Math.floor(num(d.dmg))))
  const hp = Math.max(0, a.hp - dmg)
  const push = d.kind === 'kick' ? 3 : 1.8, dx = num(d.dx, 1), dz = num(d.dz, 1)
  live.knock?.(dx * push, dz * push)
  live.myGreet = { text: d.kind === 'kick' ? '💥 ouch!' : '😣 oof!', t: live.time }
  live.hurtT = live.time
  sfx.hit?.(d.kind === 'kick')
  try { navigator.vibrate?.(d.kind === 'kick' ? 80 : 40) } catch { /* no vibration */ }
  sendTo(from, { k: 'p', a: 'hp', hp })
  if (hp <= 0) {
    setEmote(EMOTE.KO, 3); live.freezeUntil = live.time + 3
    sendTo(from, { k: 'p', a: 'ko' })
    roundOver(false)
    P().set({ act: { ...P().act, hp: 0 } })
  } else { setEmote(EMOTE.HIT, 0.35); P().set({ act: { ...a, hp } }) }
}
function roundOver(won) {
  const a = P().act
  if (!a) return
  P().set({ act: { ...a, over: won ? 'won' : 'lost', wins: (a.wins || 0) + (won ? 1 : 0), losses: (a.losses || 0) + (won ? 0 : 1) } })
  record(nameOf(a.with), won, 'fight')
  if (won) { setEmote(EMOTE.CHEER, 2.5); sfx.sparkle?.() } else later(() => setEmote(EMOTE.SAD, 1.5), 3000)
  // next round after a short break
  later(() => { const c = P().act; if (c?.kind === 'fight') { P().set({ act: { ...c, hp: HP, foe: HP, over: null, round: c.round + 1 } }); setEmote(0); live.freezeUntil = 0 } }, 4500)
}

/* ------------------------------------------------------------------ race and tag (checked every frame) */
export function playTick() {
  const a = P().act, me = live.me
  if (!a || !me) return
  if (a.kind === 'race' && a.phase === 'go' && Math.hypot(me.x - a.goal.x, me.z - a.goal.z) < 2.5) {
    sendTo(a.with, { k: 'p', a: 'won' })
    P().set({ act: { ...a, phase: 'done', winner: 'me' } })
    record(nameOf(a.with), true, 'race')
    setEmote(EMOTE.CHEER, 2.5); sfx.sparkle?.()
    later(() => stopAct(false), 4000)
  }
  if (a.kind === 'tag' && a.it === 'me' && Date.now() > a.safe) {
    const o = posOf(a.with)
    if (o && Math.hypot(o.x - me.x, o.z - me.z) < 1.3) {
      sendTo(a.with, { k: 'p', a: 'tag' })
      P().set({ act: { ...a, it: a.with, safe: Date.now() + 2500 } })
      sfx.pop?.(); live.myGreet = { text: 'Tag! 🫵', t: live.time }
    }
  }
  if ((a.kind === 'sit' || a.kind === 'stars') && me.speed > 0.6 && live.time > (a.t0 || 0) + 1.2) stopAct()
  if (a.kind === 'hands' && !live.players.has(a.with)) stopAct(false)
  if (a.kind === 'hide') hideTick(a, me)
  if (a.kind === 'hunt' && a.phase === 'go') huntTick(a, me)
  // in a fight, standing still: turn to face the other player (easy aiming on a phone)
  if (a.kind === 'fight' && !a.over && me.speed < 0.4 && live.time > (live.freezeUntil || 0)) {
    const o = posOf(a.with)
    if (o) { let d = Math.atan2(o.x - me.x, o.z - me.z) - me.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) > 0.25) live.face?.(o.x, o.z) }
  }
}
function endTag() {
  const a = P().act
  if (a?.kind !== 'tag') return
  const won = a.it !== 'me'
  P().set({ act: { ...a, over: won ? 'won' : 'lost' } })
  record(nameOf(a.with), won, 'tag')
  setEmote(won ? EMOTE.CHEER : EMOTE.SAD, 2.5)
  later(() => stopAct(false), 4000)
}

/* ------------------------------------------------------------------ rock paper scissors */
export const RPS = ['✊', '✋', '✌️']
export function rpsPick(i) {
  const a = P().act
  if (a?.kind !== 'rps' || a.mine !== null) return
  sendTo(a.with, { k: 'p', a: 'rps', c: i })
  P().set({ act: { ...a, mine: i } })
  rpsCheck()
}
function rpsCheck() {
  const a = P().act
  if (a?.kind !== 'rps' || a.mine === null || a.theirs === null || a.result) return
  const r = (a.mine - a.theirs + 3) % 3 // 0 draw, 1 I win, 2 they win
  const score = [...a.score]; if (r === 1) score[0]++; if (r === 2) score[1]++
  P().set({ act: { ...a, result: ['draw', 'won', 'lost'][r], score } })
  if (r) record(nameOf(a.with), r === 1, 'rps')
  if (r === 1) { setEmote(EMOTE.CHEER, 2); sfx.sparkle?.() } else if (r === 2) setEmote(EMOTE.SAD, 1.5)
  later(() => { const c = P().act; if (c?.kind === 'rps') P().set({ act: { ...c, mine: null, theirs: null, result: null } }) }, 2600)
}

/* ------------------------------------------------------------------ hide and seek */
function hideTick(a, me) {
  if (a.phase !== 'seek') return
  if (a.role === 'hide') {
    // keep low in the flowers while standing still
    const e = live.emote.code
    if (me.speed < 0.3 && e !== EMOTE.CROUCH) setEmote(EMOTE.CROUCH)
    else if (me.speed > 0.9 && e === EMOTE.CROUCH) setEmote(0)
    return
  }
  const o = latest(a.with)
  if (o && Math.hypot(o.x - me.x, o.z - me.z) < 2.5) {
    sendTo(a.with, { k: 'p', a: 'found' })
    hideOver(a, true)
  }
}
function hideOver(a, iWon) {
  live.hidden = null
  P().set({ act: { ...a, phase: 'done', over: iWon ? 'won' : 'lost' } })
  record(nameOf(a.with), iWon, 'hide')
  setEmote(iWon ? EMOTE.CHEER : EMOTE.SAD, 2.5); if (iWon) sfx.sparkle?.()
  later(() => stopAct(false), 4500)
}
function endHide() {
  const a = P().act
  if (a?.kind !== 'hide' || a.phase === 'done') return
  hideOver(a, a.role === 'hide') // time's up: the hider wins
}

/* ------------------------------------------------------------------ glowing flower hunt */
function huntTick(a, me) {
  for (let i = 0; i < a.spots.length; i++) {
    if (a.taken.includes(i)) continue
    const p = a.spots[i]
    if (Math.hypot(p.x - me.x, p.z - me.z) < 1.7) {
      const mine = a.mine + 1
      sendTo(a.with, { k: 'p', a: 'got', i })
      sfx.sparkle?.(); live.myGreet = { text: `✨ ${mine}`, t: live.time }
      const c = { ...a, taken: [...a.taken, i], mine }
      if (mine >= HUNT_WIN) { c.phase = 'done'; c.over = 'won'; record(nameOf(a.with), true, 'hunt'); setEmote(EMOTE.CHEER, 2.5); later(() => stopAct(false), 4500) }
      P().set({ act: c })
      return
    }
  }
}
function huntGot(a, i) {
  if (!Number.isInteger(i) || i < 0 || i >= HUNT_N || a.phase === 'done') return
  const theirs = a.theirs + 1, c = { ...a, taken: a.taken.includes(i) ? a.taken : [...a.taken, i], theirs }
  if (theirs >= HUNT_WIN) { c.phase = 'done'; c.over = 'lost'; record(nameOf(a.with), false, 'hunt'); setEmote(EMOTE.SAD, 2); later(() => stopAct(false), 4500) }
  P().set({ act: c })
}

/* ------------------------------------------------------------------ petal fight: throw handfuls of petals, no health */
export function throwPetals() {
  const a = P().act, me = live.me
  if (a?.kind !== 'petals' || a.over || !me) return
  const nowMs = performance.now()
  if (nowMs < a.cool) return
  a.cool = nowMs + 650
  const o = latest(a.with)
  if (!o) return
  live.face?.(o.x, o.z)
  setEmote(EMOTE.THROW, 0.6)
  const d = Math.hypot(o.x - me.x, o.z - me.z)
  // close and standing still: almost always a hit; far or running away: harder
  const chance = d > 16 ? 0 : 0.92 - Math.min(0.45, d * 0.02) - Math.min(0.35, (o.speed || 0) * 0.07)
  const hit = Math.random() < chance
  const tx = hit ? o.x : o.x + (Math.random() - 0.5) * 3, tz = hit ? o.z : o.z + (Math.random() - 0.5) * 3
  sendTo(a.with, { k: 'p', a: 'petal', hit, tx: +tx.toFixed(2), tz: +tz.toFixed(2) })
  flyPetals(me.x, me.z, tx, tz, hit, false)
  later(() => {
    const c = P().act
    if (c?.kind !== 'petals' || c.over || !hit) return
    const mine = c.mine + 1
    const n = { ...c, mine }
    if (mine >= PETAL_WIN) { n.over = 'won'; record(nameOf(c.with), true, 'petals'); setEmote(EMOTE.CHEER, 2.5); sfx.sparkle?.(); later(() => stopAct(false), 4500) }
    P().set({ act: n })
    const ob = live.players.get(c.with); if (ob) { ob.greet = '🌸 hit!'; ob.greetT = live.time }
  }, 600)
}
/** a handful of petals arcing from one spot to another (drawn by the Games component) */
function flyPetals(x0, z0, x1, z1, hit, atMe) {
  live.petals = (live.petals || []).filter((p) => live.time - p.t < 2)
  live.petals.push({ x0, z0, x1, z1, hit, atMe, t: live.time, seed: Math.random() })
  sfx.flutter?.(0.4)
}
function gotPetal(a, d) {
  if (a.over) return
  const ob = posOf(a.with), me = live.me
  if (!ob || !me) return
  const hit = !!d.hit
  flyPetals(ob.x, ob.z, hit ? me.x : num(d.tx), hit ? me.z : num(d.tz), hit, hit)
  if (!hit) return
  later(() => {
    const c = P().act
    if (c?.kind !== 'petals' || c.over) return
    const theirs = c.theirs + 1, n = { ...c, theirs }
    live.myGreet = { text: '🌸 got me!', t: live.time }; live.petalT = live.time
    if (theirs >= PETAL_WIN) { n.over = 'lost'; record(nameOf(c.with), false, 'petals'); setEmote(EMOTE.SAD, 2); later(() => stopAct(false), 4500) }
    P().set({ act: n })
  }, 600)
}

/* ------------------------------------------------------------------ riding a peacock */
/** the peacock nearest to me: { seed, d } (peacocks report where they are in live.pea) */
export function nearestPeacock() {
  const me = live.me
  let best = null
  if (!me || !live.pea) return null
  for (const [seed, p] of Object.entries(live.pea)) {
    if (!p || p.flying) continue
    const d = Math.hypot(p.x - me.x, p.z - me.z)
    if (!best || d < best.d) best = { seed: +seed, d }
  }
  return best
}
/** hop on: seat 0 in front, seat 1 behind. The peacock grows big and flies a long loop for everyone */
function startRide(seed, seat, a) {
  const p = live.pea?.[seed]
  if (!p) return false
  if (seat === 0) animalEvent({ a: 'pea' + seed, kind: 'ride' })
  a.seed = seed; a.seat = seat
  live.riding = { seed, seat }
  setEmote(EMOTE.RIDE)
  live.followFrom = live.time
  live.follow = () => {
    const q = live.pea?.[seed]
    if (!q) return null
    if (!q.riding && live.time - live.followFrom > 3) {
      if (live.riding && !live.riding.ending) { live.riding.ending = true; later(() => { if (P().act?.kind === 'ride') { stopAct(false); pushFeed('🦚', 'What a flight!') } }, 0) }
      return null
    }
    const back = -0.08 - seat * 0.34
    return { x: q.x + Math.sin(q.yaw) * back * q.sc, z: q.z + Math.cos(q.yaw) * back * q.sc, y: q.y + 0.68 * q.sc - 0.42, yaw: q.yaw, snap: true }
  }
  live.followRelease = null // no jumping off mid-air
  thirdPerson()
  sfx.flutter?.(1.6)
  return true
}
/** ride alone: the Ride button when standing next to a peacock */
export function rideAlone() {
  const n = nearestPeacock()
  if (!n || n.d > 5 || P().act) return false
  const a = { kind: 'ride', with: null, solo: true, t0: live.time }
  if (!startRide(n.seed, 0, a)) return false
  P().set({ act: a, sheet: null })
  return true
}

/* ------------------------------------------------------------------ messages from the other player */
onDirect((from, d) => {
  if (d.k !== 'p') return
  const S = P(), a = S.act
  switch (d.a) {
    case 'ask': {
      if (!ACTS[d.act]) return
      if (a || S.invite) { sendTo(from, { k: 'p', a: 'busy' }); return }
      S.set({ invite: { from, act: d.act, t: Date.now() } })
      sfx.chime?.(false)
      try { navigator.vibrate?.(60) } catch { /* no vibration */ }
      later(() => { const i = P().invite; if (i && i.from === from) P().set({ invite: null }) }, 20000)
      return
    }
    case 'yes': {
      const q = S.asking
      if (!q || q.to !== from || q.act !== d.act) return
      S.set({ asking: null })
      if (d.act === 'pair') { becomePartners(from); return }
      // I asked: I decide the details and we both start
      const me = live.me, opts = {}
      if (d.act === 'race' && me) {
        const fx = Math.sin(me.yaw), fz = Math.cos(me.yaw), fx2 = me.x + fz * 0.8, fz2 = me.z - fx * 0.8
        opts.gx = +(fx2 + fx * RACE_LEN).toFixed(1); opts.gz = +(fz2 + fz * RACE_LEN).toFixed(1)
      }
      if (d.act === 'tag') opts.it = 'asker'
      if (d.act === 'hunt' && me) { opts.seed = Math.floor(Math.random() * 1e6); opts.cx = +me.x.toFixed(1); opts.cz = +me.z.toFixed(1) }
      if (d.act === 'ride') { const n = nearestPeacock(); if (!n) { pushFeed('🦚', 'No peacock nearby'); return } opts.seed = n.seed }
      sendTo(from, { k: 'p', a: 'start', act: d.act, ...opts })
      begin(d.act, from, opts, true)
      return
    }
    case 'start': if (ACTS[d.act] && !a) begin(d.act, from, d, false); return
    case 'no': if (S.asking?.to === from) { S.set({ asking: null }); pushFeed(nameOf(from), 'said no thanks 🙂') } return
    case 'busy': if (S.asking?.to === from) { S.set({ asking: null }); pushFeed(nameOf(from), 'is busy right now') } return
    case 'unpair': if (S.partner === from) { S.set({ partner: null }); pushFeed(nameOf(from), 'is no longer your partner') } return
    case 'end': if (a?.with === from) { stopAct(false); pushFeed(nameOf(from), 'stopped the game') } return
    case 'hit': gotHit(from, d); return
    case 'hp': if (a?.kind === 'fight' && a.with === from) S.set({ act: { ...a, foe: Math.max(0, Math.min(HP, num(d.hp))) } }); return
    case 'ko': if (a?.kind === 'fight' && a.with === from && !a.over) { S.set({ act: { ...a, foe: 0 } }); roundOver(true) } return
    case 'won': if (a?.kind === 'race' && a.with === from && a.phase !== 'done') { S.set({ act: { ...a, phase: 'done', winner: from } }); record(nameOf(from), false, 'race'); setEmote(EMOTE.SAD, 2); later(() => stopAct(false), 4000) } return
    case 'tag': if (a?.kind === 'tag' && a.with === from) { S.set({ act: { ...a, it: 'me', safe: Date.now() + 2500 } }); live.myGreet = { text: "I'm it! 😱", t: live.time }; sfx.pop?.() } return
    case 'found': if (a?.kind === 'hide' && a.with === from && a.phase === 'seek' && a.role === 'hide') { hideOver(a, false); live.myGreet = { text: 'Found me! 🙈', t: live.time } } return
    case 'got': if (a?.kind === 'hunt' && a.with === from) huntGot(a, Math.floor(num(d.i))); return
    case 'petal': if (a?.kind === 'petals' && a.with === from) gotPetal(a, d); return
    case 'rps': if (a?.kind === 'rps' && a.with === from && a.theirs === null) { const c = Math.floor(num(d.c)); if (c >= 0 && c < 3) { S.set({ act: { ...a, theirs: c } }); rpsCheck() } } return
  }
})
onPeers((what, id) => {
  if (what !== 'leave' && what !== 'reset') return
  const S = P()
  if (what === 'reset' || S.act?.with === id) stopAct(false)
  if (what === 'reset' || S.partner === id) S.set({ partner: null })
  if (what === 'reset' || S.invite?.from === id) S.set({ invite: null })
  if (what === 'reset' || S.asking?.to === id) S.set({ asking: null })
})
