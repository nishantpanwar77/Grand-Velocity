// Weather: route-dependent rain ("Changing"), wetness lag, rain streak particles around the camera
import * as THREE from 'three'
import { clamp, damp, smooth } from '../noise'
import { G } from './atmosphere'

const bump = (s: number, a: number, b: number, c: number, d: number) => smooth(a, b, s) * (1 - smooth(c, d, s))
export const WEATHER_NAMES = ['Changing', 'After rain', 'Rain', 'Dry']

export function rainAt(s: number) {
  return Math.min(1, 0.9 * bump(s, 4300, 4700, 5050, 5500) + 0.65 * bump(s, 5700, 6050, 6550, 7000) + 1.0 * bump(s, 12300, 12900, 13700, 14400) + 0.45 * bump(s, 18450, 18800, 19200, 19700))
}

export class Weather {
  rain = 0; wet = 0; overcast = 0
  mesh: THREE.LineSegments
  private mat: THREE.ShaderMaterial
  constructor() {
    const N = 5000
    const pos = new Float32Array(N * 2 * 3), seed = new Float32Array(N * 2 * 4)
    for (let i = 0; i < N; i++) {
      const a = [Math.random(), Math.random(), Math.random(), Math.random()]
      for (let k = 0; k < 2; k++) { seed.set(a, (i * 2 + k) * 4); pos[(i * 2 + k) * 3 + 1] = k }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 4))
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uAmount: { value: 0 }, uColor: { value: new THREE.Color(0.75, 0.8, 0.85) } },
      vertexShader: `attribute vec4 seed; uniform float uTime, uAmount; uniform vec3 uCam, uVel; varying float vA;
        void main(){
          vec3 box = vec3(36.0, 22.0, 36.0);
          float fall = 11.0 + seed.w * 4.0;
          vec3 p = seed.xyz * box;
          p.y -= uTime * fall;
          p -= uCam; // anchor to camera
          p = mod(p, box) - box * 0.5;
          p += uCam;
          vec3 vel = vec3(0.0, -fall, 0.0) - uVel * 0.9;
          float len = 0.045;
          vec3 wp = p + vel * len * position.y;
          vA = (seed.x < uAmount ? 1.0 : 0.0) * (0.25 + 0.4 * seed.z) * (position.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: `uniform vec3 uColor; varying float vA; void main(){ if (vA <= 0.001) discard; gl_FragColor = vec4(uColor, vA * 0.55); }`,
    })
    this.mesh = new THREE.LineSegments(g, this.mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 10
  }

  update(dt: number, mode: number, s: number, tunnel: number, cam: THREE.Vector3, camVel: THREE.Vector3, time: number, light: THREE.Color) {
    let target = 0, wetT = 0, overT = 0
    if (mode === 0) { target = rainAt(s); overT = clamp(target * 1.2 + 0.15 * rainAt(s + 900) + 0.15 * rainAt(s - 900), 0, 1); wetT = Math.max(target, rainAt(s - 400) * 0.85, rainAt(s - 900) * 0.6) }
    else if (mode === 1) { target = 0; overT = 0.35; wetT = 0.75 }
    else if (mode === 2) { target = 0.85; overT = 1; wetT = 1 }
    this.rain = damp(this.rain, target, 0.35, dt)
    this.overcast = damp(this.overcast, overT, 0.25, dt)
    this.wet = damp(this.wet, wetT, this.wet < wetT ? 0.25 : 0.08, dt)
    const visible = this.rain * (1 - tunnel)
    this.mat.uniforms.uAmount.value = visible
    this.mat.uniforms.uTime.value = time
    this.mat.uniforms.uCam.value.copy(cam)
    this.mat.uniforms.uVel.value.copy(camVel)
    this.mat.uniforms.uColor.value.copy(light).multiplyScalar(0.9)
    this.mesh.visible = visible > 0.01
    const w = G.uWeather.value
    w.x = this.wet * (1 - 0.0 * tunnel); w.y = this.rain
  }
}
