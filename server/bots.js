// Practice friends for testing the live garden on your own computer.
//   npm run live        (one terminal: the garden + live server on http://localhost:5200)
//   npm run bots        (another terminal: 4 friends join)
// They walk around near you, say hi, accept your invitations and really play: they fight back,
// race, play tag and rock paper scissors, dance, hug, sit with you. Now and then one invites you.
// (They can't talk: voice needs two real browsers or phones.)
// Options: npm run bots -- 3        (how many)   --url ws://localhost:8080/live   (another server)
import WebSocket from 'ws'
import { heightAt } from '../src/world/terrain.js'

const args = process.argv.slice(2)
const COUNT = Math.max(1, Math.min(8, Number(args.find((a) => /^\d+$/.test(a))) || 4))
const URL = args[args.indexOf('--url') + 1] && args.includes('--url') ? args[args.indexOf('--url') + 1] : `ws://localhost:${process.env.PORT || 5200}/live`
const NAMES = ['Mira', 'Leo', 'Sakura', 'Rafi', 'Nina', 'Kai', 'Lumi', 'Omar']
const ACTS = ['fight', 'dance', 'high5', 'hug', 'race', 'tag', 'rps', 'sit', 'hands', 'plant', 'stars', 'hide', 'hunt', 'petals']
const E = { WAVE: 1, DANCE: 2, SIT: 3, HUG: 4, HIGH5: 5, PUNCH_L: 6, PUNCH_R: 7, KICK: 8, KO: 9, CHEER: 10, HIT: 11, SAD: 12, HAND_L: 13, HAND_R: 14, LIE: 15, CROUCH: 16, THROW: 17, RIDE: 18, PLANT: 19 }
// the same glowing flower spots as the game (see huntSpots in src/net/play.js)
const hash = (a, b = 0, c = 0) => { const h = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453123; return h - Math.floor(h) }
const huntSpots = (seed, cx, cz) => Array.from({ length: 19 }, (_, i) => { const a = hash(seed, i, 1) * Math.PI * 2, r = 7 + Math.sqrt(hash(seed, i, 2)) * 33; return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r } })
const botIds = new Set()
const rnd = (a, b) => a + Math.random() * (b - a)
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a))

