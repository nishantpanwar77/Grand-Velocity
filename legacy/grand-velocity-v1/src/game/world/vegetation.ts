// Procedural vegetation: geometries, wind-animated materials, per-chunk instancing with LOD
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { getTextures } from './textures'
import { G } from './atmosphere'
import { VEG, VEG_TYPES } from './worldGen'
import { mulberry32 } from '../noise'

export const windUniform = { value: 0 }

function addColor(geo: THREE.BufferGeometry, fn: (x: number, y: number, z: number) => [number, number, number]) {
  const p = geo.attributes.position, c = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) { const [r, g, b] = fn(p.getX(i), p.getY(i), p.getZ(i)); c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3))
  return geo
}
function clean(g: THREE.BufferGeometry) { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k); if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); return n }

function trunk(h: number, r0: number, r1: number, seg: number, color: [number, number, number]) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 2, true)
  g.translate(0, h / 2, 0)
  return addColor(clean(g), (x, y) => [color[0] * (0.8 + y * 0.03), color[1] * (0.8 + y * 0.03), color[2] * (0.8 + y * 0.03)])
}
/** crown of crossed leaf cards around a centre */
function cardCrown(cx: number, cy: number, cz: number, radius: number, cards: number, size: number, seed: number) {
  const rnd = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < cards; i++) {
    const q = new THREE.PlaneGeometry(size, size)
    const e = new THREE.Euler(rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI)
    q.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(e))
    const dir = new THREE.Vector3(rnd() - 0.5, (rnd() - 0.35) * 0.8, rnd() - 0.5).normalize().multiplyScalar(radius * (0.3 + rnd() * 0.55))
    q.translate(cx + dir.x, cy + dir.y, cz + dir.z)
    // normals pointing outward from crown centre for soft volumetric shading
    const p = q.attributes.position, n = q.attributes.normal
    for (let k = 0; k < p.count; k++) { const v = new THREE.Vector3(p.getX(k) - cx, (p.getY(k) - cy) * 1.2, p.getZ(k) - cz).normalize(); n.setXYZ(k, v.x, v.y, v.z) }
    parts.push(addColor(clean(q), (x, y, z) => { const d = Math.hypot(x - cx, (y - cy) * 1.3, z - cz) / radius; const s = 0.55 + 0.5 * Math.min(1, d) + (y - cy) * 0.05; return [s, s, s] }))
  }
  return mergeGeometries(parts)!
}
function coneTiers(h: number, r: number, tiers: number, seg: number, seed: number) {
  const rnd = mulberry32(seed)
  const parts: THREE.BufferGeometry[] = []
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers
    const th = h * (0.42 - f * 0.12), tr = r * (1 - f * 0.78) * (0.9 + rnd() * 0.2)
    const g = new THREE.ConeGeometry(tr, th, seg, 1, true)
    // jagged rim
    const p = g.attributes.position
    for (let k = 0; k < p.count; k++) if (p.getY(k) < 0) { const a = Math.atan2(p.getZ(k), p.getX(k)); const j = 1 + 0.18 * Math.sin(a * 5 + t) ; p.setX(k, p.getX(k) * j); p.setZ(k, p.getZ(k) * j); p.setY(k, p.getY(k) - 0.25 * rnd()) }
    g.computeVertexNormals()
    g.translate(0, h * 0.18 + f * h * 0.72 + th / 2, 0)
    parts.push(addColor(clean(g), (x, y, z) => { const rr = Math.hypot(x, z) / r; const s = 0.55 + rr * 0.55; return [s, s, s] }))
  }
  return mergeGeometries(parts)!
}
function lathe(profile: [number, number][], seg: number) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg)
  return clean(g)
}
function rockGeo(detail: number, seed: number) {
  const g = new THREE.IcosahedronGeometry(1, detail)
  const rnd = mulberry32(seed)
  const p = g.attributes.position
  const bumps = Array.from({ length: 6 }, () => [new THREE.Vector3(rnd() - 0.5, rnd() - 0.3, rnd() - 0.5).normalize(), 0.15 + rnd() * 0.3])
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i))
    let s = 1
    for (const [d, a] of bumps as [THREE.Vector3, number][]) s += (a as number) * Math.max(0, v.dot(d)) ** 3
    v.multiplyScalar(s); v.y *= 0.62; if (v.y < -0.2) v.y = -0.2
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return addColor(clean(g), () => [1, 1, 1])
}

export interface VegKind { lods: THREE.BufferGeometry[]; material: THREE.Material; lodDist: number[]; shadow: boolean; maxDist: number }

