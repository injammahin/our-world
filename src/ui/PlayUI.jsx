import { useEffect, useRef, useState } from 'react'
import { live } from '../store'
import { useNet } from '../net/net'
import { AVATARS } from '../net/avatars'
import { useVoice, startVoice, stopVoice, toggleMute, NEAR } from '../net/voice'
import { usePlay, ACTS, ACT_LIST, ask, answer, unpair, stopAct, attack, rpsPick, RPS } from '../net/play'

const nameOf = (id) => live.players.get(id)?.name || 'Someone'
const distTo = (id) => {
  const o = live.players.get(id), me = live.me
  if (!o || !me) return Infinity
  const p = o.p || { x: o.s[0], z: o.s[2] }
  return Math.hypot(p.x - me.x, p.z - me.z)
}

/* ------------------------------------------------------------------ voice button */
function VoiceButton() {
  const { state, error, near } = useVoice()
  const ring = useRef()
  useEffect(() => {
    const id = setInterval(() => { if (ring.current) ring.current.style.setProperty('--lv', (live.voiceLevel.get('me') || 0).toFixed(2)) }, 80)
    return () => clearInterval(id)
  }, [])
  const tap = () => (state === 'off' || state === 'error' ? startVoice() : toggleMute())
  const label = state === 'on' ? 'Mic on' : state === 'muted' ? 'Muted' : state === 'starting' ? '…' : 'Voice'
  return (
    <div className="vwrap">
      {error && state === 'error' && <div className="vtip">{error}</div>}
      {(state === 'on' || state === 'muted') && (
        <button className="dock-mini" onClick={stopVoice} aria-label="Leave voice chat" title="Leave voice chat">✕</button>
      )}
      <button ref={ring} className={`dock-btn voice ${state}`} onClick={tap} aria-label={state === 'on' ? 'Mute my mic' : state === 'muted' ? 'Unmute my mic' : 'Join voice chat'}
        title={`Talk with everyone within ${NEAR} m`}>
        <span className="ico">{state === 'muted' ? '🔇' : '🎙️'}</span>
        <small>{label}{(state === 'on' || state === 'muted') && near > 0 ? ` · ${near}` : ''}</small>
      </button>
    </div>
  )
}

/* ------------------------------------------------------------------ the play sheet: pick someone and something to do */
function Sheet() {
  const sheet = usePlay((s) => s.sheet), partner = usePlay((s) => s.partner), set = usePlay((s) => s.set)
  const roster = useNet((s) => s.roster)
  const [, force] = useState(0)
  useEffect(() => { if (!sheet) return; const id = setInterval(() => force((n) => n + 1), 1000); return () => clearInterval(id) }, [sheet])
  if (!sheet) return null
  const list = roster.map((p) => ({ ...p, d: distTo(p.id) })).sort((a, b) => (b.id === sheet) - (a.id === sheet) || (b.id === partner) - (a.id === partner) || a.d - b.d)
  return (
    <div className="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && set({ sheet: null })}>
      <div className="sheet" role="dialog" aria-label="Play with someone">
        <div className="sheet-grab" />
        <header><b>Play together</b><button className="pill x" onClick={() => set({ sheet: null })} aria-label="Close">✕</button></header>
        <p className="sheet-sub">Pick someone and what to do. They get an invitation and can say yes or no.</p>
        {list.length === 0 && <p className="sheet-empty">No one else is in the garden yet. Share the link with your friends! 🌷</p>}
        <ul>
          {list.map((p) => (
            <li key={p.id} className={p.id === sheet ? 'focus' : ''}>
              <div className="who">
                <span className="pdot" style={{ background: AVATARS[p.avatar]?.accent }} />
                <b>{p.name}</b>
                {p.id === partner && <span className="tagp">💞 partner</span>}
                <em>{Number.isFinite(p.d) ? `${Math.round(p.d)} m` : ''}</em>
              </div>
              <div className="acts">
                {ACT_LIST.filter((k) => !(k === 'pair' && p.id === partner)).map((k) => (
                  <button key={k} className="act" onClick={() => ask(p.id, k)}><span>{ACTS[k].icon}</span>{ACTS[k].name}</button>
                ))}
                {p.id === partner && <button className="act out" onClick={unpair}><span>💔</span>Unpair</button>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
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
    if (!act || (act.kind !== 'race' && act.kind !== 'tag')) return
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

export default function PlayUI() {
  const set = usePlay((s) => s.set), act = usePlay((s) => s.act)
  return (
    <>
      <div className="dock">
        <VoiceButton />
        {!act && <button className="dock-btn play" onClick={() => set({ sheet: 'all' })} aria-label="Play with someone"><span className="ico">🎮</span><small>Play</small></button>}
      </div>
      <Hud />
      <Invite />
      <Sheet />
      <Hurt />
    </>
  )
}
