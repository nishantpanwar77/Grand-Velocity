// Camera rig: driving cameras (chase, wide, hood, bumper, cockpit), look around, menu orbit, photo mode
import * as THREE from 'three'
import { clamp, damp, lerp } from './noise'

export const CAMERA_NAMES = ['Chase', 'Wide', 'Hood', 'Bumper', 'Cockpit']
export interface Orbit { azimuth: number; pitch: number; radius: number; height: number; fov: number; shift: number; seat?: boolean; aperture?: number; focus?: number }
export const ORBITS: Record<string, Orbit> = {
  pause: { azimuth: 0.137, pitch: 0.246, radius: 5.89, height: 0.966, fov: 43, shift: 0.194 },
  garage: { azimuth: 0.759, pitch: 0.205, radius: 7.78, height: 0.66, fov: 37, shift: 0.235 },
  finish: { azimuth: -0.412, pitch: 0.176, radius: 5.72, height: 1.04, fov: 46, shift: 0.186 },
}
export const PHOTO_VIEWS: (Orbit & { name: string })[] = [
  { name: 'Three-quarter', azimuth: 0.62, pitch: 0.12, radius: 6.2, height: 0.75, fov: 38, shift: 0 },
  { name: 'Profile', azimuth: 1.57, pitch: 0.05, radius: 7.2, height: 0.6, fov: 34, shift: 0 },
  { name: 'Rear', azimuth: -0.35, pitch: 0.16, radius: 5.6, height: 0.8, fov: 42, shift: 0 },
  { name: 'Driver', azimuth: 0, pitch: 0, radius: 0, height: 0, fov: 62, shift: 0, seat: true },
  { name: 'Passenger', azimuth: 0.4, pitch: -0.05, radius: 0, height: 0, fov: 66, shift: 0, seat: true },
  { name: 'Dashboard', azimuth: 3.14, pitch: 0.1, radius: 0, height: 0, fov: 60, shift: 0, seat: true },
  { name: 'Wheel', azimuth: 0, pitch: -0.25, radius: 0, height: 0, fov: 50, shift: 0, seat: true },
]

/** per-car camera anchors (car local, +X left, +Z forward), from the car manifest */
export interface CarGeometry { length: number; height: number; eye: [number, number, number]; hood: [number, number, number]; bumper: [number, number, number] }

export class CameraRig {
  camera: THREE.PerspectiveCamera
  mode = 0
  private pos = new THREE.Vector3()
  private target = new THREE.Vector3()
  private yawLag = 0
  private lookYaw = 0
  private initialized = false
  private shake = 0
  orbit: Orbit | null = null
  orbitBlend = 0
  photoIndex = 0
  fovBase = 58
  // SVJ defaults: eye ray-cast against the cabin (seat-back face at z≈-0.22, headrest top ≈0.98)
  private eye = new THREE.Vector3(0.37, 0.99, -0.06)
  private passEye = new THREE.Vector3(-0.37, 0.97, -0.06)
  private hood = new THREE.Vector3(0, 1.08, 0.55)
  private bumper = new THREE.Vector3(0, 0.48, 2.45)
  /** chase/orbit distance and height scale relative to the SVJ */
  private lenScale = 1
  private hScale = 1
  /** chase and orbit distance: a short but tall vehicle (the rickshaw) would fill the frame from where its length alone puts the camera */
  private chaseScale = 1

