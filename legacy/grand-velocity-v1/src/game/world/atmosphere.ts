// Shared atmosphere: global uniforms (shared by reference across every material),
// height fog with sun in-scattering, sky dome with clouds, time-of-day lighting.
import * as THREE from 'three'
import { getTextures } from './textures'
import { clamp, lerp, smooth } from '../noise'

type V3 = { x: number; y: number; z: number }
type V4 = V3 & { w: number }
export const G = {
  uSunDir: { value: { x: 0.3, y: 0.6, z: -0.7 } as V3 },
  uSunColor: { value: { x: 1, y: 0.95, z: 0.85 } as V3 },
  uFogColor: { value: { x: 0.6, y: 0.7, z: 0.8 } as V3 },
  uFogParams: { value: { x: 0.00022, y: 0.0016, z: 60, w: 1 } as V4 }, // density, height falloff, base height, max
  uWeather: { value: { x: 0, y: 0, z: 0, w: 0 } as V4 }, // wetness, rain, time, tunnel
  uSkyTop: { value: { x: 0.25, y: 0.45, z: 0.8 } as V3 },
  uSkyHorizon: { value: { x: 0.7, y: 0.78, z: 0.85 } as V3 },
}

let patched = false
export function patchShaderChunks() {
  if (patched) return; patched = true
  const S = THREE.ShaderChunk
  S.fog_pars_vertex = `#ifdef USE_FOG\n varying float vFogDepth;\n varying vec3 vFogWorld;\n#endif`
  S.fog_vertex = `#ifdef USE_FOG\n vFogDepth = - mvPosition.z;\n vFogWorld = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif`
  S.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWorld;
 uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uFogColor; uniform vec4 uFogParams; uniform vec4 uWeather;
 vec3 gvFog(vec3 col, vec3 wpos) {
   vec3 ray = wpos - cameraPosition; float dist = length(ray); vec3 dir = ray / max(dist, 1e-3);
   float fall = uFogParams.y; float h0 = cameraPosition.y - uFogParams.z; float dy = ray.y;
   float t = fall * dy; float integ = abs(t) > 1e-4 ? (1.0 - exp(-t)) / t : 1.0;
   float dens = uFogParams.x * exp(-fall * max(h0, -60.0)) * (1.0 + 2.2 * uWeather.y);
   float fogAmt = 1.0 - exp(-dens * dist * integ);
   fogAmt = clamp(fogAmt, 0.0, uFogParams.w);
   float sunAmt = pow(max(dot(dir, uSunDir), 0.0), 7.0);
   vec3 fc = mix(uFogColor, uSunColor * 1.15, sunAmt * 0.55 * (1.0 - uWeather.y * 0.7));
   return mix(col, fc, fogAmt);
 }
#endif`
  S.fog_fragment = `#ifdef USE_FOG\n gl_FragColor.rgb = gvFog(gl_FragColor.rgb, vFogWorld);\n#endif`
  // make every built-in material carry the shared uniforms (values shared by reference)
  for (const key of Object.keys(THREE.ShaderLib)) {
    const lib = (THREE.ShaderLib as any)[key]
    if (!lib?.uniforms) continue
    lib.uniforms.uSunDir = G.uSunDir; lib.uniforms.uSunColor = G.uSunColor; lib.uniforms.uFogColor = G.uFogColor
    lib.uniforms.uFogParams = G.uFogParams; lib.uniforms.uWeather = G.uWeather
  }
}

