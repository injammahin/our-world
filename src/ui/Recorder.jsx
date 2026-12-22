import { useEffect, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useValley } from '../store'
import { getAudioStream, setSound } from '../audio/ambience'
import { HER, ME } from '../config'

// Screen recording: every rendered frame is copied onto a 2D canvas, a keepsake frame and the
// bunny's speech bubble are painted on top, and that canvas plus the garden's sound is recorded.
const rec = { active: false, gl: null, c: null, x: null, mr: null, chunks: [], t0: 0 }

const MIMES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
const pickMime = () => (window.MediaRecorder ? MIMES.find((m) => MediaRecorder.isTypeSupported?.(m)) || '' : null)
export const canRecord = () => typeof HTMLCanvasElement !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream && pickMime() !== null

function rr(x, cx, y, w, h, r) {
  x.beginPath(); x.moveTo(cx + r, y); x.arcTo(cx + w, y, cx + w, y + h, r); x.arcTo(cx + w, y + h, cx, y + h, r); x.arcTo(cx, y + h, cx, y, r); x.arcTo(cx, y, cx + w, y, r); x.closePath()
}
function wrap(x, text, maxW) {
  const words = text.split(' '), lines = []
  let line = ''
  for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > maxW && line) { lines.push(line); line = w } else line = t }
  if (line) lines.push(line)
  return lines
}

function paint() {
  const { c, x, gl } = rec, W = c.width, H = c.height, u = Math.min(W, H) / 100
  x.drawImage(gl, 0, 0, W, H)
  // the bunny's words
  const b = document.querySelector('#bunny-bubble .bubble')
  if (b) {
    const cr = gl.getBoundingClientRect(), br = b.getBoundingClientRect(), sx = W / cr.width, sy = H / cr.height
    const bx = (br.left - cr.left) * sx, by = (br.top - cr.top) * sy, bw = br.width * sx, bh = br.height * sy
    x.save()
    x.shadowColor = 'rgba(60,20,40,0.25)'; x.shadowBlur = 3 * u
    x.fillStyle = 'rgba(255,252,250,0.95)'; rr(x, bx, by, bw, bh, Math.min(bh / 2, 4 * u)); x.fill()
    x.beginPath(); x.moveTo(bx + bw / 2 - 1.6 * u, by + bh); x.lineTo(bx + bw / 2, by + bh + 1.6 * u); x.lineTo(bx + bw / 2 + 1.6 * u, by + bh); x.fill()
    x.restore()
    const p = b.querySelector('p')?.textContent || '', fs = 16 * sx
    x.fillStyle = '#c07a95'; x.font = `600 ${10.5 * sx}px system-ui, sans-serif`; x.fillText(`${ME.toUpperCase()} · VIA BUNNY`, bx + 16 * sx, by + 22 * sy)
    x.fillStyle = '#4a2a38'; x.font = `500 ${fs}px system-ui, sans-serif`
    wrap(x, p, bw - 32 * sx).forEach((l, i) => x.fillText(l, bx + 16 * sx, by + 44 * sy + i * fs * 1.35))
  }
  // a soft keepsake frame
  const m = 2.2 * u
  x.save()
  x.lineWidth = 1.1 * u; x.strokeStyle = 'rgba(255,240,246,0.9)'; rr(x, m, m, W - 2 * m, H - 2 * m, 3 * u); x.stroke()
  x.lineWidth = 0.25 * u; x.strokeStyle = 'rgba(240,200,140,0.9)'; rr(x, m + 1.4 * u, m + 1.4 * u, W - 2 * m - 2.8 * u, H - 2 * m - 2.8 * u, 2.2 * u); x.stroke()
  const g = x.createLinearGradient(0, H * 0.78, 0, H); g.addColorStop(0, 'rgba(30,15,40,0)'); g.addColorStop(1, 'rgba(30,15,40,0.45)')
  x.fillStyle = g; x.fillRect(0, H * 0.78, W, H * 0.22)
  x.textAlign = 'center'; x.shadowColor = 'rgba(0,0,0,0.35)'; x.shadowBlur = 1.5 * u
  x.fillStyle = '#fff'; x.font = `italic 500 ${5 * u}px Georgia, 'Times New Roman', serif`; x.fillText(`${HER}'s Dream Garden`, W / 2, H - m - 6.4 * u)
  x.fillStyle = 'rgba(255,235,245,0.9)'; x.font = `500 ${2.3 * u}px system-ui, sans-serif`; x.fillText(`with love, ${ME}  ♥`, W / 2, H - m - 2.8 * u)
  x.restore()
}

