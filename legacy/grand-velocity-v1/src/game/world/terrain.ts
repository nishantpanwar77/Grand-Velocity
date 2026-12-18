// Terrain streaming around the camera (worker generated), terrain material, far terrain
import * as THREE from 'three'
import { getTextures } from './textures'
import { G } from './atmosphere'
import type { ChunkData, WorldGen } from './worldGen'
import { LAKE_LEVEL } from './worldGen'
import { ChunkVegetation, createVegKinds, type VegKind } from './vegetation'

export const CHUNK = 256

export function createTerrainMaterial(far = false) {
  const tx = getTextures()
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: tx.noise }; sh.uniforms.uDetail = { value: tx.detail }; sh.uniforms.uWeatherT = G.uWeather
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTW; varying vec3 vTN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvTW = (modelMatrix * vec4(transformed, 1.0)).xyz; vTN = normalize(mat3(modelMatrix) * objectNormal);')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uNoise, uDetail; uniform vec4 uWeatherT; varying vec3 vTW; varying vec3 vTN;
      // Mikkelsen surface-gradient bump with un-normalised screen derivatives: height in metres,
      // so relief stays the same size at any distance / resolution
      vec3 gvBump(vec3 p, vec3 n, float h, float fd) {
        vec3 sx = dFdx(p), sy = dFdy(p);
        vec3 r1 = cross(sy, n), r2 = cross(n, sx);
        float det = dot(sx, r1) * fd;
        vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
        return normalize(abs(det) * n - grad);
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 N = normalize(vTN);
        float slope = 1.0 - N.y;
        float camD = length(vViewPosition);
        vec4 nb = texture2D(uNoise, vTW.xz * 0.0021);
        vec4 nm = texture2D(uNoise, vTW.xz * 0.013);
        vec4 df = texture2D(uDetail, vTW.xz * 0.21);
        vec4 df2 = texture2D(uDetail, vTW.xz * 0.043);
        // grass / forest floor
        vec3 grass = diffuseColor.rgb * (0.72 + 0.55 * nm.g) * (0.82 + 0.36 * df.r) * (0.85 + 0.3 * df2.g);
        grass = mix(grass, grass * vec3(1.18, 1.05, 0.7), smoothstep(0.55, 0.8, nb.a) * 0.6); // dry patches
        // rock: pseudo-triplanar, layered strata, cracks, iron staining; dark so cut faces don't glare
        vec3 bw = abs(N); bw = pow(bw, vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        float rn = texture2D(uDetail, vTW.zy * 0.11).r * bw.x + texture2D(uDetail, vTW.xy * 0.11).r * bw.z + df2.r * bw.y;
        float fine = 1.0 - smoothstep(60.0, 220.0, camD);
        float rf = (texture2D(uDetail, vTW.zy * 0.47).g * bw.x + texture2D(uDetail, vTW.xy * 0.47).g * bw.z + texture2D(uDetail, vTW.xz * 0.47).g * bw.y) * fine + 0.5 * (1.0 - fine);
        float cracks = texture2D(uNoise, vTW.zy * 0.05).b * bw.x + texture2D(uNoise, vTW.xy * 0.05).b * bw.z + nm.b * bw.y;
        // strata bands: faded out once a band gets thinner than ~2 px (they alias into moire on far slopes)
        float strataAA = 1.0 - smoothstep(0.35, 1.2, fwidth(vTW.y) * 1.65);
        float strata = 0.5 + 0.5 * sin(vTW.y * 1.65 + rn * 2.6 + nb.g * 11.0) * strataAA;
        vec3 rock = mix(vec3(0.115, 0.108, 0.1), vec3(0.3, 0.285, 0.258), clamp(rn * 0.8 + rf * 0.35 - 0.1, 0.0, 1.0));
        rock *= (0.8 + 0.3 * nb.r) * (0.72 + 0.34 * strata) * (0.62 + 0.5 * cracks);
        rock = mix(rock, rock * vec3(1.12, 0.97, 0.8), smoothstep(0.45, 0.8, nb.b) * 0.8);
        rock = mix(rock, rock * vec3(0.78, 0.86, 0.7), smoothstep(0.55, 0.85, nm.a) * 0.5); // lichen
        float rockAmt = smoothstep(0.30, 0.46, slope + (nm.r - 0.5) * 0.18);
        vec3 col = mix(grass, rock, rockAmt);
        float gvH = rockAmt * (rn * 0.45 + (rf - 0.5) * 0.08 * fine + strata * 0.12 - cracks * 0.12);
        // snow
        // patchy near the line (the pass road sits just under it), full cover on the high peaks, never on steep faces
        float snowLine = 400.0 + (nb.a - 0.5) * 110.0 + (nm.g - 0.5) * 40.0;
        float above = vTW.y - snowLine;
        float snow = smoothstep(0.0, 40.0, above) * (1.0 - smoothstep(0.2, 0.38, slope + (df.b - 0.5) * 0.08));
        snow *= smoothstep(0.42, 0.62, nm.r * 0.7 + df2.b * 0.3 + above / 160.0);
        col = mix(col, vec3(0.78, 0.81, 0.87) * (0.88 + 0.14 * df.g), snow);
        // shore sand / mud
        float shoreL = 1.0 - smoothstep(0.6, 2.8, abs(vTW.y - ${(LAKE_LEVEL + 0.6).toFixed(1)}));
        float shoreS = 1.0 - smoothstep(0.6, 3.2, abs(vTW.y - 0.8));
        float sand = max(shoreL * 0.7, shoreS) * (1.0 - rockAmt * 0.7);
        col = mix(col, vec3(0.46, 0.41, 0.33) * (0.8 + 0.3 * df.r), sand);
        // underwater tint
        float uw = smoothstep(0.0, 6.0, ${LAKE_LEVEL.toFixed(1)} - vTW.y) * step(30.0, vTW.y) + smoothstep(0.0, 6.0, -vTW.y);
        col = mix(col, col * vec3(0.35, 0.55, 0.55), uw);
        // wetness darkening
        float wet = uWeatherT.x * (1.0 - snow);
        col *= 1.0 - 0.38 * wet;
        diffuseColor.rgb = col;
        gvH *= 1.0 - snow * 0.8;
        float terrRough = mix(0.94, mix(0.74, 0.5, rockAmt), wet) - snow * 0.25;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = terrRough;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = gvBump(-vViewPosition, normal, gvH, faceDirection);')
  }
  if (far) m.name = 'terrainFar'
  return m
}