// ---------------------------------------------------------------- lighting keyframes
interface Key { elev: number; zenith: number[]; horizon: number[]; sun: number[]; sunI: number; hemiSky: number[]; hemiGround: number[]; hemiI: number; fog: number[]; exposure: number }
const KEYS: Key[] = [
  { elev: -6, zenith: [0.03, 0.05, 0.12], horizon: [0.22, 0.17, 0.2], sun: [1.0, 0.35, 0.15], sunI: 0.0, hemiSky: [0.12, 0.14, 0.24], hemiGround: [0.05, 0.04, 0.04], hemiI: 0.6, fog: [0.16, 0.15, 0.2], exposure: 1.4 },
  { elev: 0, zenith: [0.1, 0.17, 0.35], horizon: [0.98, 0.5, 0.26], sun: [1.0, 0.45, 0.2], sunI: 1.4, hemiSky: [0.32, 0.32, 0.45], hemiGround: [0.16, 0.1, 0.07], hemiI: 0.8, fog: [0.62, 0.42, 0.34], exposure: 1.15 },
  { elev: 5, zenith: [0.16, 0.27, 0.52], horizon: [1.0, 0.66, 0.42], sun: [1.0, 0.62, 0.36], sunI: 2.6, hemiSky: [0.42, 0.45, 0.58], hemiGround: [0.2, 0.15, 0.1], hemiI: 0.9, fog: [0.74, 0.6, 0.5], exposure: 1.0 },
  { elev: 14, zenith: [0.2, 0.36, 0.68], horizon: [0.86, 0.8, 0.72], sun: [1.0, 0.84, 0.66], sunI: 3.6, hemiSky: [0.5, 0.58, 0.72], hemiGround: [0.22, 0.2, 0.15], hemiI: 0.95, fog: [0.66, 0.68, 0.7], exposure: 0.92 },
  { elev: 30, zenith: [0.18, 0.37, 0.75], horizon: [0.7, 0.8, 0.9], sun: [1.0, 0.94, 0.85], sunI: 4.2, hemiSky: [0.52, 0.62, 0.8], hemiGround: [0.24, 0.23, 0.18], hemiI: 1.0, fog: [0.62, 0.72, 0.84], exposure: 0.85 },
  { elev: 60, zenith: [0.15, 0.34, 0.74], horizon: [0.66, 0.78, 0.9], sun: [1.0, 0.97, 0.92], sunI: 4.6, hemiSky: [0.52, 0.64, 0.84], hemiGround: [0.25, 0.24, 0.2], hemiI: 1.0, fog: [0.6, 0.72, 0.86], exposure: 0.82 },
]
const mixArr = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t)

export interface LightState { sunDir: THREE.Vector3; sun: THREE.Color; sunI: number; hemiSky: THREE.Color; hemiGround: THREE.Color; hemiI: number; zenith: THREE.Color; horizon: THREE.Color; fog: THREE.Color; exposure: number; elev: number }

export function lightingFor(elevDeg: number, azimuth: number, overcast: number, out?: LightState): LightState {
  let i = 0; while (i < KEYS.length - 2 && elevDeg > KEYS[i + 1].elev) i++
  const a = KEYS[i], b = KEYS[i + 1]
  const t = clamp((elevDeg - a.elev) / (b.elev - a.elev), 0, 1)
  const o = out || ({ sunDir: new THREE.Vector3(), sun: new THREE.Color(), hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), zenith: new THREE.Color(), horizon: new THREE.Color(), fog: new THREE.Color() } as LightState)
  const el = THREE.MathUtils.degToRad(elevDeg)
  o.sunDir.set(Math.cos(el) * Math.sin(azimuth), Math.sin(el), Math.cos(el) * Math.cos(azimuth)).normalize()
  const gray = (c: number[], k: number) => { const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15; return c.map(v => lerp(v, l, k)) }
  const oc = overcast
  o.zenith.fromArray(gray(mixArr(a.zenith, b.zenith, t), oc * 0.75).map(v => v * (1 - oc * 0.25)))
  o.horizon.fromArray(gray(mixArr(a.horizon, b.horizon, t), oc * 0.8).map(v => v * (1 - oc * 0.15)))
  o.sun.fromArray(mixArr(a.sun, b.sun, t)); o.sunI = lerp(a.sunI, b.sunI, t) * (1 - oc * 0.82)
  o.hemiSky.fromArray(gray(mixArr(a.hemiSky, b.hemiSky, t), oc * 0.6)); o.hemiGround.fromArray(mixArr(a.hemiGround, b.hemiGround, t))
  o.hemiI = lerp(a.hemiI, b.hemiI, t) * (1 + oc * 0.25)
  o.fog.fromArray(gray(mixArr(a.fog, b.fog, t), oc * 0.7).map(v => v * (1 - oc * 0.18)))
  o.exposure = lerp(a.exposure, b.exposure, t) * (1 + oc * 0.12)
  o.elev = elevDeg
  return o
}

