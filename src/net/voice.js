// Proximity voice: everyone who has switched voice on can hear the others within 100 m.
// Voices come from where the person stands (left / right, near / far) and fade out with distance.
// Audio goes straight from player to player (WebRTC); the live server only passes on the
// call set-up messages. Nothing is recorded or stored anywhere.
import { create } from 'zustand'
import { live } from '../store'
import { useNet, onDirect, onPeers, sendTo, netMode, p2pRoom, serverBase } from './net'

export const NEAR = 100 // metres: closer than this, you hear each other
const FAR = 120 // a little extra before hanging up, so walking along the edge doesn't flicker

export const useVoice = create((set) => ({
  state: 'off', // off | starting | on | muted | error
  ptt: (() => { try { return localStorage.getItem('garden-ptt') === '1' } catch { return false } })(), // push-to-talk: the mic only sends while held
  talking: false, // push-to-talk: holding the button right now
  error: '',
  near: 0, // how many people I can hear right now
  set: (p) => set(p),
}))

if (typeof window !== 'undefined') window.__voice = useVoice
live.voiceLevel = new Map() // id -> 0..1 how loud they are talking right now ('me' for me)

const turn = import.meta.env.VITE_TURN_URLS
let ICE = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
  ...(turn ? [{ urls: turn.split(',').map((u) => u.trim()), username: import.meta.env.VITE_TURN_USER, credential: import.meta.env.VITE_TURN_PASS }] : []),
]

// the voice relay (for phones on mobile data etc.): the live server hands out logins
let iceLoaded = null
const loadIce = () => (iceLoaded ||= fetch(`${serverBase()}/ice`).then((r) => r.json()).then((j) => { if (Array.isArray(j.iceServers) && j.iceServers.length) ICE = j.iceServers }).catch(() => {}))
let ctx = null, mic = null, micTrack = null, meAnalyser = null, loop = 0, timer = 0
const peers = new Map() // id -> { pc, queue, out } (one call per nearby person)
const voiceOn = new Map() // id -> true when they told us their voice is on
const lastHi = new Map() // id -> when we last said hi to them

const on = () => { const s = useVoice.getState().state; return s === 'on' || s === 'muted' }
const myId = () => useNet.getState().me?.id
const initiator = (id) => { const m = myId(); return typeof m === 'number' && typeof id === 'number' ? m < id : String(m) < String(id) }
function where(id) {
  const o = live.players.get(id)
  if (!o) return null
  const p = o.p || { x: o.s[0], feet: o.s[1], z: o.s[2] }
  return p
}
function distTo(id) {
  const p = where(id), me = live.me
  return p && me ? Math.hypot(p.x - me.x, p.z - me.z) : Infinity
}

/* ------------------------------------------------------------------ hearing someone */
function attach(id, stream) {
  const P = peers.get(id) || { pc: null, queue: [] }
  peers.set(id, P)
  detach(P)
  // Chrome only plays a WebRTC stream through Web Audio while a (muted) media element holds it too
  const el = new Audio()
  el.srcObject = stream; el.muted = true; el.playsInline = true
  el.play().catch(() => {})
  const src = ctx.createMediaStreamSource(stream)
  const panner = ctx.createPanner()
  panner.panningModel = 'HRTF'; panner.distanceModel = 'linear'
  panner.refDistance = 2; panner.maxDistance = NEAR; panner.rolloffFactor = 1
  const gain = ctx.createGain(); gain.gain.value = 1.4
  const an = ctx.createAnalyser(); an.fftSize = 512
  src.connect(an); src.connect(panner); panner.connect(gain); gain.connect(ctx.destination)
  P.out = { el, src, panner, gain, an, buf: new Uint8Array(an.fftSize) }
}
function detach(P) {
  if (!P?.out) return
  const { el, src, gain } = P.out
  try { src.disconnect(); gain.disconnect() } catch { /* already gone */ }
  el.srcObject = null
  P.out = null
}
function hangUp(id, tell = true) {
  const P = peers.get(id)
  if (!P) return
  detach(P)
  try { P.pc?.close() } catch { /* closed */ }
  peers.delete(id)
  live.voiceLevel.delete(id)
  if (tell && netMode() === 'ws') sendTo(id, { k: 'v', a: 'bye' })
}