interface Pending { cx: number; cz: number; step: number; veg: boolean }
interface Loaded { mesh: THREE.Mesh; data: ChunkData; veg?: ChunkVegetation; step: number }

export class TerrainSystem {
  group = new THREE.Group()
  vegGroup = new THREE.Group()
  material = createTerrainMaterial()
  farMaterial = createTerrainMaterial(true)
  worker: Worker
  ready: Promise<void>
  chunks = new Map<string, Loaded>()
  inflight = new Map<number, Pending>()
  requested = new Set<string>()
  nextId = 1
  kinds: VegKind[]
  farMesh: THREE.Mesh | null = null
  nearR = 560; midR = 1500; vegR = 1050
  quality = 1
  onChunk?: () => void
  private farResolve?: () => void
  farReady: Promise<void>

  constructor(public gen: WorldGen) {
    this.group.name = 'terrain'; this.vegGroup.name = 'vegetation'
    this.kinds = createVegKinds()
    this.worker = new Worker(new URL('./terrainWorker.ts', import.meta.url), { type: 'module' })
    let readyRes: () => void
    this.ready = new Promise(r => (readyRes = r))
    this.farReady = new Promise(r => (this.farResolve = r))
    this.worker.onmessage = (e) => {
      const m = e.data
      if (m.type === 'ready') { readyRes(); this.worker.postMessage({ type: 'far', id: 0, step: 64 }) }
      else if (m.type === 'far') this.buildFar(m.data)
      else if (m.type === 'chunk') this.onChunkData(m.id, m.data)
    }
  }

