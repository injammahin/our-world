// Shared GPU wind: layered travelling waves + gusts, plus a soft push away from the mouse.
import * as THREE from 'three'

export const windUniforms = {
  uTime: { value: 0 },
  uPointer: { value: new THREE.Vector3(0, -100, 0) },
  uPointerOn: { value: 0 },
  uWindStrength: { value: 1 },
  uCam: { value: new THREE.Vector3() }, // the camera, for wrapping the infinite garden around her
  uClear: { value: new THREE.Vector4(0, 0, 0, 0) }, // x, z, -, strength: flowers lean aside around the talking bunny
}

export const windGLSL = /* glsl */ `
  uniform float uTime, uPointerOn, uWindStrength;
  uniform vec3 uPointer;
  uniform vec4 uClear;
  uniform vec3 uCam;
  // the infinite garden: move an instance to its copy nearest the camera (it repeats every T metres)
  vec3 wrapPos(vec3 p, float T) { vec2 w = p.xz + T * floor((uCam.xz - p.xz) / T + 0.5); return vec3(w.x, p.y, w.y); }
  // things fade in and out at the edge of their tile, so nothing pops
  float wrapFade(vec3 p, float T) { vec2 d = abs(p.xz - uCam.xz); return 1.0 - smoothstep(T * 0.5 - T * 0.16, T * 0.5 - 0.5, max(d.x, d.y)); }
  float gustAt(vec2 p, float t) {
    return 0.6 + 0.4 * sin(t * 0.21 + p.x * 0.013) + 0.55 * pow(max(0.5 + 0.5 * sin(t * 0.37 - p.x * 0.05 - p.y * 0.035), 0.0), 6.0);
  }
  // horizontal displacement for a point at height k (0 root .. 1 tip) of a plant rooted at p
  vec2 windAt(vec2 p, float k, float flex, float t) {
    float g = gustAt(p, t) * uWindStrength;
    float w = sin(t * 1.3 + p.x * 0.35 + p.y * 0.21) * 0.6 + sin(t * 2.3 + p.x * 0.9 - p.y * 0.6) * 0.25 + sin(t * 0.7 - p.y * 0.12) * 0.5;
    vec2 d = vec2(0.85, 0.35) * (w * 0.55 + 0.45) * g + vec2(-0.3, 0.8) * sin(t * 1.9 + p.x * 1.7) * 0.18;
    return d * flex * k * k;
  }
  vec2 pointerPush(vec2 p, float k, float flex) {
    vec2 dv = p - uPointer.xz;
    float d = length(dv);
    float f = uPointerOn * smoothstep(2.6, 0.0, d);
    vec2 cv = p - uClear.xy;
    float cd = length(cv);
    vec2 clear = (cd > 1e-3 ? cv / cd : vec2(0.0)) * uClear.w * smoothstep(1.5, 0.15, cd) * 0.75 * k * k;
    return (d > 1e-3 ? dv / d : vec2(0.0)) * f * 0.55 * k * k * flex + clear;
  }
`
