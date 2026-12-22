import { useEffect, useState } from 'react'
import { useValley } from '../store'
import { setSound, sfx } from '../audio/ambience'
import { HER, ME, CHAT } from '../config'
import { RecordButton, RecResult } from './Recorder'
import TouchControls from './TouchControls'
import Social, { Lobby, ViewToggle } from './Social'

const TOUCH = typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window)

const Icon = {
  soundOn: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" /></svg>,
  soundOff: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M17 9.5l5 5M22 9.5l-5 5" fill="none" /></svg>,
  full: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" /></svg>,
}

/** the sun / moon switch */
function DayNightSwitch() {
  const { night, set } = useValley()
  return (
    <button className={`dn ${night ? 'is-night' : ''}`} onClick={() => { sfx.chime(!night); set({ night: !night }) }} aria-pressed={night} title={night ? 'Bring back the sun' : 'Call the moon'}>
      <span className="dn-track">
        <span className="dn-stars"><i /><i /><i /><i /></span>
        <span className="dn-knob"><span className="dn-crater" /><span className="dn-crater b" /></span>
      </span>
      <span className="dn-label">{night ? 'Night' : 'Day'}</span>
    </button>
  )
}

/** the white rabbit's speech bubble: it talks as Mahin, and she can answer */
function BunnyChat() {
  const chat = useValley((s) => s.chat)
  const set = useValley((s) => s.set)
  const [shown, setShown] = useState('')
  const line = chat ? chat.lines[chat.i] : ''
  const asking = chat && line === CHAT.ask && !chat.answered
  // typewriter
  useEffect(() => {
    if (!chat) return setShown('')
    let k = 0
    setShown('')
    if (chat.i === 0) sfx.pop()
    const id = setInterval(() => { k++; setShown(line.slice(0, k)); if (k % 2) sfx.babble(line[k - 1] || ''); if (k >= line.length) clearInterval(id) }, 32)
    return () => clearInterval(id)
  }, [chat?.key, chat?.i, line])
  // advance on its own (except while waiting for her answer)
  useEffect(() => {
    if (!chat || asking) return
    const id = setTimeout(() => next(), 1600 + line.length * 45)
    return () => clearTimeout(id)
  }, [chat?.key, chat?.i, asking])
  const next = () => {
    const c = useValley.getState().chat
    if (!c) return
    if (c.i + 1 < c.lines.length) set({ chat: { ...c, i: c.i + 1 } })
    else set({ chat: null })
  }
  const answer = (r) => {
    const c = useValley.getState().chat
    const bye = CHAT.bye[Math.floor(Math.random() * CHAT.bye.length)]
    set({ chat: { ...c, answered: true, lines: [...c.lines.slice(0, c.i + 1), r.answer, bye], i: c.i + 1 } })
  }
  return (
    <div id="bunny-bubble" className={chat ? 'on' : ''}>
      {chat && (
        <div className="bubble" onClick={() => !asking && next()}>
          <small>{ME} · via bunny</small>
          <p>{shown}<span className="caret" /></p>
          {asking && shown === line && (
            <div className="replies">
              {CHAT.replies.map((r) => <button key={r.label} className="chip" onClick={(e) => { e.stopPropagation(); answer(r) }}>{r.label}</button>)}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function Overlay() {
  const { started, scrolled, focus, sound, moved, chat, entered, set } = useValley()
  const toggleSound = () => { setSound(!sound); set({ sound: !sound }) }
  // sounds start with her first click or key press (browsers only allow audio after a gesture)
  useEffect(() => {
    const first = () => { if (!useValley.getState().sound) { setSound(true); set({ sound: true }) } off() }
    const off = () => { window.removeEventListener('pointerdown', first); window.removeEventListener('keydown', first) }
    window.addEventListener('pointerdown', first); window.addEventListener('keydown', first)
    return off
  }, [])
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())

  return (
    <div className="ui">
      <header className="bar">
        <span className="brand">{HER}'s Dream Garden<small>lilies, roses &amp; sunflowers that never wilt · from {ME}</small></span>
        <nav>
          <DayNightSwitch />
          <ViewToggle />
          <RecordButton />
          <button className="pill" onClick={toggleSound} aria-pressed={sound} title="Nature sounds">
            {sound ? Icon.soundOn : Icon.soundOff}<span>{sound ? 'Sound on' : 'Sound off'}</span>
          </button>
          {!TOUCH && <button className="pill icon" onClick={toggleFull} aria-label="Fullscreen" title="Fullscreen">{Icon.full}</button>}
        </nav>
      </header>

      <div className={`scroll-hint ${started && entered && !moved && !focus && !chat ? 'on' : ''}`}>
        <span className="track"><span className="dot" /></span>
        <span>{TOUCH ? 'Joystick to walk · drag to look · pinch to go forward / back' : 'WASD or scroll to walk · drag to look · Q / E to float'}</span>
        <span className="sub">{TOUCH ? 'two fingers up / down to float · double-tap to walk there · tap the birds & photos' : 'Shift to run · double-click to walk there · click the birds & photos'}</span>
      </div>

      <div className="journey" aria-hidden="true"><span style={{ transform: `scaleY(${scrolled})` }} /></div>

      <div className={`focus-card ${focus ? 'on' : ''} ${focus?.frame ? 'photo' : ''}`}>
        {focus && (
          <>
            <strong>{focus.name}</strong>
            <em>{focus.latin}</em>
            {focus.frame && <span className="hint3d">{TOUCH ? 'drag to look around the memory' : 'move your mouse to look around the memory'}</span>}
            <button className="pill" onClick={() => set({ focus: null })}>Back to the garden</button>
          </>
        )}
      </div>
      <BunnyChat />
      <TouchControls />
      <Social />
      <Lobby />
      <RecResult />
    </div>
  )
}
