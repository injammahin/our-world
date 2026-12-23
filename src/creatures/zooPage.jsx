import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { ZooPreview } from './Animals3D'

/** /?zoo — a little studio to see every animal up close */
const Q = new URLSearchParams(location.search), ROW = Q.get('row'), r = ROW === null ? null : +ROW, H = +(Q.get('h') || 0.9), DZ = +(Q.get('d') || 2.6)
export default function ZooPage() {
  const cam = r === null ? [4, 4.5, -4] : [4, H, r * 1.4 - DZ], tgt = r === null ? [4, 0, 5] : [4, H * 0.25, r * 1.4]
  return (
    <Canvas shadows camera={{ position: cam, fov: 50 }} style={{ position: 'fixed', inset: 0, background: '#cfe6f5' }}>
      <hemisphereLight args={['#fff4e0', '#6a8a4a', 1.1]} />
      <directionalLight position={[5, 10, 4]} intensity={2} castShadow />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[4, 0, 9]}><planeGeometry args={[30, 30]} /><meshStandardMaterial color="#7aa65a" /></mesh>
      <ZooPreview />
      <OrbitControls target={tgt} />
    </Canvas>
  )
}