/** inside the Canvas: copies each finished frame (after the post effects) while recording */
export function RecordTap() {
  const { gl } = useThree()
  useEffect(() => { rec.gl = gl.domElement }, [gl])
  useFrame(() => { if (rec.active) paint() }, 2)
  return null
}

function start(onStop) {
  const gl = rec.gl
  const k = Math.min(1, 1280 / Math.max(gl.width, gl.height))
  const c = document.createElement('canvas')
  c.width = Math.round((gl.width * k) / 2) * 2; c.height = Math.round((gl.height * k) / 2) * 2
  rec.c = c; rec.x = c.getContext('2d')
  paint()
  const stream = c.captureStream(30)
  setSound(true); useValley.getState().set({ sound: true })
  getAudioStream()?.getAudioTracks().forEach((t) => stream.addTrack(t))
  const mimeType = pickMime()
  const mr = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 8e6 })
  rec.chunks = []
  mr.ondataavailable = (e) => e.data.size && rec.chunks.push(e.data)
  mr.onstop = () => {
    const type = mr.mimeType || mimeType || 'video/webm', ext = type.includes('mp4') ? 'mp4' : 'webm'
    const blob = new Blob(rec.chunks, { type }), d = new Date()
    const name = `${HER.toLowerCase()}-garden-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}.${ext}`
    stream.getVideoTracks().forEach((t) => t.stop())
    if (!blob.size) { alert('Sorry, this browser could not record the video.'); return }
    onStop({ url: URL.createObjectURL(blob), blob, name, type })
  }
  mr.start(1000)
  rec.mr = mr; rec.active = true; rec.t0 = performance.now()
}
function stop() { rec.active = false; rec.mr?.state !== 'inactive' && rec.mr?.stop() }

const RecIcon = <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" /><circle cx="12" cy="12" r="4.2" stroke="none" /></svg>

/** the record button in the top bar */
export function RecordButton() {
  const [on, setOn] = useState(false), [sec, setSec] = useState(0)
  const set = useValley((s) => s.set)
  useEffect(() => {
    if (!on) return
    const id = setInterval(() => setSec(Math.floor((performance.now() - rec.t0) / 1000)), 250)
    return () => clearInterval(id)
  }, [on])
  if (!canRecord()) return null
  const toggle = () => {
    if (on) { stop(); setOn(false); return }
    try { start((r) => set({ rec: r })); setSec(0); setOn(true) } catch (e) { console.warn(e); alert('Sorry, this browser cannot record the screen.') }
  }
  return (
    <button className={`pill rec ${on ? 'is-on' : ''}`} onClick={toggle} aria-pressed={on} title={on ? 'Stop recording' : 'Record a video'}>
      {RecIcon}<span>{on ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : 'Record'}</span>
    </button>
  )
}

/** after recording: watch it, save it, share it */
export function RecResult() {
  const r = useValley((s) => s.rec), set = useValley((s) => s.set)
  if (!r) return null
  const file = typeof File !== 'undefined' ? new File([r.blob], r.name, { type: r.type }) : null
  const canShare = file && navigator.canShare?.({ files: [file] })
  const close = () => { URL.revokeObjectURL(r.url); set({ rec: null }) }
  return (
    <div className="rec-card" onPointerDown={(e) => e.stopPropagation()}>
      <video src={r.url} controls playsInline autoPlay muted loop />
      <div className="rec-actions">
        <a className="pill solid" href={r.url} download={r.name}>Save video</a>
        {canShare && <button className="pill" onClick={() => navigator.share({ files: [file], title: `${HER}'s Dream Garden` }).catch(() => {})}>Share</button>}
        <button className="pill" onClick={close}>Close</button>
      </div>
    </div>
  )
}
