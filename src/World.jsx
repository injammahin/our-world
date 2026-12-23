import { useFrame } from '@react-three/fiber'
import { EffectComposer, Bloom, Vignette, DepthOfField } from '@react-three/postprocessing'
import { useRef } from 'react'
import { Terrain, Grass, SpriteFlowers, LeafSprites, SpriteScale, Sky, Clouds, SUN, FOG } from './world/Landscape'
import { Pollen, DriftingPetals, LightRays } from './world/Atmosphere'
import Flowers from './flowers/Flowers'
import PhotoFlowers from './garden/PhotoFlowers'
import Butterflies from './creatures/Butterflies'
import Rabbits from './creatures/Rabbits'
import { RecordTap } from './ui/Recorder'
import CameraDirector from './camera/CameraDirector'
import Planets from './night/Planets'
import Peacocks from './creatures/Peacock'
import Pets from './creatures/Pets'
import Animals3D, { Gliders } from './creatures/Animals3D'
import Players from './net/Players'
import Keepsakes from './net/Keepsakes'
import Weather from './world/Weather'
import { windUniforms } from './shaders/wind'
import { live } from './store'
import { REEL, reel, tod } from './night/tod'
import { NightGrade } from './night/NightGrade'
import Fireflies from './night/Fireflies'
import NightFlowers from './night/NightFlowers'
import FireflyHearts from './night/FireflyHearts'
import DayNightFlowers from './night/DayNightFlowers'
import RealGrass from './night/RealGrass'
import { ReelDriver, ReelCamera, updateOverlay, applyTime } from './night/Reel'
import Gallery from './gallery/Gallery'
import Cockatiels from './creatures/Cockatiels'
import { MOON, sm } from './night/tod'
import { useValley } from './store'
import { sfx, setNightSound } from './audio/ambience'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { HER } from './config'

const QUALITY = {
  low: { flowers: 0.4, grass: 45000, sprites: 110000, leaves: 60000, realGrass: 50000, fireflies: 600, pollen: 600, butterflies: 12, shadows: 512, dof: false, msaa: 0 },
  medium: { flowers: 0.65, grass: 80000, sprites: 200000, leaves: 120000, realGrass: 100000, fireflies: 1000, pollen: 1100, butterflies: 18, shadows: 1024, dof: false, msaa: 0 },
  high: { flowers: 1, grass: 140000, sprites: 380000, leaves: 240000, realGrass: 200000, fireflies: 1400, pollen: 1600, butterflies: 24, shadows: 2048, dof: false, msaa: 2 },
}

function Clock() {
  useFrame((_, dt) => {
    live.time = REEL ? 40 + reel.t : live.time + Math.min(dt, 0.05)   // reel mode: time comes from the frame number
    windUniforms.uTime.value = live.time
    if (REEL) updateOverlay(reel.t)
  }, -10)
  return null
}

/** explore mode: the day / night button. The sun sinks, the moon rises, then the galaxy, stars and shooting stars come out */
const MOON_DIR = new THREE.Vector3(0.45, 0, -0.89).normalize()
function DayNight() {
  const { scene } = useThree()
  const s = useRef({ p: new URLSearchParams(location.search).has('night') ? 1 : 0 })
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), target = useValley.getState().night ? 1 : 0, st = s.current
    st.p += Math.sign(target - st.p) * Math.min(Math.abs(target - st.p), dt / (live.skySlow ? 40 : 7)) // the garden's own dusk and dawn take their time
    if (Math.abs(target - st.p) < 1e-4) live.skySlow = false
    const e = st.p * st.p * (3 - 2 * st.p)
    const el = -0.1 + 0.36 * sm(0.45, 1, e)
    MOON.set(MOON_DIR.x * Math.cos(el), Math.sin(el), MOON_DIR.z * Math.cos(el)).normalize()
    applyTime(2 + e * 16, scene)
    // crickets at night, and a swish for every shooting star (same timing as the sky shader)
    const n = tod.uNight.value
    if (Math.abs(n - (st.ns ?? -1)) > 0.02) { st.ns = n; setNightSound(n) }
    if (n > 0.85) for (let k = 0; k < 3; k++) {
      const id = Math.floor(live.time / (4 + k * 2.7) + k * 0.37)
      if (st['s' + k] !== undefined && id !== st['s' + k]) sfx.shoot()
      st['s' + k] = id
    }
  }, -9)
  return null
}

