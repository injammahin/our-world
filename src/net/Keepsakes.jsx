import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { live } from '../store'
import { heightAt } from '../world/terrain'
import { useKeep, isRead } from './keep'
import { useNet } from './net'
import { useLetters } from '../ui/letters'

// What people leave in the garden: flowers planted together (everyone sees them, with both names)
// and love letters (a glowing envelope only the one it's for can see and open).

export const LOVE = ['#ff6fa8', '#ff9a3d', '#b07cff', '#ff4d6d', '#ffd24d', '#6fc3ff', '#ff8fd0', '#f2f2ff']
const PETAL = (() => { const g = new THREE.SphereGeometry(1, 12, 8); g.scale(0.5, 0.12, 1); g.translate(0, 0, 0.9); return g })()
const CENTER = new THREE.SphereGeometry(0.11, 12, 10)
const STEM = new THREE.CylinderGeometry(0.018, 0.024, 1, 6); STEM.translate(0, 0.5, 0)
const LEAF = (() => { const g = new THREE.SphereGeometry(1, 8, 6); g.scale(0.25, 0.04, 0.6); g.translate(0, 0, 0.5); return g })()
const GREEN = new THREE.MeshStandardMaterial({ color: '#3f8f3a', roughness: 0.7 })
const GOLD = new THREE.MeshStandardMaterial({ color: '#ffd76a', emissive: '#ffb02e', emissiveIntensity: 0.6, roughness: 0.5 })
const mats = LOVE.map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, roughness: 0.45, side: THREE.DoubleSide }))

function LoveFlower({ it }) {
  const root = useRef(), head = useRef(), label = useRef()
  const y = useMemo(() => heightAt(it.x, it.z), [it.x, it.z])
  const m = mats[(it.kind | 0) % mats.length]
  const date = useMemo(() => new Date(it.t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }), [it.t])
  useFrame(({ camera }) => {
    const d = Math.hypot(camera.position.x - it.x, camera.position.z - it.z)
    if (root.current) root.current.visible = d < 120
    if (head.current) { head.current.rotation.y = live.time * 0.25; head.current.position.y = 0.95 + Math.sin(live.time * 1.3 + it.x) * 0.02 }
    if (label.current) label.current.style.opacity = d < 9 ? '1' : '0'
  })
  return (
    <group ref={root} position={[it.x, y, it.z]}>
      <mesh geometry={STEM} material={GREEN} scale={[1, 0.95, 1]} />
      <mesh geometry={LEAF} material={GREEN} position={[0, 0.3, 0]} rotation={[-0.5, 0.4, 0]} />
      <mesh geometry={LEAF} material={GREEN} position={[0, 0.45, 0]} rotation={[-0.5, 3.6, 0]} />
      <group ref={head} position={[0, 0.95, 0]} rotation={[0, 0, 0]}>
        <group rotation={[-0.35, 0, 0]}>
          {Array.from({ length: 7 }, (_, i) => (
            <mesh key={i} geometry={PETAL} material={m} rotation={[-0.35, (i / 7) * Math.PI * 2, 0]} scale={0.22} />
          ))}
          <mesh geometry={CENTER} material={GOLD} />
        </group>
      </group>
      <pointLight color={LOVE[(it.kind | 0) % LOVE.length]} intensity={0.6} distance={3} position={[0, 1, 0]} />
      <Html position={[0, 1.45, 0]} center zIndexRange={[15, 0]} style={{ pointerEvents: 'none' }}>
        <div ref={label} className="keep-tag">🌷 {(it.names || []).join(' & ')}<small>{date}</small></div>
      </Html>
    </group>
  )
}

const ENV = new THREE.BoxGeometry(0.42, 0.28, 0.02)
const ENV_M = new THREE.MeshStandardMaterial({ color: '#fff4ea', emissive: '#ffd9e6', emissiveIntensity: 0.5, roughness: 0.6 })
const HEART = (() => {
  const s = new THREE.Shape(); s.moveTo(0, -0.06); s.bezierCurveTo(-0.11, 0.01, -0.06, 0.09, 0, 0.04); s.bezierCurveTo(0.06, 0.09, 0.11, 0.01, 0, -0.06)
  return new THREE.ShapeGeometry(s, 12)
})()
const HEART_M = new THREE.MeshBasicMaterial({ color: '#ff3d77', side: THREE.DoubleSide })

function Envelope({ it, idx }) {
  const g = useRef()
  const y = useMemo(() => heightAt(it.x, it.z), [it.x, it.z])
  useMemo(() => {
    live.birds[1000 + idx] = { pos: new THREE.Vector3(it.x, y + 1.3, it.z), r: 0.5, tap: () => useLetters.getState().set({ open: it.id }) }
    return () => { delete live.birds[1000 + idx] }
  }, [it.id, idx])
  useFrame(() => {
    const o = g.current
    if (!o) return
    o.position.y = y + 1.3 + Math.sin(live.time * 1.6 + idx) * 0.1
    o.rotation.y = live.time * 0.8
    live.birds[1000 + idx]?.pos.set(it.x, o.position.y, it.z)
  })
  return (
    <group ref={g} position={[it.x, y + 1.3, it.z]}>
      <mesh geometry={ENV} material={ENV_M} />
      <mesh geometry={HEART} material={HEART_M} position={[0, 0, 0.012]} />
      <mesh geometry={HEART} material={HEART_M} position={[0, 0, -0.012]} rotation={[0, Math.PI, 0]} />
      <pointLight color="#ff9ac0" intensity={0.8} distance={4} />
      <Html position={[0, 0.42, 0]} center zIndexRange={[15, 0]} style={{ pointerEvents: 'none' }}><div className="keep-tag env">💌 from {it.from}</div></Html>
    </group>
  )
}

export const mine = (it, me) => it.type === 'letter' && me && String(it.to || '').trim().toLowerCase() === String(me.name || '').trim().toLowerCase()

export default function Keepsakes() {
  const items = useKeep((s) => s.items), me = useNet((s) => s.me)
  const flowers = items.filter((it) => it.type === 'flower')
  const letters = items.filter((it) => mine(it, me) && !isRead(it.id))
  // clear old tap targets for letters that were read
  for (let i = letters.length; i < 60; i++) delete live.birds[1000 + i]
  return (
    <>
      {flowers.slice(-150).map((it) => <LoveFlower key={it.id} it={it} />)}
      {letters.slice(-20).map((it, i) => <Envelope key={it.id} it={it} idx={i} />)}
    </>
  )
}