/* ------------------------------------------------------------------ calls (live server mode) */
function newPc(id, caller) {
  const pc = new RTCPeerConnection({ iceServers: ICE })
  const P = { pc, queue: [] }
  peers.set(id, P)
  // the caller offers an audio channel; the one answering puts its mic on that same channel
  if (caller) pc.addTransceiver(micTrack || 'audio', { direction: 'sendrecv' })
  pc.onicecandidate = (e) => e.candidate && sendTo(id, { k: 'v', a: 'ice', c: e.candidate.toJSON() })
  pc.ontrack = (e) => attach(id, e.streams[0] || new MediaStream([e.track]))
  pc.onconnectionstatechange = () => {
    if (peers.get(id)?.pc !== pc) return
    if (pc.connectionState === 'failed') {
      // try once more over a different route (the relay), then give up until we meet again
      if (caller && !P.restarted) { P.restarted = true; pc.restartIce?.(); pc.createOffer({ iceRestart: true }).then((o) => pc.setLocalDescription(o)).then(() => sendTo(id, { k: 'v', a: 'sdp', sdp: pc.localDescription.toJSON() })).catch(() => hangUp(id)) }
      else hangUp(id)
    } else if (pc.connectionState === 'closed') hangUp(id, false)
  }
  return P
}
async function call(id) {
  await loadIce()
  if (peers.has(id)) return
  const P = newPc(id, true)
  try {
    await P.pc.setLocalDescription(await P.pc.createOffer())
    sendTo(id, { k: 'v', a: 'sdp', sdp: P.pc.localDescription.toJSON() })
  } catch { hangUp(id) }
}
async function gotSignal(id, d) {
  if (d.a === 'hi') {
    voiceOn.set(id, true)
    if (on() && Date.now() - (lastHi.get(id) || 0) > 8000) { lastHi.set(id, Date.now()); sendTo(id, { k: 'v', a: 'hi' }) }
    if (on()) manage()
    return
  }
  if (d.a === 'off') { voiceOn.delete(id); hangUp(id, false); return }
  if (d.a === 'bye') { hangUp(id, false); return }
  if (!on()) { if (d.a === 'sdp') sendTo(id, { k: 'v', a: 'off' }); return }
  if (d.a === 'sdp' && d.sdp && typeof d.sdp.sdp === 'string' && d.sdp.sdp.length < 12000) {
    let P = peers.get(id)
    try {
      if (d.sdp.type === 'offer' && P?.pc && P.pc.connectionState !== 'closed' && P.pc.remoteDescription && P.pc.signalingState === 'stable') {
        // they're trying a new route on the same call
        await P.pc.setRemoteDescription(d.sdp)
        await P.pc.setLocalDescription(await P.pc.createAnswer())
        sendTo(id, { k: 'v', a: 'sdp', sdp: P.pc.localDescription.toJSON() })
      } else if (d.sdp.type === 'offer') {
        if (P) hangUp(id, false) // a fresh call from them replaces an old one
        await loadIce()
        P = newPc(id, false)
        voiceOn.set(id, true)
        await P.pc.setRemoteDescription(d.sdp)
        for (const tr of P.pc.getTransceivers()) {
          if (tr.receiver.track?.kind !== 'audio') continue
          tr.direction = 'sendrecv'
          if (micTrack) await tr.sender.replaceTrack(micTrack)
        }
        await P.pc.setLocalDescription(await P.pc.createAnswer())
        sendTo(id, { k: 'v', a: 'sdp', sdp: P.pc.localDescription.toJSON() })
      } else if (d.sdp.type === 'answer' && P?.pc) {
        await P.pc.setRemoteDescription(d.sdp)
      } else return
      for (const c of P.queue.splice(0)) P.pc.addIceCandidate(c).catch(() => {})
    } catch { hangUp(id) }
  } else if (d.a === 'ice' && d.c && typeof d.c === 'object') {
    const P = peers.get(id)
    if (!P?.pc) return
    if (P.pc.remoteDescription) P.pc.addIceCandidate(d.c).catch(() => {})
    else if (P.queue.length < 50) P.queue.push(d.c)
  }
}
onDirect((id, d) => { if (d.k === 'v') gotSignal(id, d) })
onPeers((what, id) => {
  if (what === 'leave') { voiceOn.delete(id); hangUp(id, false) }
  else if (what === 'reset') { for (const id2 of [...peers.keys()]) hangUp(id2, false); voiceOn.clear() }
  else if (what === 'join' && on()) {
    if (netMode() === 'ws') sendTo(id, { k: 'v', a: 'hi' })
    else if (mic) p2pRoom()?.addStream(mic, id)
  }
})