const SUNSET_C = new THREE.Color('#ff7a4a'), MOON_C = new THREE.Color('#bcd0ff')
/** warm sun whose shadow frustum follows the camera (rabbits and butterflies cast soft shadows) */
function Sun({ mapSize }) {
  const light = useRef()
  useFrame(({ camera }) => {
    const l = light.current
    if (!l) return
    l.target.position.set(camera.position.x, camera.position.y - 1, camera.position.z - 6)
    l.position.copy(l.target.position).addScaledVector(SUN, 40)
    l.target.updateMatrixWorld()
    const n = tod.uNight.value, d = tod.uDusk.value
    l.intensity = 2.3 * (1 - 0.35 * d) * (1 - 0.25 * n)
    l.color.set('#ffb877').lerp(SUNSET_C, d).lerp(MOON_C, n)
  })
  return (
    <directionalLight
      ref={light} intensity={2.3} color="#ffb877" castShadow
      shadow-mapSize={[mapSize, mapSize]} shadow-bias={-0.0004} shadow-normalBias={0.02}
      shadow-camera-left={-14} shadow-camera-right={14} shadow-camera-top={14} shadow-camera-bottom={-14} shadow-camera-near={1} shadow-camera-far={90}
    />
  )
}

const FX = new URLSearchParams(window.location.search).get('fx') !== '0' // ?fx=0 turns off post effects (debugging)

export default function World({ quality = 'high' }) {
  const q = QUALITY[quality] || QUALITY.high
  return (
    <>
      <Clock />
      <SpriteScale />
      <fog attach="fog" args={[FOG.color, FOG.near, FOG.far]} />
      <hemisphereLight args={['#ffd9b4', '#4f6a2a', 1.05]} />
      <Sun mapSize={q.shadows} />
      <Sky />
      {!REEL && <Planets />}
      <Clouds />
      <Terrain />
      <Grass count={REEL ? Math.round(q.grass * 0.5) : q.grass} />
      {REEL && !location.search.includes('nog') && <RealGrass blades={q.realGrass} />}
      <LeafSprites count={q.leaves} />
      <SpriteFlowers count={q.sprites} />
      {/* hand-built 3D species are now a supporting cast; the photo library leads */}
      <PhotoFlowers quality={quality} />
      {!REEL && <Rabbits />}
      {!location.search.includes('nob') && <Butterflies count={q.butterflies} />}
      <Pollen count={q.pollen} />
      <DriftingPetals count={quality === 'low' ? 110 : 200} />
      <LightRays />
      {REEL ? <><ReelDriver /><ReelCamera /></> : <><CameraDirector /><DayNight /><RecordTap /></>}
      {!REEL && <Gallery />}
      {!REEL && <Cockatiels flyers={quality === 'low' ? 2 : 3} />}
      {!REEL && <Peacocks />}
      {!REEL && <Animals3D />}
      {!REEL && <Gliders count={quality === 'low' ? 6 : 10} />}
      {!REEL && <Players />}
      {!REEL && <Keepsakes />}
      {!REEL && <Weather count={quality === 'low' ? 900 : 1600} />}
      {REEL && <DayNightFlowers />}
      {REEL && <NightFlowers />}
      <Fireflies count={q.fireflies} />
      <FireflyHearts text={new URLSearchParams(location.search).get('to') || HER} />
      {FX && <EffectComposer multisampling={q.msaa} enableNormalPass={false}>
        {q.dof ? <DepthOfField worldFocusDistance={4.5} worldFocusRange={9} bokehScale={2.2} /> : <></>}
        <NightGrade />
        <Bloom mipmapBlur luminanceThreshold={0.82} luminanceSmoothing={0.25} intensity={0.45} radius={0.65} />
        <Vignette eskil={false} offset={0.35} darkness={0.42} />
      </EffectComposer>}
    </>
  )
}
