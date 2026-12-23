import { useEffect, useRef, useState } from 'react'
import { live } from '../store'
import { useNet, pushFeed } from '../net/net'
import { AVATARS } from '../net/avatars'
import { useVoice, startVoice, stopVoice, toggleMute, setPtt, talk, NEAR } from '../net/voice'
import { usePlay, ACTS, ACT_LIST, ask, answer, unpair, stopAct, attack, rpsPick, RPS, throwPetals, rideAlone, nearestPeacock, HIDE_COUNT, HUNT_WIN, PETAL_WIN } from '../net/play'
import { useScore, scoreOf } from '../net/score'
import { useKeep, keepItem, isRead, markRead } from '../net/keep'
import { mine } from '../net/Keepsakes'
import { useLetters } from './letters'
import { useMusic, toggleMusic, setMusic } from '../audio/music'
import { setEmote } from '../net/net'
import { EMOTE } from '../net/Anime'
import { create } from 'zustand'
import { useSky, setSky } from '../world/Weather'

const useMe = create((set) => ({ carrot: false, set }))
function setCarrot(on) {
  live.carrot = on
  useMe.getState().set({ carrot: on })
  setEmote(on ? EMOTE.CARROT : 0)
}
const typing = (e) => e.target.closest?.('input, textarea')

const nameOf = (id) => live.players.get(id)?.name || 'Someone'
const distTo = (id) => {
  const o = live.players.get(id), me = live.me
  if (!o || !me) return Infinity
  const p = o.p || { x: o.s[0], z: o.s[2] }
  return Math.hypot(p.x - me.x, p.z - me.z)
}

/* ------------------------------------------------------------------ voice button */
function VoiceButton() {
  const { state, error, near, ptt, talking } = useVoice()
  const ring = useRef()
  // push-to-talk with the keyboard: hold V
  useEffect(() => {
    if (!ptt) return
    const d = (e) => { if (e.code === 'KeyV' && !e.repeat && !typing(e)) talk(true) }, u = (e) => { if (e.code === 'KeyV') talk(false) }
    window.addEventListener('keydown', d); window.addEventListener('keyup', u)
    return () => { window.removeEventListener('keydown', d); window.removeEventListener('keyup', u) }
  }, [ptt])
  useEffect(() => {
    const id = setInterval(() => { if (ring.current) ring.current.style.setProperty('--lv', (live.voiceLevel.get('me') || 0).toFixed(2)) }, 80)
    return () => clearInterval(id)
  }, [])
  const tap = () => (state === 'off' || state === 'error' ? startVoice() : toggleMute())
  const pttOn = ptt && state === 'on'
  const hold = pttOn ? {
    onPointerDown: (e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); talk(true) },
    onPointerUp: () => talk(false), onPointerCancel: () => talk(false), onLostPointerCapture: () => talk(false),
    onContextMenu: (e) => e.preventDefault(),
  } : { onClick: tap }
  const label = pttOn ? (talking ? 'Talking' : 'Hold to talk') : state === 'on' ? 'Mic on' : state === 'muted' ? 'Muted' : state === 'starting' ? '…' : 'Voice'
  return (
    <div className="vwrap">
      {error && state === 'error' && <div className="vtip">{error}</div>}
      {(state === 'on' || state === 'muted') && (
        <button className="dock-mini" onClick={stopVoice} aria-label="Leave voice chat" title="Leave voice chat">✕</button>
      )}
      <button ref={ring} className={`dock-btn voice ${state} ${pttOn ? 'ptt' : ''} ${talking ? 'talking' : ''}`} {...hold} aria-label={state === 'on' ? 'Mute my mic' : state === 'muted' ? 'Unmute my mic' : 'Join voice chat'}
        title={`Talk with everyone within ${NEAR} m`}>
        <span className="ico">{state === 'muted' || (pttOn && !talking) ? '🔇' : '🎙️'}</span>
        <small>{label}{(state === 'on' || state === 'muted') && near > 0 ? ` · ${near}` : ''}</small>
      </button>
    </div>
  )
}