/* ------------------------------------------------------------------ every frame / every second */
function frame() {
  loop = requestAnimationFrame(frame)
  const me = live.me
  if (!me || !ctx) return
  const L = ctx.listener, y = me.feet + 1.55, fx = Math.sin(me.yaw), fz = Math.cos(me.yaw)
  if (L.positionX) {
    const t = ctx.currentTime
    L.positionX.setTargetAtTime(me.x, t, 0.05); L.positionY.setTargetAtTime(y, t, 0.05); L.positionZ.setTargetAtTime(me.z, t, 0.05)
    L.forwardX.setTargetAtTime(fx, t, 0.05); L.forwardY.setTargetAtTime(0, t, 0.05); L.forwardZ.setTargetAtTime(fz, t, 0.05)
    L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0
  } else { L.setPosition(me.x, y, me.z); L.setOrientation(fx, 0, fz, 0, 1, 0) }
  for (const [id, P] of peers) {
    if (!P.out) continue
    const p = where(id)
    if (!p) continue
    const pn = P.out.panner
    if (pn.positionX) { const t = ctx.currentTime; pn.positionX.setTargetAtTime(p.x, t, 0.05); pn.positionY.setTargetAtTime(p.feet + 1.5, t, 0.05); pn.positionZ.setTargetAtTime(p.z, t, 0.05) }
    else pn.setPosition(p.x, p.feet + 1.5, p.z)
    live.voiceLevel.set(id, level(P.out.an, P.out.buf))
  }
  if (meAnalyser) live.voiceLevel.set('me', micTrack?.enabled ? level(meAnalyser.an, meAnalyser.buf) : 0)
}
function level(an, buf) {
  an.getByteTimeDomainData(buf)
  let s = 0
  for (let i = 0; i < buf.length; i += 4) { const v = (buf[i] - 128) / 128; s += v * v }
  return Math.min(1, Math.sqrt(s / (buf.length / 4)) * 6)
}
/** call the people who came close, hang up on the ones who walked far away (once a second) */
function manage() {
  let near = 0
  for (const [id, P] of peers) if (P.out && distTo(id) < NEAR) near++
  if (useVoice.getState().near !== near) useVoice.getState().set({ near })
  if (netMode() !== 'ws') return
  for (const id of live.players.keys()) {
    const d = distTo(id), P = peers.get(id)
    if (P && d > FAR) hangUp(id)
    else if (!P && d < NEAR && voiceOn.get(id) && initiator(id)) call(id)
  }
}

/* ------------------------------------------------------------------ the mic button */
export async function startVoice() {
  if (on()) return
  const V = useVoice.getState()
  V.set({ state: 'starting', error: '' })
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) throw new Error('unsupported')
    // iOS: let the page play and record at the same time
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record' } catch { /* older Safari */ }
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)()
    // browsers only start sound after a tap: try now, and again on the first touch if needed
    if (ctx.state !== 'running') {
      ctx.resume().catch(() => {})
      const wake = () => { ctx?.resume().catch(() => {}); if (ctx?.state === 'running') ['pointerdown', 'keydown', 'touchend'].forEach((e) => window.removeEventListener(e, wake, true)) }
      ;['pointerdown', 'keydown', 'touchend'].forEach((e) => window.addEventListener(e, wake, true))
    }
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
    micTrack = mic.getAudioTracks()[0]
    const an = ctx.createAnalyser(); an.fftSize = 512
    ctx.createMediaStreamSource(mic).connect(an)
    meAnalyser = { an, buf: new Uint8Array(an.fftSize) }
  } catch (e) {
    const denied = e?.name === 'NotAllowedError' || e?.name === 'SecurityError'
    V.set({ state: 'error', error: denied ? 'Microphone blocked. Allow it in your browser settings, then tap again.' : e?.message === 'unsupported' ? 'Voice is not supported in this browser.' : 'No microphone found.' })
    return
  }
  V.set({ state: 'on' })
  if (V.ptt) micTrack.enabled = false // push-to-talk: silent until the button is held
  loadIce()
  try { localStorage.removeItem('garden-voice') } catch { /* private mode */ }
  cancelAnimationFrame(loop); loop = requestAnimationFrame(frame)
  clearInterval(timer); timer = setInterval(manage, 1000)
  if (netMode() === 'ws') {
    // tell everyone my voice is on; the nearby ones call (or get called) right away
    for (const id of live.players.keys()) { lastHi.set(id, Date.now()); sendTo(id, { k: 'v', a: 'hi' }) }
    setTimeout(manage, 300)
  } else {
    const room = p2pRoom()
    if (room) {
      room.onPeerStream((stream, id) => { if (ctx && on()) attach(id, stream) })
      room.addStream(mic)
    }
  }
}
/** push-to-talk on / off (a setting, remembered) */
export function setPtt(on) {
  try { localStorage.setItem('garden-ptt', on ? '1' : '0') } catch { /* */ }
  useVoice.getState().set({ ptt: on, talking: false })
  if (micTrack) micTrack.enabled = !on && useVoice.getState().state === 'on'
}
/** push-to-talk: hold to talk */
export function talk(down) {
  const V = useVoice.getState()
  if (!V.ptt || !micTrack || V.state === 'muted') return
  micTrack.enabled = down
  V.set({ talking: down })
}
/** mute / unmute my mic (I still hear the others) */
export function toggleMute() {
  const V = useVoice.getState()
  if (!micTrack) return
  if (V.ptt) return
  micTrack.enabled = V.state !== 'on'
  V.set({ state: micTrack.enabled ? 'on' : 'muted' })
}
export function stopVoice() {
  try { localStorage.setItem('garden-voice', 'off') } catch { /* private mode */ }
  if (netMode() === 'ws') for (const id of live.players.keys()) sendTo(id, { k: 'v', a: 'off' })
  else try { if (mic) p2pRoom()?.removeStream(mic) } catch { /* left */ }
  for (const id of [...peers.keys()]) hangUp(id, false)
  mic?.getTracks().forEach((t) => t.stop())
  mic = micTrack = meAnalyser = null
  cancelAnimationFrame(loop); clearInterval(timer)
  live.voiceLevel.clear()
  useVoice.getState().set({ state: 'off', near: 0 })
}