function bot(i) {
  const name = NAMES[i % NAMES.length], avatar = (i * 5 + 3) % 24
  const b = { id: 0, x: rnd(-6, 6), z: 30 + rnd(-6, 6), yaw: rnd(0, 6.28), speed: 0, emote: 0, emoteUntil: 0, players: new Map(), act: null, partner: null, goal: null, nextIdea: Date.now() + rnd(4000, 9000), nextInvite: Date.now() + rnd(40000, 90000), asking: null }
  let ws
  const send = (m) => ws?.readyState === 1 && ws.send(JSON.stringify(m))
  const to = (id, d) => send({ t: 'to', to: id, d })
  const now = () => Date.now()
  const emote = (code, secs = 0) => { b.emote = code; b.emoteUntil = secs ? now() + secs * 1000 : 0 }
  const human = () => { for (const [id, p] of b.players) if (!botIds.has(id)) return { id, ...p }; return null }
  const pos = (id) => b.players.get(id)
  const face = (x, z) => { b.yaw = Math.atan2(x - b.x, z - b.z) }
  const say = (g) => send({ t: 'greet', g })
  const log = (...a) => console.log(`[${name}]`, ...a)

  function connect() {
    ws = new WebSocket(URL)
    ws.on('open', () => send({ t: 'hello', name, avatar }))
    ws.on('message', (raw) => {
      let m; try { m = JSON.parse(raw) } catch { return }
      if (m.t === 'welcome') { b.id = m.id; botIds.add(m.id); for (const p of m.players) b.players.set(p.id, { name: p.name, s: p.s }); log('joined the garden') }
      else if (m.t === 'join') b.players.set(m.id, { name: m.name, s: m.s })
      else if (m.t === 'leave') { b.players.delete(m.id); if (b.act?.with === m.id) b.act = null; if (b.partner === m.id) b.partner = null }
      else if (m.t === 'tick') for (const [id, ...s] of m.p) { const p = b.players.get(id); if (p) p.s = s }
      else if (m.t === 'to') gotMsg(m.from, m.d || {})
    })
    ws.on('close', () => { botIds.delete(b.id); setTimeout(connect, 2000) })
    ws.on('error', () => {})
  }

  /* ---- answering the real player ---- */
  function gotMsg(from, d) {
    if (d.k === 'v') { if (d.a === 'sdp') to(from, { k: 'v', a: 'off' }); return } // no voice for bots
    if (d.k !== 'p') return
    const a = b.act
    switch (d.a) {
      case 'ask':
        if (a) { to(from, { k: 'p', a: 'busy' }); return }
        if (d.act === 'ride') { setTimeout(() => to(from, { k: 'p', a: 'no', act: d.act }), 800); log("can't ride peacocks (no eyes to see them!)"); return }
        log(`got an invitation: ${d.act} → yes!`)
        setTimeout(() => { to(from, { k: 'p', a: 'yes', act: d.act }); if (d.act === 'pair') { b.partner = from; emote(E.CHEER, 1.6) } }, rnd(700, 1600))
        return
      case 'yes': {
        if (b.asking?.to !== from || b.asking.act !== d.act) return
        b.asking = null
        if (d.act === 'pair') { b.partner = from; emote(E.CHEER, 1.6); return }
        const opts = {}
        if (d.act === 'race') { const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw); opts.gx = +(b.x + fz * 0.8 + fx * 45).toFixed(1); opts.gz = +(b.z - fx * 0.8 + fz * 45).toFixed(1) }
        if (d.act === 'tag') opts.it = 'asker'
        if (d.act === 'hunt') { opts.seed = Math.floor(Math.random() * 1e6); opts.cx = +b.x.toFixed(1); opts.cz = +b.z.toFixed(1) }
        to(from, { k: 'p', a: 'start', act: d.act, ...opts })
        begin(d.act, from, opts, true)
        return
      }
      case 'no': case 'busy': if (b.asking?.to === from) { b.asking = null; emote(E.SAD, 1.5) } return
      case 'start': if (!a) begin(d.act, from, d, false); return
      case 'end': if (a?.with === from) { b.act = null; emote(0) } return
      case 'unpair': if (b.partner === from) b.partner = null; return
      case 'hit': {
        if (a?.kind !== 'fight' || a.with !== from || a.over) return
        const dmg = Math.min(20, Math.max(0, Math.floor(d.dmg) || 0))
        a.hp = Math.max(0, a.hp - dmg)
        const push = d.kind === 'kick' ? 1.3 : 0.8
        b.x += (Number(d.dx) || 0) * push; b.z += (Number(d.dz) || 0) * push
        to(from, { k: 'p', a: 'hp', hp: a.hp })
        if (a.hp <= 0) { emote(E.KO, 3); a.over = 'lost'; a.stunned = now() + 3000; to(from, { k: 'p', a: 'ko' }); log('knocked out! 😵'); setTimeout(() => nextRound(a), 4500) }
        else emote(E.HIT, 0.35)
        return
      }
      case 'ko': if (a?.kind === 'fight' && a.with === from && !a.over) { a.over = 'won'; emote(E.CHEER, 2.5); log('won the round 🏆'); setTimeout(() => nextRound(a), 4500) } return
      case 'won': if (a?.kind === 'race' && a.with === from) { a.done = true; emote(E.SAD, 2); setTimeout(() => { if (b.act === a) b.act = null }, 4000) } return
      case 'tag': if (a?.kind === 'tag' && a.with === from) { a.it = 'me'; a.safe = now() + 2500; say(6) } return
      case 'found': if (a?.kind === 'hide' && a.with === from) { a.done = true; emote(E.SAD, 2); log('found! 🙈'); setTimeout(() => { if (b.act === a) b.act = null }, 4500) } return
      case 'got': if (a?.kind === 'hunt' && a.with === from) { const i = Math.floor(d.i); if (!a.taken.includes(i)) a.taken.push(i); if (++a.theirs >= 10) { a.done = true; emote(E.SAD, 2); setTimeout(() => { if (b.act === a) b.act = null }, 4500) } } return
      case 'petal': if (a?.kind === 'petals' && a.with === from && d.hit) { setTimeout(() => { if (b.act === a && ++a.theirs >= 10) { a.done = true; emote(E.SAD, 2); setTimeout(() => { if (b.act === a) b.act = null }, 4500) } }, 600) } return
      case 'rps': if (a?.kind === 'rps' && a.with === from) { a.theirs = Number(d.c); rpsCheck(a) } return
    }
  }
  function nextRound(a) { if (b.act === a) { a.hp = 100; a.over = null; emote(0) } }
  function rpsCheck(a) {
    if (a.mine == null || a.theirs == null) return
    const r = (a.mine - a.theirs + 3) % 3
    if (r === 1) emote(E.CHEER, 2); else if (r === 2) emote(E.SAD, 1.5)
    setTimeout(() => { if (b.act === a) { a.mine = a.theirs = null; a.pickAt = now() + rnd(1000, 2500) } }, 2600)
  }

  /* ---- starting something together ---- */
  function begin(kind, other, opts, iAsked) {
    const o = pos(other)?.s
    if (!o) return
    const a = { kind, with: other, start: now() }
    const meet = (gap, side = 0) => {
      if (!iAsked) { const fx = Math.sin(o[3]), fz = Math.cos(o[3]); b.x = o[0] + fx * gap + fz * side; b.z = o[2] + fz * gap - fx * side }
      face(o[0], o[2])
    }
    if (kind === 'fight') { meet(1.3); a.hp = 100; a.nextHit = now() + rnd(900, 1600) }
    else if (kind === 'dance') { meet(1.6); emote(E.DANCE, 10); a.until = now() + 10000 }
    else if (kind === 'hug') { meet(0.62); emote(E.HUG, 3.5); a.until = now() + 3600 }
    else if (kind === 'high5') { meet(0.95); emote(E.HIGH5, 1.4); a.until = now() + 1800 }
    else if (kind === 'sit') { meet(0, iAsked ? 0 : 0.85); b.yaw = o[3]; emote(E.SIT); a.until = now() + 25000 }
    else if (kind === 'rps') { meet(1.4); a.mine = a.theirs = null; a.pickAt = now() + rnd(1200, 2500) }
    else if (kind === 'race') {
      if (!iAsked) { const fx = Math.sin(o[3]), fz = Math.cos(o[3]); b.x = o[0] + fz * 1.6; b.z = o[2] - fx * 1.6; b.yaw = o[3] }
      a.goal = { x: Number(opts.gx), z: Number(opts.gz) }; a.go = now() + 3000; a.pace = rnd(4.2, 5.6)
    } else if (kind === 'hands') {
      // the real player asked: walk on their right, hand in hand (or lead, if the bot asked)
      a.lead = iAsked; emote(iAsked ? E.HAND_R : E.HAND_L); a.until = now() + 60000
    } else if (kind === 'plant') { meet(1.05); emote(E.PLANT, 3.4); a.until = now() + 3800 }
    else if (kind === 'stars') { meet(0, iAsked ? 0 : 0.9); b.yaw = o[3]; emote(E.LIE); a.until = now() + 40000 }
    else if (kind === 'hide') {
      a.role = iAsked ? 'seek' : 'hide'; a.go = now() + 20000; a.end = now() + 110000
      if (!iAsked) { const ang = rnd(0, 6.28), r = rnd(14, 26); a.spot = { x: b.x + Math.sin(ang) * r, z: b.z + Math.cos(ang) * r } }
    } else if (kind === 'hunt') { a.spots = huntSpots(Number(opts.seed), Number(opts.cx), Number(opts.cz)); a.taken = []; a.mine = a.theirs = 0; a.go = now() + 3000; a.pace = rnd(2.4, 3.6) }
    else if (kind === 'petals') { meet(4); a.mine = a.theirs = 0; a.next = now() + rnd(1500, 2500) }
    else if (kind === 'tag') {
      a.it = opts.it === 'asker' ? (iAsked ? 'me' : other) : (iAsked ? other : 'me')
      a.until = now() + 60000; a.safe = now() + 2500
    }
    b.act = a
    log(`playing ${kind}`)
  }

  /* ---- every 100 ms ---- */
  function step(dt) {
    const a = b.act, t = now()
    if (b.emote && b.emoteUntil && t > b.emoteUntil) b.emote = 0
    let vx = 0, vz = 0
    const goTo = (x, z, sp, stop = 0.2) => { const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz); if (d > stop) { const v = Math.min(sp, (d - stop) / dt); vx = (dx / d) * v; vz = (dz / d) * v } }
    const other = a && pos(a.with)?.s
    if (a && !other) b.act = null
    else if (a?.kind === 'fight') {
      if (!a.over && t > (a.stunned || 0)) {
        goTo(other[0], other[2], 3, 1.2); face(other[0], other[2])
        if (t > a.nextHit) {
          const kick = Math.random() < 0.35
          emote(kick ? E.KICK : Math.random() < 0.5 ? E.PUNCH_L : E.PUNCH_R, kick ? 0.6 : 0.4)
          a.nextHit = t + rnd(700, 1500)
          setTimeout(() => {
            const o = pos(a.with)?.s
            if (!o || b.act !== a || a.over) return
            const dx = o[0] - b.x, dz = o[2] - b.z, d = Math.hypot(dx, dz)
            if (d < (kick ? 2.15 : 1.8)) to(a.with, { k: 'p', a: 'hit', dmg: kick ? 14 : 8, kind: kick ? 'kick' : 'punch', dx: dx / (d || 1), dz: dz / (d || 1) })
          }, kick ? 220 : 130)
        }
      }
    } else if (a?.kind === 'race') {
      if (!a.done && t > a.go) {
        goTo(a.goal.x, a.goal.z, a.pace, 0); face(a.goal.x, a.goal.z)
        if (Math.hypot(b.x - a.goal.x, b.z - a.goal.z) < 2.5) { a.done = true; to(a.with, { k: 'p', a: 'won' }); emote(E.CHEER, 2.5); log('won the race 🏁'); setTimeout(() => { if (b.act === a) b.act = null }, 4000) }
      }
    } else if (a?.kind === 'tag') {
      if (t > a.until) { emote(a.it === 'me' ? E.SAD : E.CHEER, 2.5); b.act = null }
      else if (a.it === 'me') {
        if (t > a.safe) { goTo(other[0], other[2], 4.3, 0.5); face(other[0], other[2]) }
        if (t > a.safe && Math.hypot(other[0] - b.x, other[2] - b.z) < 1.3) { to(a.with, { k: 'p', a: 'tag' }); a.it = a.with; a.safe = t + 2500 }
      } else {
        const dx = b.x - other[0], dz = b.z - other[2], d = Math.hypot(dx, dz) || 1
        if (d < 12) { const zig = Math.sin(t / 700) * 0.6; const ax = dx / d, az = dz / d; vx = (ax * Math.cos(zig) - az * Math.sin(zig)) * 3.9; vz = (az * Math.cos(zig) + ax * Math.sin(zig)) * 3.9; b.yaw = Math.atan2(vx, vz) }
      }
    } else if (a?.kind === 'hands') {
      if (t > a.until) { b.act = null; emote(0) }
      else if (!a.lead) { const yaw = other[3], rx = -Math.cos(yaw), rz = Math.sin(yaw); goTo(other[0] + rx * 0.62, other[2] + rz * 0.62, 7, 0.05); b.yaw = yaw }
      else { if (!a.goal || Math.hypot(a.goal.x - b.x, a.goal.z - b.z) < 1) a.goal = { x: b.x + rnd(-12, 12), z: b.z + rnd(-12, 12) }; goTo(a.goal.x, a.goal.z, 1.6, 0.3); if (vx || vz) b.yaw = Math.atan2(vx, vz) }
    } else if (a?.kind === 'hide') {
      if (a.done) { /* waiting to finish */ }
      else if (t > a.end) { a.done = true; emote(a.role === 'hide' ? E.CHEER : E.SAD, 2.5); setTimeout(() => { if (b.act === a) b.act = null }, 4500) }
      else if (a.role === 'hide') {
        if (t < a.go) { goTo(a.spot.x, a.spot.z, 4.5, 0.3); if (vx || vz) b.yaw = Math.atan2(vx, vz) }
        if (!vx && !vz) b.emote = E.CROUCH
      } else if (t > a.go) {
        // seeking: wander, drifting toward where they are
        if (!a.goal || Math.hypot(a.goal.x - b.x, a.goal.z - b.z) < 1) a.goal = { x: other[0] + rnd(-10, 10), z: other[2] + rnd(-10, 10) }
        goTo(a.goal.x, a.goal.z, 2.4, 0.3); if (vx || vz) b.yaw = Math.atan2(vx, vz)
        if (Math.hypot(other[0] - b.x, other[2] - b.z) < 2.5) { a.done = true; to(a.with, { k: 'p', a: 'found' }); emote(E.CHEER, 2.5); log('found you! 🙈'); setTimeout(() => { if (b.act === a) b.act = null }, 4500) }
      }
    } else if (a?.kind === 'hunt') {
      if (!a.done && t > a.go) {
        let best = -1, bd = 1e9
        a.spots.forEach((p, i) => { if (a.taken.includes(i)) return; const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < bd) { bd = d; best = i } })
        if (best >= 0) {
          const p = a.spots[best]; goTo(p.x, p.z, a.pace, 0); if (vx || vz) b.yaw = Math.atan2(vx, vz)
          if (bd < 1.6) { a.taken.push(best); to(a.with, { k: 'p', a: 'got', i: best }); if (++a.mine >= 10) { a.done = true; emote(E.CHEER, 2.5); log('won the flower hunt ✨'); setTimeout(() => { if (b.act === a) b.act = null }, 4500) } }
        }
      }
    } else if (a?.kind === 'petals') {
      if (!a.done) {
        const dx = b.x - other[0], dz = b.z - other[2], d = Math.hypot(dx, dz) || 1
        if (d < 3) { vx = (dx / d) * 2; vz = (dz / d) * 2 } else if (d > 9) goTo(other[0], other[2], 2.5, 6)
        face(other[0], other[2])
        if (t > a.next) {
          a.next = t + rnd(1200, 2400); emote(E.THROW, 0.6)
          const hit = Math.random() < 0.6
          to(a.with, { k: 'p', a: 'petal', hit, tx: +(other[0] + (hit ? 0 : rnd(-1.5, 1.5))).toFixed(2), tz: +(other[2] + (hit ? 0 : rnd(-1.5, 1.5))).toFixed(2) })
          if (hit) setTimeout(() => { if (b.act === a && !a.done && ++a.mine >= 10) { a.done = true; emote(E.CHEER, 2.5); setTimeout(() => { if (b.act === a) b.act = null }, 4500) } }, 600)
        }
      }
    } else if (a?.kind === 'rps') {
      if (a.mine == null && t > a.pickAt) { a.mine = Math.floor(Math.random() * 3); to(a.with, { k: 'p', a: 'rps', c: a.mine }); rpsCheck(a) }
    } else if (a) {
      if (a.until && t > a.until) { b.act = null; emote(0) }
    } else {
      // free time: stroll around near the real player, now and then say hi or do something
      const h = human()
      if (t > b.nextIdea) {
        b.nextIdea = t + rnd(5000, 12000)
        if (h) { const ang = rnd(0, 6.28), r = rnd(4, 12); b.goal = { x: h.s[0] + Math.sin(ang) * r, z: h.s[2] + Math.cos(ang) * r } }
        else b.goal = { x: b.x + rnd(-8, 8), z: b.z + rnd(-8, 8) }
        const r = Math.random()
        if (r < 0.15) say(Math.floor(rnd(0, 8))); else if (r < 0.22) emote(E.DANCE, 4); else if (r < 0.26) emote(E.CHEER, 1.5)
      }
      if (b.goal && !b.emote) { goTo(b.goal.x, b.goal.z, h && Math.hypot(h.s[0] - b.x, h.s[2] - b.z) > 25 ? 4.5 : 1.6, 0.3); if (vx || vz) b.yaw = Math.atan2(vx, vz) }
      // once in a while, invite the real player to something
      if (h && t > b.nextInvite && !b.asking) {
        b.nextInvite = t + rnd(60000, 120000)
        const act = !b.partner && Math.random() < 0.3 ? 'pair' : ACTS[Math.floor(Math.random() * ACTS.length)]
        b.asking = { to: h.id, act }; to(h.id, { k: 'p', a: 'ask', act }); log(`invites you to: ${act}`)
        setTimeout(() => { if (b.asking?.to === h.id) b.asking = null }, 20000)
      }
    }
    b.x += vx * dt; b.z += vz * dt
    b.speed = Math.hypot(vx, vz)
    send({ t: 's', s: [+b.x.toFixed(2), +heightAt(b.x, b.z).toFixed(2), +b.z.toFixed(2), +b.yaw.toFixed(3), +b.speed.toFixed(2), b.emote] })
  }
  connect()
  setInterval(() => { if (b.id) step(0.1) }, 100)
}

console.log(`Sending ${COUNT} practice friends to ${URL}`)
for (let i = 0; i < COUNT; i++) setTimeout(() => bot(i), i * 400)
