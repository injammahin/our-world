import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import gsap from 'gsap'
import { PATH, heightAt } from '../world/terrain'
import { useValley, live } from '../store'
import { windUniforms } from '../shaders/wind'
import { SPECIES } from '../flowers/geometry'
import { sfx } from '../audio/ambience'

const damp = THREE.MathUtils.damp
const clamp = THREE.MathUtils.clamp
// names for the photo flowers (the 3D species carry their own)
const NAMES = {
  lily: ['Lily', 'Lilium — for Nowrin'], rose: ['Rose', 'Rosa — the one he picked for you'], sunflower: ['Sunflower', 'Helianthus — always facing the light'],
  spider: ['Blue spider lily', 'Lycoris sprengeri'], poppy: ['Poppy', 'Papaver — a windflower of the meadow'], cosmos: ['Cosmos', 'Cosmos bipinnatus — dancing in the wind'],
}

// the walkable garden: anywhere within BOUND metres of the winding path
const BOUND = 13
const PTS = PATH.getSpacedPoints(160)
function keepInGarden(s) {
  let b = 1e9, bp = PTS[0]
  for (const p of PTS) { const d = (p.x - s.x) ** 2 + (p.z - s.z) ** 2; if (d < b) { b = d; bp = p } }
  const d = Math.sqrt(b)
  if (d > BOUND) { const k = BOUND / d; s.x = bp.x + (s.x - bp.x) * k; s.z = bp.z + (s.z - bp.z) * k }
}

const WALK = 2.4, RUN = 5 // m/s
const EYE = 1.6, LOOK = -0.16 // standing eye height (m) and a gentle downward gaze over the flower heads
const KEYS = {}

/**
 * Free-roam game camera:
 *  touch  — joystick: walk · one finger: look around · pinch: move forward / back
 *           two-finger drag: rise / lower and slide sideways · double-tap the ground: walk there
 *  mouse  — drag: look · scroll: forward / back · WASD / arrows: walk · Q / E: down / up · Shift: run
 *  tap a bird, a photo or a flower to interact
 */