  setCar(g: CarGeometry) {
    this.eye.set(...g.eye); this.passEye.set(g.eye[0] === 0 ? 0 : -g.eye[0], g.eye[1] - 0.02, g.eye[2])
    this.hood.set(...g.hood); this.bumper.set(...g.bumper)
    this.lenScale = clamp(g.length / 4.94, 0.6, 1.15)
    this.hScale = Math.max(this.lenScale, clamp(g.height / 1.14, 0.8, 1.6) * 0.9)
    this.chaseScale = Math.max(this.lenScale, this.hScale * 0.72)
    this.initialized = false
  }

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.08, 40000)
  }

  cut() { this.initialized = false }

  /** car pose: position (ground), yaw, plus extras */
  update(dt: number, car: { x: number; y: number; z: number; yaw: number; pitch: number; roll: number }, info: { speed: number; slide: number; look: number; lookBack: boolean; shake: number; heightAt: (x: number, z: number) => number; steer: number }) {
    const cam = this.camera
    const sp = Math.abs(info.speed)
    this.shake = damp(this.shake, info.shake, 10, dt)
    const lookTarget = info.lookBack ? Math.PI : info.look * 1.25
    this.lookYaw = damp(this.lookYaw, lookTarget, 9, dt)
    const yaw = car.yaw
    // chase cams lag the car's heading slightly and show the slide angle
    if (!this.initialized) this.yawLag = yaw
    let dy = yaw - this.yawLag; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2
    this.yawLag += dy * (1 - Math.exp(-dt * (this.mode === 1 ? 4.2 : 5.2)))
    if (this.orbit) {
      this.updateOrbit(dt, car)
      return
    }
    const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw))
    const carPos = new THREE.Vector3(car.x, car.y, car.z)
    let fov = this.fovBase
    if (this.mode <= 1) {
      const wide = this.mode === 1
      const dist = (wide ? 8.4 : 6.0) * this.chaseScale + sp * (wide ? 0.012 : 0.009)
      const height = (wide ? 2.55 : 1.72) * this.hScale + sp * 0.002
      const cy = this.yawLag + this.lookYaw - info.slide * 0.35
      const back = new THREE.Vector3(Math.sin(cy), 0, Math.cos(cy))
      const desired = carPos.clone().addScaledVector(back, -dist)
      desired.y += height
      // keep above terrain
      const th = info.heightAt(desired.x, desired.z) + 0.6
      if (desired.y < th) desired.y = th
      if (!this.initialized) this.pos.copy(desired)
      this.pos.lerp(desired, 1 - Math.exp(-dt * 14))
      this.pos.y = Math.max(this.pos.y, th)
      const tgt = carPos.clone().addScaledVector(back, 3.2 * this.chaseScale); tgt.y += (wide ? 1.0 : 0.95) * this.hScale
      if (!this.initialized) this.target.copy(tgt)
      this.target.lerp(tgt, 1 - Math.exp(-dt * 20))
      cam.position.copy(this.pos)
      cam.up.set(0, 1, 0)
      cam.lookAt(this.target)
      fov = (wide ? 60 : 57) + clamp(sp * 0.09, 0, 9)
    } else {
      // attached cameras
      const local = (this.mode === 2 ? this.hood : this.mode === 3 ? this.bumper : this.eye).clone()
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-car.pitch, yaw, car.roll, 'YXZ'))
      const p = local.applyQuaternion(q).add(carPos)
      cam.position.copy(p)
      const local2 = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.mode === 4 ? -0.075 : -0.02, Math.PI + this.lookYaw, 0, 'YXZ'))
      cam.quaternion.copy(q).multiply(local2)
      fov = this.mode === 4 ? 62 : this.mode === 3 ? 66 : 64
      fov += clamp(sp * 0.05, 0, 5)
    }
    // speed shake
    if (this.shake > 0) { cam.position.x += (Math.random() - 0.5) * this.shake; cam.position.y += (Math.random() - 0.5) * this.shake }
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = damp(cam.fov, fov, 6, dt); cam.updateProjectionMatrix() }
    this.initialized = true
    void fwd
  }

  private updateOrbit(dt: number, car: { x: number; y: number; z: number; yaw: number; pitch: number; roll: number }) {
    const o = this.orbit!
    const cam = this.camera
    const carPos = new THREE.Vector3(car.x, car.y, car.z)
    if (o.seat) {
      const v = PHOTO_VIEWS[this.photoIndex]
      const eye = (v?.name === 'Passenger' ? this.passEye : this.eye).clone()
      if (v?.name === 'Dashboard') eye.set(0.0, this.eye.y - 0.04, this.eye.z + 0.26)
      if (v?.name === 'Wheel') eye.set(this.eye.x * 0.32, this.eye.y - 0.03, this.eye.z + 0.08)
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, car.yaw, 0, 'YXZ'))
      cam.position.copy(eye.applyQuaternion(q).add(carPos))
      cam.quaternion.setFromEuler(new THREE.Euler(o.pitch, car.yaw + Math.PI + o.azimuth, 0, 'YXZ'))
    } else {
      const az = car.yaw + Math.PI + o.azimuth
      const r = o.radius * this.chaseScale
      const oh = o.height * this.hScale
      const desired = new THREE.Vector3(car.x + Math.sin(az) * r * Math.cos(o.pitch), car.y + oh + Math.sin(o.pitch) * r, car.z + Math.cos(az) * r * Math.cos(o.pitch))
      const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az))
      const tgt = carPos.clone(); tgt.y += oh * 0.75
      // aim to the car's left on screen so the car sits right of centre, clear of the menu panel on the left
      tgt.addScaledVector(right, -o.shift * r * 0.9)
      if (!this.initialized) { this.pos.copy(desired); this.target.copy(tgt) }
      this.pos.lerp(desired, 1 - Math.exp(-dt * 5))
      this.target.lerp(tgt, 1 - Math.exp(-dt * 6))
      cam.position.copy(this.pos); cam.up.set(0, 1, 0); cam.lookAt(this.target)
    }
    if (Math.abs(cam.fov - o.fov) > 0.01) { cam.fov = damp(cam.fov, o.fov, 5, dt); cam.updateProjectionMatrix() }
    this.initialized = true
  }

  setOrbit(o: Orbit | null) { this.orbit = o ? { ...o } : null; if (!o) this.initialized = false }
  dragOrbit(dx: number, dy: number) {
    if (!this.orbit) return
    if (this.orbit.seat) { this.orbit.azimuth -= dx * 0.004; this.orbit.pitch = clamp(this.orbit.pitch - dy * 0.003, -0.9, 0.8) }
    else { this.orbit.azimuth -= dx * 0.006; this.orbit.pitch = clamp(this.orbit.pitch + dy * 0.004, -0.05, 1.2) }
  }
  zoom(d: number) { if (this.orbit) this.orbit.fov = clamp(this.orbit.fov + d, 18, 72) }
  setPhotoView(i: number) { this.photoIndex = i; const v = PHOTO_VIEWS[i]; this.orbit = { ...v }; this.initialized = false }
  get isInterior() { return (this.orbit ? !!this.orbit.seat : this.mode === 4) }
}
export { lerp }
