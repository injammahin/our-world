// Things to do together: become partners, then play-fight, dance, hug, race, play tag…
// Nothing happens to anyone without their yes: every activity starts with an invitation that
// the other player accepts. Punches and kicks only land on someone who agreed to a play-fight.
import { create } from 'zustand'
import { live, useValley } from '../store'
import { useNet, onDirect, onPeers, sendTo, setEmote, pushFeed } from './net'
import { EMOTE } from './Anime'
import { sfx } from '../audio/ambience'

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
}
export const ACT_LIST = Object.keys(ACTS)
if (typeof window !== 'undefined') queueMicrotask(() => { window.__play = usePlay })
const HP = 100, PUNCH = 8, KICK = 14, TAG_SECS = 60, RACE_LEN = 45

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
  if (tell) sendTo(a.with, { k: 'p', a: 'end' })
  clearTimers()
  P().set({ act: null })
  setEmote(0); live.freezeUntil = 0
  restoreView()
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
  } else if (kind === 'tag') {
    a.it = opts.it === 'asker' ? (iAsked ? 'me' : other) : (iAsked ? other : 'me')
    a.end = Date.now() + TAG_SECS * 1000; a.safe = Date.now() + 2500
    later(() => endTag(), TAG_SECS * 1000)
  }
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
  if (a.kind === 'sit' && me.speed > 0.6) stopAct()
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
  if (r === 1) { setEmote(EMOTE.CHEER, 2); sfx.sparkle?.() } else if (r === 2) setEmote(EMOTE.SAD, 1.5)
  later(() => { const c = P().act; if (c?.kind === 'rps') P().set({ act: { ...c, mine: null, theirs: null, result: null } }) }, 2600)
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
    case 'won': if (a?.kind === 'race' && a.with === from && a.phase !== 'done') { S.set({ act: { ...a, phase: 'done', winner: from } }); setEmote(EMOTE.SAD, 2); later(() => stopAct(false), 4000) } return
    case 'tag': if (a?.kind === 'tag' && a.with === from) { S.set({ act: { ...a, it: 'me', safe: Date.now() + 2500 } }); live.myGreet = { text: "I'm it! 😱", t: live.time }; sfx.pop?.() } return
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