export default function CameraDirector() {
  const { camera, gl } = useThree()
  const focus = useValley((s) => s.focus)
  const s = useMemo(() => {
    const p0 = PATH.getPointAt(0), p1 = PATH.getPointAt(0.03)
    return {
      x: p0.x, z: p0.z, h: EYE, hT: EYE, vx: 0, vz: 0, dash: 0, slide: 0, phase: 0,
      yaw: Math.atan2(p1.x - p0.x, p1.z - p0.z), yawT: 0, pitch: LOOK, pitchT: LOOK, f: 0, intro: 0,
      lastInput: 0, drag: null, moved: 0, pointerT: 0, cx: 0, cy: 0, cxS: 0, cyS: 0, goto: null, lastTap: null,
      pts: new Map(), pinch: null,
      pos: new THREE.Vector3(), look: new THREE.Vector3(), focusPos: new THREE.Vector3(), focusLook: new THREE.Vector3(),
    }
  }, [])
  s.yawT ||= s.yaw
  live.teleport = (x, z, yaw) => { s.x = x; s.z = z; s.vx = s.vz = 0; s.dash = s.slide = 0; s.goto = null; if (yaw !== undefined) s.yaw = s.yawT = yaw; s.gyS = undefined }
  // games with other players: a shove when punched, standing still (countdown, knocked out), turning to someone
  live.knock = (dx, dz) => { s.vx += dx; s.vz += dz; s.goto = null }
  live.face = (x, z) => { s.yaw = s.yawT = Math.atan2(x - s.x, z - s.z) }
  if (typeof window !== 'undefined') window.__cam = s // console: __cam.x = 500 to jump across the garden
  const tmp = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), ray: new THREE.Raycaster(), ndc: new THREE.Vector2(), q: new THREE.Vector3(), w: new THREE.Vector3() }), [])
  const fTween = useRef()

  // intro flight
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    if (q.has('p')) {
      const p = PATH.getPointAt(clamp(Number(q.get('p')), 0, 1)); s.x = p.x; s.z = p.z
      s.intro = 1; useValley.getState().set({ started: true }); return
    }
    const tw = gsap.to(s, { intro: 1, duration: 7, ease: 'power2.inOut', delay: 0.5, onComplete: () => useValley.getState().set({ started: true }) })
    return () => tw.kill()
  }, [])

  // focus in / out on a flower or a photo
  useEffect(() => {
    fTween.current?.kill()
    if (focus?.frame) {
      sfx.bell()
      const h = focus.position, n = focus.n
      s.focusLook.set(h.x, h.y, h.z)
      s.focusPos.set(h.x + n.x * 2.1, h.y + 0.02, h.z + n.z * 2.1)
      fTween.current = gsap.to(s, { f: 1, duration: 2.2, ease: 'power3.inOut' })
    } else if (focus) {
      const h = focus.position
      const dir = tmp.a.set(camera.position.x - h.x, 0, camera.position.z - h.z).normalize()
      s.focusLook.set(h.x, h.y + 0.02, h.z)
      s.focusPos.set(h.x + dir.x * 0.75, h.y + 0.3, h.z + dir.z * 0.75)
      fTween.current = gsap.to(s, { f: 1, duration: 1.8, ease: 'power3.inOut' })
    } else {
      fTween.current = gsap.to(s, { f: 0, duration: 1.6, ease: 'power3.inOut' })
    }
  }, [focus])

  // input
  useEffect(() => {
    const el = gl.domElement
    const ready = () => s.intro > 0.98
    const leaveFocus = () => useValley.getState().focus && useValley.getState().set({ focus: null })
    const touched = () => { s.lastInput = live.time; s.goto = null; if (!useValley.getState().moved) useValley.getState().set({ moved: true }) }

    const onWheel = (e) => {
      e.preventDefault()
      if (!ready()) return
      leaveFocus(); touched()
      const d = e.ctrlKey ? -e.deltaY : e.deltaY // trackpad pinch: spread = forward
      if (Math.abs(d) > 0.5) { s.scrollDir = Math.sign(d); s.scrollT = live.time }
    }
    const pointerToRay = (x, y) => {
      const r = el.getBoundingClientRect()
      tmp.ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1)
      tmp.ray.setFromCamera(tmp.ndc, camera)
      return tmp.ray.ray
    }
    const groundHit = (ray) => {
      let prev = 0
      for (let t = 0.5; t < 90; t += t < 10 ? 0.15 : 0.6) {
        ray.at(t, tmp.q)
        if (tmp.q.y < heightAt(tmp.q.x, tmp.q.z) + 0.35) { ray.at((t + prev) / 2, tmp.q); return tmp.q }
        prev = t
      }
      return null
    }
    const birdHit = (ray) => {
      let best = null, bd = 30
      for (const b of live.birds) {
        if (!b) continue
        tmp.w.copy(b.pos).sub(ray.origin)
        const along = tmp.w.dot(ray.direction)
        if (along < 0.2 || along > bd) continue
        const perp = Math.sqrt(Math.max(0, tmp.w.lengthSq() - along * along))
        if (perp < b.r + along * 0.012) { bd = along; best = b }
      }
      return best
    }
    const twoFinger = () => {
      const [a, b] = [...s.pts.values()]
      return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }
    }
    const onDown = (e) => {
      s.pts.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType })
      el.setPointerCapture?.(e.pointerId)
      if (s.pts.size === 1) {
        s.drag = { x: e.clientX, y: e.clientY, yaw: s.yawT, pitch: s.pitchT, t: performance.now() }
        s.moved = 0
      } else if (s.pts.size === 2) {
        s.drag = null; s.moved = 99 // a two-finger gesture is never a tap
        s.pinch = twoFinger()
      }
    }
    const onMove = (e) => {
      const pt = s.pts.get(e.pointerId)
      if (pt) { pt.x = e.clientX; pt.y = e.clientY }
      if (s.pts.size >= 2 && s.pinch && ready()) {
        const g = twoFinger(), k = 1 / Math.max(320, Math.min(window.innerWidth, window.innerHeight))
        const dd = g.d - s.pinch.d                    // spread: walk forward · squeeze: back
        if (Math.abs(dd) > 0.5) { s.scrollDir = Math.sign(dd); s.scrollT = live.time }
        s.hT = clamp(s.hT - (g.my - s.pinch.my) * k * 5, 0.45, 7) // both fingers up: rise
        s.slide += -(g.mx - s.pinch.mx) * k * 5       // both fingers sideways: slide
        s.pinch = g; leaveFocus(); touched()
        return
      }
      if (s.drag && pt) {
        const dx = e.clientX - s.drag.x, dy = e.clientY - s.drag.y
        s.moved = Math.max(s.moved, Math.hypot(dx, dy))
        const k = e.pointerType === 'touch' ? 0.0062 : 0.0042
        s.yawT = s.drag.yaw - dx * k
        s.pitchT = clamp(s.drag.pitch - dy * k * 0.8, -1.1, 1.1)
        if (s.moved > 6) { s.lastInput = live.time; s.goto = null }
        el.style.cursor = 'grabbing'
        return
      }
      if (e.pointerType !== 'mouse') return
      const rr = el.getBoundingClientRect()
      s.cx = ((e.clientX - rr.left) / rr.width) * 2 - 1
      s.cy = -(((e.clientY - rr.top) / rr.height) * 2 - 1)
      const ray = pointerToRay(e.clientX, e.clientY), hit = groundHit(ray)
      if (hit) { windUniforms.uPointer.value.copy(hit); s.pointerT = live.time }
      el.style.cursor = birdHit(ray) || frameHit(ray) || nearestFlower(ray) ? 'pointer' : 'grab'
    }
    const onUp = (e) => {
      s.pts.delete(e.pointerId)
      if (s.pts.size === 1) { // one finger lifted from a pinch: carry on looking with the other
        const [p] = [...s.pts.values()]; s.pinch = null
        s.drag = { x: p.x, y: p.y, yaw: s.yawT, pitch: s.pitchT, t: performance.now() }; s.moved = 99
        return
      }
      if (s.pts.size > 0) return
      s.pinch = null
      const wasClick = s.drag && s.moved < 8 && performance.now() - s.drag.t < 600
      s.drag = null
      el.style.cursor = 'grab'
      if (!wasClick || !ready()) return
      const ray = pointerToRay(e.clientX, e.clientY)
      // touch a bird and it takes off
      const b = birdHit(ray)
      if (b) { b.tap(); return }
      const fr = frameHit(ray)
      if (fr) {
        useValley.getState().set({ focus: { frame: true, name: fr.title, latin: fr.note, position: { x: fr.x, y: fr.y, z: fr.z }, n: fr.n, id: Math.random() } })
        return
      }
      // double-tap the ground: walk there
      const now = performance.now(), lt = s.lastTap
      s.lastTap = { t: now, x: e.clientX, y: e.clientY }
      if (lt && now - lt.t < 350 && Math.hypot(lt.x - e.clientX, lt.y - e.clientY) < 40) {
        const g = groundHit(ray)
        if (g) { leaveFocus(); s.goto = { x: g.x, z: g.z }; s.lastTap = null; sfx.pop?.(); if (!useValley.getState().moved) useValley.getState().set({ moved: true }); return }
      }
      const h = nearestFlower(ray)
      if (h) {
        const sp = SPECIES[h.type], nm = NAMES[h.type] || [sp?.name || 'Flower', sp?.latin || '']
        useValley.getState().set({ focus: { name: sp ? sp.name : nm[0], latin: sp ? sp.latin : nm[1], position: { x: h.x, y: h.y, z: h.z }, id: Math.random() } })
      } else leaveFocus()
    }
    const onCancel = (e) => { s.pts.delete(e.pointerId); if (!s.pts.size) { s.drag = null; s.pinch = null } }
    const onKey = (e) => {
      if (e.target.closest?.('input,textarea')) return
      KEYS[e.code] = e.type === 'keydown'
      if (e.type !== 'keydown') return
      if (e.key === 'Escape') leaveFocus()
      if (/^(Arrow|Key[WASDQE]|Space|PageUp|PageDown)/.test(e.code)) { e.preventDefault(); if (ready()) { leaveFocus(); touched() } }
    }
    const frameHit = (ray) => {
      let best = null, bd = 40
      for (const f of live.frames) {
        if (!f) continue
        const denom = ray.direction.x * f.n.x + ray.direction.z * f.n.z
        if (Math.abs(denom) < 1e-4) continue
        const t = ((f.x - ray.origin.x) * f.n.x + (f.z - ray.origin.z) * f.n.z) / denom
        if (t < 0.3 || t > bd) continue
        const px = ray.origin.x + ray.direction.x * t, py = ray.origin.y + ray.direction.y * t, pz = ray.origin.z + ray.direction.z * t
        const side = (px - f.x) * f.n.z - (pz - f.z) * f.n.x
        if (Math.abs(side) < f.w / 2 + 0.1 && Math.abs(py - f.y) < f.h / 2 + 0.1) { bd = t; best = f }
      }
      return best
    }
    const nearestFlower = (ray) => {
      let best = null, bd = 1e9
      for (const h of live.flowerHeads) {
        tmp.b.set(h.x - camera.position.x, h.y - camera.position.y, h.z - camera.position.z)
        const along = tmp.b.dot(ray.direction)
        if (along < 0.3 || along > 22) continue
        const perp = Math.sqrt(Math.max(0, tmp.b.lengthSq() - along * along))
        const tol = 0.06 + 0.1 * h.s + along * 0.004
        if (perp < tol && along < bd) { bd = along; best = h }
      }
      return best
    }
    const blur = () => { for (const k in KEYS) KEYS[k] = false }
    el.style.cursor = 'grab'
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('blur', blur)
    const noGesture = (e) => e.preventDefault() // iOS: no page zoom while pinching the garden
    document.addEventListener('gesturestart', noGesture)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      window.removeEventListener('blur', blur)
      document.removeEventListener('gesturestart', noGesture)
    }
  }, [camera, gl])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), t = live.time, inp = live.input
    const st = useValley.getState(), ready = s.intro > 0.98

    // ---- movement input: joystick, keys, pinch / wheel dashes, double-tap walks
    let fwd = 0, side = 0, turn = 0, lift = inp.lift
    if (ready) {
      fwd = inp.joy.y + (KEYS.KeyW || KEYS.ArrowUp ? 1 : 0) - (KEYS.KeyS || KEYS.ArrowDown ? 1 : 0)
      if (t - (s.scrollT ?? -9) < 0.35) fwd += s.scrollDir // still scrolling / pinching
      side = inp.joy.x + (KEYS.KeyD ? 1 : 0) - (KEYS.KeyA ? 1 : 0)
      turn = (KEYS.ArrowLeft ? 1 : 0) - (KEYS.ArrowRight ? 1 : 0)
      lift += (KEYS.KeyE || KEYS.Space || KEYS.PageUp ? 1 : 0) - (KEYS.KeyQ || KEYS.PageDown ? 1 : 0)
    }
    if (t < (live.freezeUntil || 0)) { fwd = side = 0; s.goto = null } // a countdown, or knocked out
    if (fwd || side || turn || lift) {
      s.lastInput = t; s.goto = null
      if (st.focus) st.set({ focus: null })
      if (!st.moved) st.set({ moved: true })
    }
    s.yawT += turn * 1.7 * dt
    s.hT = clamp(s.hT + lift * 1.6 * dt, 0.45, s.rideH ? 40 : 7)
    // the bunny is coming to talk: float back down to meet it
    if ((live.visit.phase === 'come' || live.visit.phase === 'talk') && !lift && s.hT > EYE + 0.5) s.hT = damp(s.hT, EYE, 1.2, dt)
    // like a real game: start walking; keep going forward and it builds into a run over a few seconds
    fwd = clamp(fwd, -1, 1); side = clamp(side, -1, 1)
    const push = Math.min(1, Math.hypot(fwd, side))
    if (fwd > 0.3) s.hold = (s.hold || 0) + dt * (KEYS.ShiftLeft || KEYS.ShiftRight ? 3 : 1) * (0.4 + 0.6 * push)
    else s.hold = Math.max(0, (s.hold || 0) - dt * 4)
    const runK = THREE.MathUtils.smoothstep(s.hold, 2.2, 5.5)
    live.runK = runK
    const sp = WALK + (RUN + 1 - WALK) * runK
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), rx = -fz, rz = fx
    let tvx = (fx * fwd + rx * side) * sp, tvz = (fz * fwd + rz * side) * sp
    if (s.goto) {
      const dx = s.goto.x - s.x, dz = s.goto.z - s.z, d = Math.hypot(dx, dz)
      if (d < 0.35) s.goto = null
      else {
        const v = Math.min(WALK * 1.2, d * 1.5); tvx = (dx / d) * v; tvz = (dz / d) * v
        // turn to face where she is walking
        let dy = Math.atan2(dx, dz) - s.yawT; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); s.yawT += dy * Math.min(1, dt * 2.5)
      }
    }
    s.vx = damp(s.vx, tvx, 3.2, dt); s.vz = damp(s.vz, tvz, 3.2, dt) // gentle acceleration and slowing
    // dashes from pinch / scroll glide in smoothly
    const dk = 1 - Math.exp(-dt * 5), d1 = s.dash * dk, s1 = s.slide * dk
    s.dash -= d1; s.slide -= s1
    s.x += s.vx * dt + fx * d1 + rx * s1
    s.z += s.vz * dt + fz * d1 + rz * s1
    // holding hands / riding a peacock: carried along by someone (or something) else
    const fw = live.follow?.()
    if (fw) {
      if ((fwd || side) && live.followRelease && t > (live.followFrom || 0) + 0.8) live.followRelease()
      const k = fw.snap ? 1 : 1 - Math.exp(-dt * 10)
      s.x += (fw.x - s.x) * k; s.z += (fw.z - s.z) * k; s.vx = s.vz = 0; s.dash = s.slide = 0; s.goto = null
      if (fw.yaw !== undefined && !s.drag && s.pts.size === 0) { let dy = fw.yaw - s.yawT; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); s.yawT += dy * Math.min(1, dt * 3) }
      if (fw.y !== undefined) { s.h = s.hT = Math.max(0.45, fw.y - heightAt(s.x, s.z) + EYE); s.rideH = true }
    } else if (s.rideH) { s.rideH = false; s.hT = EYE }
    const speed = Math.hypot(s.vx, s.vz) + Math.abs(d1 / Math.max(dt, 1e-3)) * 0.3
    s.phase += speed * dt * 4.2
    // when running, the view widens a little (no shaking)
    const fovT = 55 + 6 * THREE.MathUtils.smoothstep(speed, WALK, RUN + 1)
    if (Math.abs(camera.fov - fovT) > 0.02) { camera.fov = damp(camera.fov, fovT, 2.5, dt); camera.updateProjectionMatrix() }

    // ---- look: while the rabbit talks, glance down at it; otherwise breathe a little when idle
    const idle = t - s.lastInput
    if (live.visit.phase === 'talk' && !s.drag) { s.pitchT = damp(s.pitchT, st.view === 'third' ? -0.32 : -0.48, 2, dt); s.lifted = false }
    else if (!s.lifted && !s.drag && s.pts.size === 0) { s.pitchT = damp(s.pitchT, LOOK, 1.5, dt); if (Math.abs(s.pitchT - LOOK) < 0.01 || idle < 0.2) s.lifted = true }
    else if (!s.drag && idle > 8 && !s.goto) s.yawT += Math.sin(t * 0.05) * 0.02 * dt
    s.cxS = damp(s.cxS, s.cx, 2, dt)
    s.cyS = damp(s.cyS, s.cy, 2, dt)
    s.yaw = damp(s.yaw, s.yawT, 9, dt)
    s.pitch = damp(s.pitch, s.pitchT, 9, dt)
    s.h = damp(s.h, s.hT, 3, dt)
    windUniforms.uPointerOn.value = damp(windUniforms.uPointerOn.value, t - s.pointerT < 1.5 ? 1 : 0, 3, dt)

    // ---- pose: eye just above the flower heads, with a soft walking bob
    // no head-bob: the view glides; the ground under her is followed smoothly too
    const gy = heightAt(s.x, s.z)
    s.gyS = s.gyS === undefined ? gy : damp(s.gyS, gy, 6, dt)
    const ey = s.gyS + s.h
    const yaw = s.yaw + s.cxS * -0.12, pitch = s.pitch + s.cyS * 0.06
    const cp = Math.cos(pitch), dx3 = Math.sin(yaw) * cp, dy3 = Math.sin(pitch), dz3 = Math.cos(yaw) * cp
    const third = st.view === 'third'
    // feet never go below the ground: floating down (Q) lowers only the view, and on slopes the
    // smoothed ground height can lag behind the real one
    const g0 = heightAt(s.x, s.z)
    const feet = s.rideH ? g0 + (s.h - EYE) : Math.max(g0, s.gyS) + Math.max(0, s.h - EYE)
    // me, for the other players, the bunny and the map
    live.me = live.me || {}
    Object.assign(live.me, { x: s.x, z: s.z, feet, yaw: s.yaw, speed: Math.hypot(s.vx, s.vz) + Math.abs(d1 / Math.max(dt, 1e-3)) * 0.5 })
    let px, py, pz, lx, ly, lz
    if (third) {
      // game camera: behind and a little above her character, looking past her head
      const head = feet + 1.5, dist = 3.3
      px = s.x - dx3 * dist; py = head + 0.5 - dy3 * dist; pz = s.z - dz3 * dist
      lx = s.x + dx3 * 3; ly = head - 0.1 + dy3 * 3; lz = s.z + dz3 * 3
    } else {
      px = s.x; py = ey; pz = s.z
      lx = s.x + dx3 * 6; ly = ey + dy3 * 6 - 0.2 * cp; lz = s.z + dz3 * 6
    }

    // intro: a wide view across the garden gliding down into the flowers
    const e = s.intro
    s.pos.set(THREE.MathUtils.lerp(px + 3, px, e), THREE.MathUtils.lerp(py + 4.2, py, e), THREE.MathUtils.lerp(pz + 16, pz, e))
    s.look.set(THREE.MathUtils.lerp(px - 1, lx, e), THREE.MathUtils.lerp(py - 1.2, ly, e), THREE.MathUtils.lerp(pz - 14, lz, e))
    if (s.f > 0) {
      s.pos.lerp(s.focusPos, s.f)
      s.look.lerp(s.focusLook, s.f)
      const fc = st.focus
      if (fc?.frame) {
        // a slow sway (plus mouse or a finger drag) so the photo's depth reveals itself
        const k = s.f * (Math.sin(t * 0.45) * 0.28 + s.cxS * 0.45 + clamp(s.yaw - s.yawT0, -0.6, 0.6)), ky = s.f * s.cyS * 0.22
        s.pos.x += fc.n.z * k; s.pos.z -= fc.n.x * k; s.pos.y += ky
      }
    } else s.yawT0 = s.yaw
    // never sink below the ground
    s.pos.y = Math.max(s.pos.y, heightAt(s.pos.x, s.pos.z) + 0.3)
    camera.position.copy(s.pos)
    camera.lookAt(s.look)
    windUniforms.uCam.value.copy(s.pos) // the infinite garden wraps around her
    const prog = clamp(Math.hypot(s.x - PTS[0].x, s.z - PTS[0].z) / 120, 0, 1)
    if (Math.abs(st.scrolled - prog) > 0.01) st.set({ scrolled: prog })
  })
  return null
}
