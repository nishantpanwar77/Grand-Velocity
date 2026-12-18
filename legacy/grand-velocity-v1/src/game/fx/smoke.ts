// Tyre smoke (and dust off the asphalt): a pooled point-sprite particle system
import * as THREE from 'three'

const VERT = /* glsl */ `
attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
uniform float uScale;
varying float vAlpha; varying vec3 vColor; varying float vSeed;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  vAlpha = aAlpha; vColor = aColor; vSeed = fract(position.x * 7.13 + position.z * 3.71);
}`
const FRAG = /* glsl */ `
uniform float uLight;
varying float vAlpha; varying vec3 vColor; varying float vSeed;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  // soft puff with a little lumpy edge
  float a = smoothstep(1.0, 0.15, r + 0.12 * sin(atan(d.y, d.x) * 5.0 + vSeed * 20.0) * r);
  if (a * vAlpha < 0.004) discard;
  float shade = 0.82 + 0.18 * (0.5 - d.y);
  gl_FragColor = vec4(vColor * uLight * shade, a * vAlpha);
}`

export class TyreSmoke {
  readonly N = 600
  points: THREE.Points
  private pos: Float32Array; private vel: Float32Array; private col: Float32Array
  private size: Float32Array; private alpha: Float32Array
  private age: Float32Array; private life: Float32Array; private grow: Float32Array; private peak: Float32Array
  private next = 0
  private mat: THREE.ShaderMaterial
  private geo: THREE.BufferGeometry

  constructor() {
    const N = this.N
    this.pos = new Float32Array(N * 3); this.vel = new Float32Array(N * 3); this.col = new Float32Array(N * 3)
    this.size = new Float32Array(N); this.alpha = new Float32Array(N)
    this.age = new Float32Array(N).fill(1e9); this.life = new Float32Array(N).fill(1); this.grow = new Float32Array(N); this.peak = new Float32Array(N)
    const g = this.geo = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6)
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, uniforms: { uScale: { value: 400 }, uLight: { value: 1 } } })
    this.points = new THREE.Points(g, this.mat)
    this.points.frustumCulled = false
    this.points.renderOrder = 2
  }

  /** viewport height in px and vertical fov, so sprite sizes are in metres */
  setViewport(heightPx: number, fovDeg: number) { this.mat.uniforms.uScale.value = heightPx / (2 * Math.tan(fovDeg * Math.PI / 360)) }
  setLight(v: number) { this.mat.uniforms.uLight.value = v }

  /** emit one puff at a tyre contact point. carVel is the car's world velocity (m/s); dust = off-road */
  emit(x: number, y: number, z: number, vx: number, vz: number, strength: number, dust: boolean) {
    const i = this.next; this.next = (this.next + 1) % this.N
    const j = i * 3
    const jitter = () => (Math.random() - 0.5)
    this.pos[j] = x + jitter() * 0.3; this.pos[j + 1] = y + 0.15 + Math.random() * 0.1; this.pos[j + 2] = z + jitter() * 0.3
    // puffs are left behind the car, carried a little by the tyre and rising
    this.vel[j] = vx * 0.12 + jitter() * 1.2; this.vel[j + 1] = 0.5 + Math.random() * 0.7; this.vel[j + 2] = vz * 0.12 + jitter() * 1.2
    const c = dust ? [0.62, 0.53, 0.42] : [0.86, 0.87, 0.88]
    const k = 0.92 + Math.random() * 0.1
    this.col[j] = c[0] * k; this.col[j + 1] = c[1] * k; this.col[j + 2] = c[2] * k
    this.age[i] = 0; this.life[i] = (dust ? 1.4 : 2.2) + Math.random() * 1.2
    this.size[i] = 0.5 + Math.random() * 0.3; this.grow[i] = (dust ? 2.0 : 2.6) + Math.random() * 1.2
    this.peak[i] = Math.min(0.55, 0.18 + strength * 0.4) * (dust ? 0.8 : 1)
  }

  update(dt: number) {
    const N = this.N
    const drag = Math.exp(-1.6 * dt)
    for (let i = 0; i < N; i++) {
      if (this.age[i] > this.life[i]) { if (this.alpha[i] !== 0) this.alpha[i] = 0; continue }
      this.age[i] += dt
      const t = this.age[i] / this.life[i]
      const j = i * 3
      this.vel[j] *= drag; this.vel[j + 2] *= drag; this.vel[j + 1] = this.vel[j + 1] * drag + 0.25 * dt
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt
      this.size[i] += this.grow[i] * dt * (1 - t * 0.6)
      this.alpha[i] = this.peak[i] * Math.min(1, t * 8) * (1 - t) * (1 - t)
    }
    const a = this.geo.attributes
    ;(a.position as THREE.BufferAttribute).needsUpdate = true; (a.aSize as THREE.BufferAttribute).needsUpdate = true
    ;(a.aAlpha as THREE.BufferAttribute).needsUpdate = true; (a.aColor as THREE.BufferAttribute).needsUpdate = true
  }

  clear() { this.age.fill(1e9); this.alpha.fill(0); (this.geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true }
}
