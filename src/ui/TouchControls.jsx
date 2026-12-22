import { useEffect, useRef, useState } from 'react'
import { live, useValley } from '../store'

const coarse = () => typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window)

/** game-style touch controls: a joystick to walk (push to the edge to run) and up / down buttons to float */
export default function TouchControls() {
  const [show] = useState(coarse)
  const started = useValley((s) => s.started), focus = useValley((s) => s.focus), rec = useValley((s) => s.rec), chat = useValley((s) => s.chat), entered = useValley((s) => s.entered)
  const base = useRef(), knob = useRef(), id = useRef(null)
  useEffect(() => () => { live.input.joy.x = live.input.joy.y = 0; live.input.lift = 0 }, [])
  const hidden = !started || !entered || focus || rec || chat
  // hidden mid-press: let go, so she doesn't keep walking
  useEffect(() => { if (hidden) { live.input.joy.x = live.input.joy.y = 0; live.input.lift = 0; if (knob.current) knob.current.style.transform = '' } }, [hidden])
  if (!show) return null
  const R = 46
  const move = (e) => {
    const b = base.current.getBoundingClientRect()
    let dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height / 2)
    const d = Math.hypot(dx, dy)
    if (d > R) { dx *= R / d; dy *= R / d }
    knob.current.style.transform = `translate(${dx}px, ${dy}px)`
    live.input.joy.x = dx / R; live.input.joy.y = -dy / R
  }
  const down = (e) => { e.preventDefault(); id.current = e.pointerId; base.current.setPointerCapture(e.pointerId); base.current.classList.add('on'); move(e) }
  const up = (e) => {
    if (e.pointerId !== id.current) return
    id.current = null; base.current.classList.remove('on')
    knob.current.style.transform = ''; live.input.joy.x = live.input.joy.y = 0
  }
  const lift = (v) => ({
    onPointerDown: (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); live.input.lift = v; e.currentTarget.classList.add('on') },
    onPointerUp: (e) => { live.input.lift = 0; e.currentTarget.classList.remove('on') },
    onPointerCancel: (e) => { live.input.lift = 0; e.currentTarget.classList.remove('on') },
  })
  return (
    <div className={`touch ${hidden ? '' : 'on'}`}>
      <div className="joy" ref={base} onPointerDown={down} onPointerMove={(e) => e.pointerId === id.current && move(e)} onPointerUp={up} onPointerCancel={up}>
        <span className="joy-ring" />
        <span className="joy-knob" ref={knob} />
      </div>
      <div className="lift">
        <button aria-label="Float up" {...lift(1)}><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6" /></svg></button>
        <button aria-label="Float down" {...lift(-1)}><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg></button>
      </div>
    </div>
  )
}