function foliageMaterial(opts: THREE.MeshStandardMaterialParameters, sway: number) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...opts })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = windUniform; sh.uniforms.uWeatherV = G.uWeather
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
          float ph = ip.x * 0.13 + ip.z * 0.17;
          float hh = max(0.0, position.y - 0.6);
          float sw = ${sway.toFixed(3)} * hh * (0.6 + 0.4 * sin(uWind * 0.7 + ph * 0.3));
          transformed.x += sin(uWind * 1.9 + ph) * sw;
          transformed.z += cos(uWind * 1.6 + ph * 1.3) * sw * 0.7;
        #endif`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      #ifdef USE_INSTANCING_COLOR
      #endif`)
  }
  return m
}

export function createVegKinds(): VegKind[] {
  const tx = getTextures()
  const leafMat = foliageMaterial({ map: tx.leaf, alphaTest: 0.42, side: THREE.DoubleSide }, 0.035)
  const needleMat = foliageMaterial({ map: tx.needle, side: THREE.DoubleSide }, 0.02)
  const barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: 0x8a867e })
  rockMat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: tx.detail }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRockP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRockP = position * 0.9;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDetail; varying vec3 vRockP;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rn = texture2D(uDetail, vRockP.xz * 0.6).r * 0.5 + texture2D(uDetail, vRockP.xy * 0.6).g * 0.5;
        diffuseColor.rgb *= 0.65 + 0.6 * rn;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.75, 0.85, 0.6), smoothstep(0.35, 0.8, normalize(vNormal).y) * 0.5);`)
  }
  const grassMat = foliageMaterial({ map: tx.grass, alphaTest: 0.45, side: THREE.DoubleSide }, 0.18)

  // broadleaf tree
  const blTrunk = trunk(4.2, 0.26, 0.14, 6, [0.25, 0.2, 0.16])
  const bl0crown = cardCrown(0, 6.2, 0, 3.4, 14, 3.4, 11)
  const bl1crown = cardCrown(0, 6.2, 0, 3.2, 5, 4.6, 12)
  // keep trunk & crown as separate draw groups so we can use two materials
  const broad: VegKind = {
    lods: [mergeWithGroups([blTrunk, bl0crown]), mergeWithGroups([trunk(4.2, 0.26, 0.14, 4, [0.25, 0.2, 0.16]), bl1crown])],
    material: [barkMat, leafMat] as any, lodDist: [170], shadow: true, maxDist: 900,
  }
  const conifer: VegKind = {
    lods: [mergeWithGroups([trunk(3, 0.24, 0.12, 5, [0.2, 0.15, 0.12]), coneTiers(13, 3.2, 6, 9, 3)]), mergeWithGroups([trunk(3, 0.24, 0.12, 3, [0.2, 0.15, 0.12]), coneTiers(13, 3.1, 3, 6, 4)])],
    material: [barkMat, needleMat] as any, lodDist: [200], shadow: true, maxDist: 1100,
  }
  const cyp0 = addColor(lathe([[0.01, 0.4], [0.9, 1.6], [1.25, 4], [1.15, 7], [0.75, 10], [0.25, 12.4], [0.01, 13]], 10), (x, y, z) => { const s = 0.55 + Math.hypot(x, z) * 0.35; return [s, s, s] })
  const cyp1 = addColor(lathe([[0.01, 0.4], [1.2, 3.5], [0.9, 9], [0.01, 13]], 6), () => [0.8, 0.8, 0.8])
  const cypress: VegKind = { lods: [mergeWithGroups([trunk(1, 0.2, 0.15, 5, [0.2, 0.16, 0.12]), cyp0]), mergeWithGroups([trunk(1, 0.2, 0.15, 3, [0.2, 0.16, 0.12]), cyp1])], material: [barkMat, needleMat] as any, lodDist: [220], shadow: true, maxDist: 1100 }
  const pineCrown = (() => { const g = new THREE.SphereGeometry(3.6, 12, 6); g.scale(1, 0.38, 1); g.translate(0, 8.6, 0); return addColor(clean(g), (x, y, z) => { const s = 0.55 + (y - 8.6) * 0.25 + Math.hypot(x, z) * 0.06; return [s, s, s] }) })()
  const pineCrown1 = (() => { const g = new THREE.SphereGeometry(3.6, 7, 4); g.scale(1, 0.38, 1); g.translate(0, 8.6, 0); return addColor(clean(g), () => [0.75, 0.75, 0.75]) })()
  const pine: VegKind = { lods: [mergeWithGroups([trunk(8.6, 0.3, 0.16, 6, [0.32, 0.24, 0.18]), pineCrown]), mergeWithGroups([trunk(8.6, 0.3, 0.16, 4, [0.32, 0.24, 0.18]), pineCrown1])], material: [barkMat, needleMat] as any, lodDist: [220], shadow: true, maxDist: 1000 }
  const bush: VegKind = { lods: [cardCrown(0, 0.7, 0, 1.2, 7, 1.7, 21), cardCrown(0, 0.7, 0, 1.2, 3, 2, 22)], material: leafMat, lodDist: [110], shadow: false, maxDist: 420 }
  const rock: VegKind = { lods: [rockGeo(1, 5), rockGeo(0, 5)], material: rockMat, lodDist: [120], shadow: true, maxDist: 600 }
  const grassGeo = (() => { const parts: THREE.BufferGeometry[] = []; for (let i = 0; i < 3; i++) { const q = new THREE.PlaneGeometry(1.1, 0.75); q.translate(0, 0.37, 0); q.rotateY(i * Math.PI / 3); const n = q.attributes.normal; for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, 1, 0); parts.push(addColor(clean(q), (x, y) => [0.7 + y * 0.6, 0.7 + y * 0.6, 0.7 + y * 0.6])) } return mergeGeometries(parts)! })()
  const grass: VegKind = { lods: [grassGeo], material: grassMat, lodDist: [], shadow: false, maxDist: 110 }
  const kinds: VegKind[] = []
  kinds[VEG.broadleaf] = broad; kinds[VEG.conifer] = conifer; kinds[VEG.cypress] = cypress; kinds[VEG.bush] = bush; kinds[VEG.rock] = rock; kinds[VEG.grass] = grass; kinds[VEG.pine] = pine
  return kinds
}

function mergeWithGroups(geos: THREE.BufferGeometry[]) { return mergeGeometries(geos, true)! }

// tints per kind (instance colours)
const TINTS: number[][][] = [
  [[0.55, 0.78, 0.35], [0.7, 0.8, 0.32], [0.82, 0.7, 0.28], [0.45, 0.66, 0.3]], // broadleaf (some autumn)
  [[0.42, 0.6, 0.45], [0.36, 0.52, 0.4], [0.5, 0.62, 0.46]], // conifer
  [[0.36, 0.5, 0.34], [0.3, 0.44, 0.3]], // cypress
  [[0.55, 0.75, 0.38], [0.66, 0.7, 0.34], [0.75, 0.52, 0.42]], // bush (incl. flowering)
  [[0.95, 0.93, 0.9], [0.8, 0.78, 0.74], [0.88, 0.84, 0.78]], // rock
  [[0.75, 0.85, 0.45], [0.85, 0.82, 0.45], [0.62, 0.72, 0.38]], // grass
  [[0.45, 0.6, 0.4], [0.4, 0.55, 0.36]], // pine
]

export class ChunkVegetation {
  meshes: (THREE.InstancedMesh | null)[] = []
  lod: number[] = []
  center = new THREE.Vector3()
  constructor(public kinds: VegKind[], data: Float32Array[], group: THREE.Group, cx: number, cz: number, size: number) {
    this.center.set((cx + 0.5) * size, 0, (cz + 0.5) * size)
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color()
    for (let t = 0; t < VEG_TYPES; t++) {
      const arr = data[t]; const count = arr ? arr.length / 6 : 0
      if (!count) { this.meshes[t] = null; continue }
      const k = kinds[t]
      const mesh = new THREE.InstancedMesh(k.lods[0], k.material, count)
      let ysum = 0
      for (let i = 0; i < count; i++) {
        const o = i * 6
        p.set(arr[o], arr[o + 1], arr[o + 2]); ysum += arr[o + 1]
        const sc = arr[o + 3]
        q.setFromAxisAngle(up, arr[o + 4])
        if (t === VEG.rock) s.set(sc * (0.8 + arr[o + 5] * 0.5), sc * (0.7 + arr[o + 5] * 0.4), sc); else s.set(sc, sc * (0.9 + arr[o + 5] * 0.25), sc)
        m4.compose(p, q, s); mesh.setMatrixAt(i, m4)
        const tints = TINTS[t]; const tc = tints[Math.floor(arr[o + 5] * tints.length) % tints.length]
        const v = 0.85 + ((arr[o + 5] * 7.31) % 1) * 0.3
        col.setRGB(tc[0] * v, tc[1] * v, tc[2] * v); mesh.setColorAt(i, col)
      }
      this.center.y = ysum / count
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.computeBoundingSphere()
      mesh.castShadow = k.shadow; mesh.receiveShadow = t !== VEG.grass
      mesh.frustumCulled = true
      group.add(mesh)
      this.meshes[t] = mesh; this.lod[t] = 0
    }
  }
  update(camPos: THREE.Vector3) {
    const d = Math.hypot(camPos.x - this.center.x, camPos.z - this.center.z)
    for (let t = 0; t < this.meshes.length; t++) {
      const m = this.meshes[t]; if (!m) continue
      const k = this.kinds[t]
      m.visible = d < k.maxDist + 180
      let l = 0; while (l < k.lodDist.length && d > k.lodDist[l] + 128) l++
      if (l !== this.lod[t]) { m.geometry = k.lods[l]; this.lod[t] = l; m.castShadow = k.shadow && l === 0 }
    }
  }
  dispose(group: THREE.Group) { for (const m of this.meshes) if (m) { group.remove(m); m.dispose() } }
}