/* ------------------------------------------------------------------ the play sheet: pick someone and something to do */
function Sheet() {
  const sheet = usePlay((s) => s.sheet), partner = usePlay((s) => s.partner), set = usePlay((s) => s.set)
  const roster = useNet((s) => s.roster)
  useScore((s) => s.by)
  const [, force] = useState(0)
  useEffect(() => { if (!sheet) return; const id = setInterval(() => force((n) => n + 1), 1000); return () => clearInterval(id) }, [sheet])
  if (!sheet) return null
  const list = roster.map((p) => ({ ...p, d: distTo(p.id) })).sort((a, b) => (b.id === sheet) - (a.id === sheet) || (b.id === partner) - (a.id === partner) || a.d - b.d)
  return (
    <div className="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && set({ sheet: null })}>
      <div className="sheet" role="dialog" aria-label="Play with someone">
        <div className="sheet-grab" />
        <header><b>Play together</b><button className="pill x" onClick={() => set({ sheet: null })} aria-label="Close">✕</button></header>
        <Mine />
        <p className="sheet-sub">Pick someone and what to do. They get an invitation and can say yes or no.</p>
        {list.length === 0 && <p className="sheet-empty">No one else is in the garden yet. Share the link with your friends! 🌷</p>}
        <ul>
          {list.map((p) => (
            <li key={p.id} className={p.id === sheet ? 'focus' : ''}>
              <div className="who">
                <span className="pdot" style={{ background: AVATARS[p.avatar]?.accent }} />
                <b>{p.name}</b>
                {p.id === partner && <span className="tagp">💞 partner</span>}
                <Score name={p.name} />
                <em>{Number.isFinite(p.d) ? `${Math.round(p.d)} m` : ''}</em>
              </div>
              <div className="acts">
                {ACT_LIST.filter((k) => !(k === 'pair' && p.id === partner)).map((k) => (
                  <button key={k} className="act" onClick={() => ask(p.id, k)}><span>{ACTS[k].icon}</span>{ACTS[k].name}</button>
                ))}
                <button className="act letter" onClick={() => useLetters.getState().set({ write: { id: p.id, name: p.name } })}><span>✉️</span>Love letter</button>
                {p.id === partner && <button className="act out" onClick={unpair}><span>💔</span>Unpair</button>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function Score({ name }) {
  const r = scoreOf(name)
  if (!r.w && !r.l) return null
  return <span className="score" title={`Your games with ${name}: ${r.w} won, ${r.l} lost`}>🏆 {r.w}–{r.l}</span>
}

/** things just for me: music, dancing, a carrot for the bunnies, push-to-talk, my letters */
function Mine() {
  const music = useMusic((s) => s.on), carrot = useMe((s) => s.carrot), ptt = useVoice((s) => s.ptt)
  const unread = useUnread(), set = usePlay((s) => s.set)
  const [pea, setPea] = useState(null)
  useEffect(() => { const f = () => setPea(nearestPeacock()); f(); const id = setInterval(f, 700); return () => clearInterval(id) }, [])
  return (
    <div className="mine">
      <button className={`chip ${music ? 'on' : ''}`} onClick={toggleMusic}><span>🎵</span>{music ? 'Music on' : 'Music'}</button>
      <button className="chip" onClick={() => { setEmote(EMOTE.DANCE, 10); set({ sheet: null }) }}><span>💃</span>Dance{music ? ' to the beat' : ''}</button>
      <button className={`chip ${carrot ? 'on' : ''}`} onClick={() => setCarrot(!carrot)}><span>🥕</span>{carrot ? 'Put carrot away' : 'Hold a carrot'}</button>
      <button className={`chip ${ptt ? 'on' : ''}`} onClick={() => setPtt(!ptt)}><span>🎙️</span>Push-to-talk {ptt ? 'on' : 'off'}</button>
      <button className="chip" onClick={() => useLetters.getState().set({ inbox: true })}><span>💌</span>Letters{unread ? ` (${unread})` : ''}</button>
      {pea && pea.d < 5 && <button className="chip on" onClick={() => rideAlone()}><span>🦚</span>Ride the peacock</button>}
      <SkyPicker />
    </div>
  )
}
/** the sky changes by itself; anyone can fix the weather and the time of day they like (just for them) */
const WEATHERS = [['auto', '✨', 'Changing'], ['clear', '☀️', 'Clear'], ['drift', '🌸', 'Petals'], ['rain', '🌧️', 'Rain'], ['snow', '🌨️', 'Snow'], ['rainbow', '🌈', 'Rainbow']]
const TIMES = [['auto', '🔄', 'Day & night'], ['day', '☀️', 'Always day'], ['night', '🌙', 'Always night']]
function SkyPicker() {
  const weather = useSky((s) => s.weather), time = useSky((s) => s.time)
  return (
    <div className="sky">
      <div><b>Weather</b>{WEATHERS.map(([k, i, n]) => <button key={k} className={`chip ${weather === k ? 'on' : ''}`} onClick={() => setSky({ weather: k })}><span>{i}</span>{n}</button>)}</div>
      <div><b>Sky</b>{TIMES.map(([k, i, n]) => <button key={k} className={`chip ${time === k ? 'on' : ''}`} onClick={() => setSky({ time: k })}><span>{i}</span>{n}</button>)}</div>
    </div>
  )
}
const useUnread = () => {
  const items = useKeep((s) => s.items), me = useNet((s) => s.me)
  return items.filter((it) => mine(it, me) && !isRead(it.id)).length
}

/* ------------------------------------------------------------------ love letters */
function Letters() {
  const { write, open, inbox, set } = useLetters()
  const items = useKeep((s) => s.items), me = useNet((s) => s.me)
  const [text, setText] = useState('')
  useEffect(() => { if (write) setText('') }, [write?.id])
  const close = () => set({ write: null, open: null, inbox: false })
  if (write) {
    const send = () => {
      const t = text.trim()
      if (!t || !live.me) return
      keepItem({ type: 'letter', from: me?.name || 'Someone', to: write.name, text: t.slice(0, 600), x: +live.me.x.toFixed(2), z: +live.me.z.toFixed(2) })
      pushFeed('💌', `Your letter to ${write.name} is waiting for them in the garden`)
      close()
    }
    return (
      <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && close()}>
        <div className="letter write" role="dialog" aria-label="Write a love letter">
          <header><b>✉️ A letter to {write.name}</b><button className="pill x" onClick={close} aria-label="Close">✕</button></header>
          <textarea autoFocus maxLength={600} value={text} onChange={(e) => setText(e.target.value)} placeholder={`Dear ${write.name},`} rows={7} />
          <p className="sheet-sub">It floats here as a glowing envelope that only {write.name} can see and open. It stays even after you leave.</p>
          <div className="inv-btns"><button className="no" onClick={close}>Cancel</button><button className="yes" disabled={!text.trim()} onClick={send}>Send 💌</button></div>
        </div>
      </div>
    )
  }
  const mineAll = items.filter((it) => mine(it, me)).sort((a, b) => b.t - a.t)
  const sent = items.filter((it) => it.type === 'letter' && me && it.from === me.name && !mine(it, me)).sort((a, b) => b.t - a.t)
  if (open) {
    const it = items.find((x) => x.id === open)
    if (!it) return null
    if (!isRead(it.id)) markRead(it.id)
    return (
      <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && close()}>
        <div className="letter read" role="dialog" aria-label={`Letter from ${it.from}`}>
          <header><b>💌 From {it.from}</b><button className="pill x" onClick={close} aria-label="Close">✕</button></header>
          <div className="paper">{it.text}</div>
          <small>{new Date(it.t).toLocaleString()}</small>
          <div className="inv-btns"><button className="no" onClick={() => set({ open: null, inbox: true })}>All letters</button><button className="yes" onClick={close}>💕</button></div>
        </div>
      </div>
    )
  }
  if (inbox) return (
    <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="letter inbox" role="dialog" aria-label="Your letters">
        <header><b>💌 Your letters</b><button className="pill x" onClick={close} aria-label="Close">✕</button></header>
        {mineAll.length === 0 && <p className="sheet-empty">No letters yet. Open 🎮 Play and send someone a ✉️ love letter!</p>}
        <ul>{mineAll.map((it) => <li key={it.id}><button onClick={() => set({ open: it.id, inbox: false })}>{isRead(it.id) ? '✉️' : '💌'} <b>{it.from}</b><em>{it.text.slice(0, 40)}{it.text.length > 40 ? '…' : ''}</em></button></li>)}</ul>
        {sent.length > 0 && <><p className="sheet-sub">Sent</p><ul>{sent.slice(0, 10).map((it) => <li key={it.id} className="sent">✉️ to <b>{it.to}</b><em>{it.text.slice(0, 40)}</em></li>)}</ul></>}
      </div>
    </div>
  )
  return null
}

/* ------------------------------------------------------------------ the weather and season, a small chip */
const SEASON_ICON = { spring: '🌸', summer: '☀️', autumn: '🍂', winter: '❄️' }
function WeatherChip() {
  const [w, setW] = useState(null)
  useEffect(() => { const id = setInterval(() => { const x = live.weather; if (x) setW(`${SEASON_ICON[x.season]} ${x.season[0].toUpperCase() + x.season.slice(1)}${x.rainbow > 0.2 ? ' · 🌈 Rainbow' : x.amt > 0.1 ? (x.kind === 'rain' ? ' · 🌧️ Light rain' : x.kind === 'snow' ? ' · 🌨️ Snow' : x.kind === 'drift' ? (x.season === 'autumn' ? ' · 🍁 Falling leaves' : x.season === 'winter' ? ' · ❄️ Flurries' : ' · 🌸 Falling petals') : '') : ''}`) }, 2000); return () => clearInterval(id) }, [])
  return w ? <div className="wchip">{w}</div> : null
}

/* ------------------------------------------------------------------ invitations */
function Invite() {
  const inv = usePlay((s) => s.invite), asking = usePlay((s) => s.asking), set = usePlay((s) => s.set)
  if (inv) {
    const A = ACTS[inv.act]
    return (
      <div className="invite" role="alertdialog">
        <div className="inv-ico">{A.icon}</div>
        <p><b>{nameOf(inv.from)}</b> {A.ask}</p>
        <div className="inv-btns">
          <button className="no" onClick={() => answer(false)}>No thanks</button>
          <button className="yes" onClick={() => answer(true)}>Yes! {A.icon}</button>
        </div>
        <span className="inv-timer" />
      </div>
    )
  }
  if (asking) return (
    <div className="invite small">
      <p>{ACTS[asking.act].icon} Waiting for <b>{nameOf(asking.to)}</b>…</p>
      <button className="no" onClick={() => set({ asking: null })}>Cancel</button>
    </div>
  )
  return null
}

/* ------------------------------------------------------------------ what's going on: health bars, countdowns, buttons */
function Hud() {
  const act = usePlay((s) => s.act), me = useNet((s) => s.me)
  const [, force] = useState(0)
  useEffect(() => {
    if (!act || !['race', 'tag', 'hide', 'hunt'].includes(act.kind)) return
    const id = setInterval(() => force((n) => n + 1), 200)
    return () => clearInterval(id)
  }, [act?.kind])
  // keyboard: F / J punch, G / K kick
  useEffect(() => {
    if (act?.kind !== 'fight') return
    const k = (e) => { if (e.repeat || e.target.closest?.('input')) return; const c = e.code; if (c === 'KeyF' || c === 'KeyJ') attack('punch'); if (c === 'KeyG' || c === 'KeyK') attack('kick') }
    window.addEventListener('keydown', k)
    document.body.classList.add('fighting')
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('fighting') }
  }, [act?.kind])
  useEffect(() => { document.body.classList.toggle('playing', !!act); return () => document.body.classList.remove('playing') }, [!!act])
  useEffect(() => {
    if (act?.kind !== 'petals') return
    const k = (e) => { if (!e.repeat && !typing(e) && (e.code === 'KeyF' || e.code === 'KeyT' || e.code === 'KeyJ')) throwPetals() }
    window.addEventListener('keydown', k)
    document.body.classList.add('fighting')
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('fighting') }
  }, [act?.kind])
  if (!act) return null
  const them = nameOf(act.with)
  const stop = <button className="hud-stop" onClick={() => stopAct()}>Stop</button>
  if (act.kind === 'fight') {
    const press = (kind) => ({ onPointerDown: (e) => { e.preventDefault(); attack(kind) } })
    return (
      <>
        <div className="hud fight">
          <div className="hp"><span>{me?.name || 'You'}</span><i><s style={{ width: `${act.hp}%` }} /></i></div>
          <b className="vs">{act.wins || 0} : {act.losses || 0}</b>
          <div className="hp foe"><span>{them}</span><i><s style={{ width: `${act.foe}%` }} /></i></div>
          {stop}
        </div>
        {act.over && <div className={`banner ${act.over}`}>{act.over === 'won' ? `You win! 🏆` : `${them} wins! 😵`}<small>Next round soon…</small></div>}
        <div className="fight-btns">
          <button className="fb kick" {...press('kick')} aria-label="Kick">🦵<small>Kick</small></button>
          <button className="fb punch" {...press('punch')} aria-label="Punch">👊<small>Punch</small></button>
        </div>
      </>
    )
  }
  if (act.kind === 'race') {
    const meP = live.me, left = Math.max(0, Math.ceil((act.go - Date.now()) / 1000))
    const d = meP ? Math.round(Math.hypot(meP.x - act.goal.x, meP.z - act.goal.z)) : 0
    let arrow = 0
    if (meP) { arrow = Math.atan2(act.goal.x - meP.x, act.goal.z - meP.z) - meP.yaw; arrow = Math.atan2(Math.sin(arrow), Math.cos(arrow)) }
    return (
      <>
        <div className="hud">{act.phase === 'done' ? <b>{act.winner === 'me' ? 'You won the race! 🏆' : `${them} won the race!`}</b>
          : <><span className="hud-arrow" style={{ transform: `rotate(${-arrow}rad)` }}>➤</span><b>🏁 {d} m</b><span>vs {them}</span></>}{stop}</div>
        {act.phase === 'count' && <div className="count" key={left}>{left || 'GO!'}</div>}
      </>
    )
  }
  if (act.kind === 'tag') {
    const secs = Math.max(0, Math.ceil((act.end - Date.now()) / 1000))
    return (
      <>
        <div className={`hud ${act.it === 'me' ? 'itme' : ''}`}>
          <b>{act.over ? (act.over === 'won' ? 'You win! 🏆' : `${them} wins!`) : act.it === 'me' ? `You're IT! Catch ${them} 🫵` : `Run! ${them} is IT 🏃`}</b>
          <span>{secs}s</span>{stop}
        </div>
      </>
    )
  }
  if (act.kind === 'rps') {
    return (
      <div className="rps">
        <p>{act.result ? (act.result === 'won' ? 'You win! 🎉' : act.result === 'lost' ? `${them} wins!` : 'Draw!') : act.mine === null ? `Rock, paper, scissors with ${them}` : `Waiting for ${them}…`}</p>
        {act.result ? <div className="rps-show"><span>{RPS[act.mine]}</span><em>vs</em><span>{RPS[act.theirs]}</span></div>
          : <div className="rps-pick">{RPS.map((r, i) => <button key={i} className={act.mine === i ? 'on' : ''} disabled={act.mine !== null} onClick={() => rpsPick(i)}>{r}</button>)}</div>}
        <small>{act.score[0]} : {act.score[1]}</small>
        {stop}
      </div>
    )
  }
  if (act.kind === 'hide') {
    const left = Math.max(0, Math.ceil(((act.phase === 'count' ? act.go : act.end || 0) - Date.now()) / 1000))
    if (act.phase === 'done') return <><div className="hud"><b>{act.over === 'won' ? 'You win! 🏆' : `${them} wins!`}</b>{stop}</div><div className={`banner ${act.over}`}>{act.role === 'seek' ? (act.over === 'won' ? `Found ${them}! 🙈` : `${them} hid too well!`) : act.over === 'won' ? 'They never found you! 🌷' : 'Found! 🙈'}</div></>
    if (act.role === 'seek') return (
      <>
        {act.phase === 'count' && <div className="blind"><p>Counting… eyes closed 🙈</p><b key={left}>{left}</b><small>{them} is hiding in the tall flowers</small></div>}
        <div className="hud itme"><b>{act.phase === 'count' ? `Counting to ${HIDE_COUNT}…` : `Find ${them}! 🔎`}</b><span>{left}s</span>{stop}</div>
      </>
    )
    return <div className="hud"><b>{act.phase === 'count' ? `Hide! ${them} is counting 🙈` : `Stay hidden! Stand still to crouch 🌷`}</b><span>{left}s</span>{stop}</div>
  }
  if (act.kind === 'hunt') {
    const meP = live.me, left = Math.max(0, Math.ceil((act.go - Date.now()) / 1000))
    let best = null, bd = 1e9
    if (meP) act.spots.forEach((p, i) => { if (act.taken.includes(i)) return; const d = Math.hypot(p.x - meP.x, p.z - meP.z); if (d < bd) { bd = d; best = p } })
    let arrow = 0
    if (best && meP) { arrow = Math.atan2(best.x - meP.x, best.z - meP.z) - meP.yaw; arrow = Math.atan2(Math.sin(arrow), Math.cos(arrow)) }
    return (
      <>
        <div className="hud">
          {act.phase === 'done' ? <b>{act.over === 'won' ? `You found ${HUNT_WIN}! 🏆` : `${them} found ${HUNT_WIN} first!`}</b>
            : <>{best && <span className="hud-arrow" style={{ transform: `rotate(${-arrow}rad)` }}>➤</span>}<b>✨ {act.mine} : {act.theirs}</b><span>first to {HUNT_WIN}{best ? ` · ${Math.round(bd)} m` : ''}</span></>}
          {stop}
        </div>
        {act.phase === 'count' && <div className="count" key={left}>{left || 'GO!'}</div>}
      </>
    )
  }
  if (act.kind === 'petals') {
    return (
      <>
        <div className="hud"><b>🌸 {act.mine} : {act.theirs}</b><span>first to {PETAL_WIN} hits vs {them}</span>{stop}</div>
        {act.over && <div className={`banner ${act.over}`}>{act.over === 'won' ? 'You win the petal fight! 🌸🏆' : `${them} wins! 🌸`}</div>}
        <div className="fight-btns"><button className="fb throw" onPointerDown={(e) => { e.preventDefault(); throwPetals() }} aria-label="Throw petals">🌸<small>Throw</small></button></div>
      </>
    )
  }
  if (act.kind === 'ride') return <div className="hud"><b>🦚 Flying{act.with ? ` with ${them}` : ''}! Hold on…</b></div>
  if (act.kind === 'hands') return <div className="hud"><b>🤝 Holding hands with {them} 💕</b><span>{act.lead ? 'you lead' : 'move to let go'}</span>{stop}</div>
  if (act.kind === 'stars') return <div className="hud"><b>🌌 Watching the sky with {them}</b><span>move to get up</span>{stop}</div>
  return <div className="hud"><b>{ACTS[act.kind].icon} {ACTS[act.kind].name} with {them}</b>{stop}</div>
}

/** a red flash at the edges when I get hit */
function Hurt() {
  const el = useRef()
  useEffect(() => {
    let id
    const loop = () => { id = requestAnimationFrame(loop); if (el.current) el.current.style.opacity = Math.max(0, 1 - (live.time - (live.hurtT ?? -9)) / 0.35).toFixed(2) }
    loop()
    return () => cancelAnimationFrame(id)
  }, [])
  return <div ref={el} className="hurt" />
}

/** buttons that show up when they make sense: ride the peacock next to me, read a new letter */
function Extras() {
  const act = usePlay((s) => s.act), unread = useUnread()
  const [pea, setPea] = useState(false)
  useEffect(() => { const id = setInterval(() => { const n = nearestPeacock(); setPea(!!n && n.d < 4) }, 500); return () => clearInterval(id) }, [])
  return (
    <>
      {unread > 0 && <button className="dock-btn letters" onClick={() => useLetters.getState().set({ inbox: true })} aria-label="Read your letters"><span className="ico">💌</span><small>{unread} new</small></button>}
      {pea && !act && <button className="dock-btn ride" onClick={() => rideAlone()} aria-label="Ride the peacock"><span className="ico">🦚</span><small>Ride</small></button>}
    </>
  )
}

export default function PlayUI() {
  const set = usePlay((s) => s.set), act = usePlay((s) => s.act)
  // the music comes back on by itself if it was on last time (once the browser allows sound)
  useEffect(() => {
    let was = false
    try { was = localStorage.getItem('garden-music') === '1' } catch { /* */ }
    if (!was) return
    const go = () => { setMusic(true); window.removeEventListener('pointerdown', go, true) }
    window.addEventListener('pointerdown', go, true)
    return () => window.removeEventListener('pointerdown', go, true)
  }, [])
  return (
    <>
      <div className="dock">
        <VoiceButton />
        <Extras />
        {!act && <button className="dock-btn play" onClick={() => set({ sheet: 'all' })} aria-label="Play with someone"><span className="ico">🎮</span><small>Play</small></button>}
      </div>
      <WeatherChip />
      <Letters />
      <Hud />
      <Invite />
      <Sheet />
      <Hurt />
    </>
  )
}