// ---------------------------------------------------------------- sky dome
export function createSky(): THREE.Mesh {
  const tex = getTextures()
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: G.uSunDir, uSunColor: G.uSunColor, uSkyTop: G.uSkyTop, uSkyHorizon: G.uSkyHorizon, uFogColor: G.uFogColor, uWeather: G.uWeather,
      uClouds: { value: tex.clouds }, uCover: { value: 0.45 }, uSunI: { value: 1 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      uniform vec3 uSunDir, uSunColor, uSkyTop, uSkyHorizon, uFogColor; uniform vec4 uWeather; uniform sampler2D uClouds; uniform float uCover, uSunI;
      varying vec3 vDir;
      float cloudAt(vec2 p, float t){
        vec4 a = texture2D(uClouds, p * 0.23 + vec2(t * 0.004, t * 0.0013));
        vec4 b = texture2D(uClouds, p * 0.71 - vec2(t * 0.006, -t * 0.002));
        float n = a.r * 0.62 + b.g * 0.38 + a.b * 0.25 - 0.12;
        float cov = uCover + uWeather.y * 0.45;
        return smoothstep(1.0 - cov, 1.0 - cov + 0.34, n);
      }
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        float sunDot = max(dot(d, uSunDir), 0.0);
        // base gradient
        float tH = pow(clamp(1.0 - max(h, 0.0), 0.0, 1.0), 4.5);
        vec3 col = mix(uSkyTop, uSkyHorizon, tH);
        // sun glow + horizon brightening toward sun
        float glow = pow(sunDot, 6.0) * 0.55 + pow(sunDot, 48.0) * 0.9;
        col += uSunColor * glow * (0.35 + 0.65 * (1.0 - uSunDir.y)) * (1.0 - uWeather.y * 0.8);
        // below horizon: haze into fog colour
        col = mix(col, uFogColor, smoothstep(0.02, -0.12, h));
        // clouds on a plane
        if (h > 0.0) {
          vec2 p = d.xz / (h + 0.06) * 0.6;
          float c = cloudAt(p, uWeather.z);
          float c2 = cloudAt(p + uSunDir.xz * 0.06, uWeather.z);
          float lit = clamp(0.55 + (c - c2) * 2.2, 0.0, 1.0);
          vec3 cloudCol = mix(uSkyHorizon * 0.75 + vec3(0.05), uSunColor * 1.05 + uSkyTop * 0.15, lit * (0.35 + 0.65 * clamp(uSunDir.y * 3.0 + 0.3, 0.0, 1.0)));
          cloudCol += uSunColor * pow(sunDot, 10.0) * 0.6 * c;
          cloudCol = mix(cloudCol, vec3(dot(cloudCol, vec3(0.3,0.55,0.15))) * 0.8, uWeather.y * 0.7);
          float fade = smoothstep(0.0, 0.16, h);
          col = mix(col, cloudCol, c * fade * 0.92);
        }
        // sun disc
        float disc = smoothstep(0.99955, 0.99985, sunDot) * (1.0 - uWeather.y);
        col += uSunColor * disc * 14.0 * uSunI;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: true,
  })
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat)
  sky.scale.setScalar(30000)
  sky.frustumCulled = false
  sky.renderOrder = -10
  sky.name = 'sky'
  return sky
}

/** Journey lighting: sun elevation/azimuth progress along the route */
export function journeySun(s: number): { elev: number; az: number } {
  const keys: [number, number, number][] = [
    [0, 24, -0.9], [4000, 38, -0.6], [8000, 52, -0.2], [12000, 42, 0.4], [16000, 21, 0.9], [19000, 11, 1.25], [21500, 4.5, 1.5], [24000, 1.2, 1.62],
  ]
  let i = 0; while (i < keys.length - 2 && s > keys[i + 1][0]) i++
  const a = keys[i], b = keys[i + 1], t = smooth(0, 1, clamp((s - a[0]) / (b[0] - a[0]), 0, 1))
  return { elev: lerp(a[1], b[1], t), az: lerp(a[2], b[2], t) }
}