  private buildFar(d: { positions: Float32Array; normals: Float32Array; colors: Float32Array; indices: Uint32Array }) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(d.positions, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(d.normals, 3))
    g.setAttribute('color', new THREE.BufferAttribute(d.colors, 3))
    g.setIndex(new THREE.BufferAttribute(d.indices, 1))
    g.computeBoundingSphere()
    const mesh = new THREE.Mesh(g, this.farMaterial)
    mesh.receiveShadow = false; mesh.name = 'farTerrain'
    this.farMesh = mesh
    this.group.add(mesh)
    this.farResolve?.()
  }

  private onChunkData(id: number, data: ChunkData) {
    const p = this.inflight.get(id); this.inflight.delete(id)
    if (!p) return
    const key = `${p.cx},${p.cz}`
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3))
    g.setAttribute('color', new THREE.BufferAttribute(data.colors, 3))
    g.setIndex(new THREE.BufferAttribute(data.indices, 1))
    g.computeBoundingSphere()
    const mesh = new THREE.Mesh(g, this.material)
    mesh.receiveShadow = true; mesh.name = 'chunk ' + key
    const old = this.chunks.get(key)
    let veg: ChunkVegetation | undefined
    if (data.veg) veg = new ChunkVegetation(this.kinds, data.veg, this.vegGroup, p.cx, p.cz, CHUNK)
    else if (old?.veg) { veg = old.veg; old.veg = undefined }
    if (old) { this.group.remove(old.mesh); old.mesh.geometry.dispose(); old.veg?.dispose(this.vegGroup) }
    this.group.add(mesh)
    this.chunks.set(key, { mesh, data, veg, step: p.step })
    this.requested.delete(key + ':' + p.step)
    this.onChunk?.()
  }

  /** request chunks around the camera; returns number of chunks still missing near the camera */
  update(cam: THREE.Vector3, maxInflight = 3) {
    const cx = Math.floor(cam.x / CHUNK), cz = Math.floor(cam.z / CHUNK)
    const rN = Math.ceil(this.midR / CHUNK) + 1
    const want: { cx: number; cz: number; step: number; veg: boolean; d: number }[] = []
    const keep = new Set<string>()
    for (let j = cz - rN; j <= cz + rN; j++) for (let i = cx - rN; i <= cx + rN; i++) {
      const mx = (i + 0.5) * CHUNK, mz = (j + 0.5) * CHUNK
      const d = Math.max(0, Math.hypot(mx - cam.x, mz - cam.z) - CHUNK * 0.7)
      if (d > this.midR) continue
      // skip chunks far from the road corridor (mountains handled by far terrain)
      const rd = this.gen.roadDistance(mx, mz)
      if (rd > 900 + CHUNK && d > 300) continue
      const step = d < this.nearR * this.quality ? 4 : 8
      const veg = d < this.vegR && rd < 1500
      const key = `${i},${j}`
      keep.add(key)
      const have = this.chunks.get(key)
      if (have && (have.step === step || (have.step < step))) continue // finer is fine to keep
      if (this.requested.has(key + ':' + step)) continue
      want.push({ cx: i, cz: j, step, veg, d })
    }
    want.sort((a, b) => a.d - b.d)
    for (const w of want) {
      if (this.inflight.size >= maxInflight) break
      const id = this.nextId++
      this.inflight.set(id, w); this.requested.add(`${w.cx},${w.cz}:${w.step}`)
      this.worker.postMessage({ type: 'chunk', id, cx: w.cx, cz: w.cz, size: CHUNK, step: w.step, veg: w.veg })
    }
    // unload far chunks
    for (const [key, c] of this.chunks) {
      if (keep.has(key)) continue
      const [i, j] = key.split(',').map(Number)
      const d = Math.hypot((i + 0.5) * CHUNK - cam.x, (j + 0.5) * CHUNK - cam.z)
      if (d > this.midR + CHUNK * 2) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); c.veg?.dispose(this.vegGroup); this.chunks.delete(key) }
    }
    for (const c of this.chunks.values()) c.veg?.update(cam)
    return want.filter(w => w.d < 400).length + [...this.inflight.values()].length
  }

  /** height from loaded chunk data (bilinear), falling back to the generator */
  heightAt(x: number, z: number): number {
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK)
    const c = this.chunks.get(`${cx},${cz}`)
    if (!c) return this.gen.height(x, z)
    const d = c.data, n = d.n, step = d.step
    const fx = (x - cx * CHUNK) / step, fz = (z - cz * CHUNK) / step
    const ix = Math.min(n - 2, Math.max(0, Math.floor(fx))), iz = Math.min(n - 2, Math.max(0, Math.floor(fz)))
    const tx = fx - ix, tz = fz - iz, k = iz * n + ix, H = d.heights
    // match the triangle split used by the mesh
    if ((ix + iz) & 1) {
      // a,c,b / b,c,d  -> diagonal b-c
      if (tx + tz <= 1) return H[k] + (H[k + 1] - H[k]) * tx + (H[k + n] - H[k]) * tz
      return H[k + n + 1] + (H[k + n] - H[k + n + 1]) * (1 - tx) + (H[k + 1] - H[k + n + 1]) * (1 - tz)
    }
    // a,c,d / a,d,b -> diagonal a-d
    if (tz >= tx) return H[k] + (H[k + n + 1] - H[k + n]) * tx + (H[k + n] - H[k]) * tz
    return H[k] + (H[k + 1] - H[k]) * tx + (H[k + n + 1] - H[k + 1]) * tz
  }

  loadedNear(cam: THREE.Vector3, r: number) {
    const cx = Math.floor(cam.x / CHUNK), cz = Math.floor(cam.z / CHUNK), rN = Math.ceil(r / CHUNK)
    let total = 0, have = 0
    for (let j = cz - rN; j <= cz + rN; j++) for (let i = cx - rN; i <= cx + rN; i++) {
      const d = Math.hypot((i + 0.5) * CHUNK - cam.x, (j + 0.5) * CHUNK - cam.z)
      if (d > r) continue
      const rd = this.gen.roadDistance((i + 0.5) * CHUNK, (j + 0.5) * CHUNK)
      if (rd > 900 + CHUNK && d > 300) continue
      total++; if (this.chunks.has(`${i},${j}`)) have++
    }
    return total ? have / total : 1
  }

  reset() {
    for (const c of this.chunks.values()) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); c.veg?.dispose(this.vegGroup) }
    this.chunks.clear(); this.requested.clear(); this.inflight.clear()
  }
}
