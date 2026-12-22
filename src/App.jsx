import { Suspense, useState, useEffect } from 'react'
import { Canvas } from '@react-three/fiber'
import { PerformanceMonitor, AdaptiveEvents, useProgress } from '@react-three/drei'
import * as THREE from 'three'
import World from './World'
import Overlay from './ui/Overlay'
import { REEL, CODE, SCENE_H } from './night/tod'
import { CodeEditor } from './night/CodeEditor'
import { ReelOverlay } from './night/Reel'
import { HER } from './config'

/** ?q=low | medium | high forces a level; otherwise pick one from the GPU so it runs smoothly out of the box */
function pickQuality() {
  const forced = new URLSearchParams(window.location.search).get('q')
  if (forced) return forced
  // phones and tablets: the light version, so walking around stays smooth
  if (window.matchMedia?.('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900) return 'low'
  try {
    const gl = document.createElement('canvas').getContext('webgl')
    const ext = gl?.getExtension('WEBGL_debug_renderer_info')
    const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''
    if (/rtx|rx [5-9]\d{3}|rx [67]\d{2}0|apple m[2-9]|arc a7/i.test(gpu)) return 'high'
    if (/intel|uhd|iris|mali|adreno|powervr|swiftshader|llvmpipe|basic render|apple gpu/i.test(gpu)) return 'low'
  } catch { /* fall through */ }
  return 'medium'
}
const quality = pickQuality()
const DPR_MAX = Math.min(Math.max(1, window.devicePixelRatio || 1), { low: 1.25, medium: 1.5, high: 2 }[quality] || 1.5)

function Loader() {
  const { progress, active } = useProgress()
  const [gone, setGone] = useState(false)
  useEffect(() => { if (!active && progress >= 100) { const t = setTimeout(() => setGone(true), 1400); return () => clearTimeout(t) } }, [active, progress])
  if (gone) return null
  const done = !active && progress >= 100
  return (
    <div className={`loader ${done ? 'out' : ''}`}>
      <div className="bloom">{Array.from({ length: 8 }, (_, i) => <span key={i} style={{ '--i': i }} />)}<b /></div>
      <p>growing {HER}'s garden… {Math.round(progress)}%</p>
    </div>
  )
}

export default function App() {
  const [dpr, setDpr] = useState(DPR_MAX)
  return (
    <>
      <div style={CODE ? { position: 'fixed', left: 0, top: 0, width: '100%', height: SCENE_H } : { position: 'fixed', inset: 0 }}>
      <Canvas
        frameloop={REEL ? 'never' : 'always'}
        shadows={quality !== 'low'}
        dpr={dpr}
        gl={{ preserveDrawingBuffer: REEL, antialias: false, stencil: false, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
        camera={{ fov: CODE ? 48 : 55, near: 0.05, far: 2000, position: [26, 46, 118] }}
      >
        {/* drop the resolution when the frame rate dips, raise it again when there is headroom */}
        <PerformanceMonitor
          bounds={() => [50, 58]}
          flipflops={6}
          onDecline={() => setDpr((d) => Math.max(1, +(d - 0.1).toFixed(2)))}
          onIncline={() => setDpr((d) => Math.min(DPR_MAX, +(d + 0.1).toFixed(2)))}
        />
        <AdaptiveEvents />
        <Suspense fallback={null}>
          <World quality={quality} />
        </Suspense>
      </Canvas>
      </div>
      {CODE && <><style>{'html,body,#root{background:#000 !important}'}</style><CodeEditor /></>}
      {REEL ? <ReelOverlay /> : <Overlay />}
      <Loader />
    </>
  )
}
