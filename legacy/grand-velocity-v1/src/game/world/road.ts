// Road surface, shoulders, barriers, signs, lamps, tunnels and bridges, built from the route
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Route, ROUTE_LENGTH, ROAD_HALF, SHOULDER, TUNNELS, BRIDGES, VILLAGES, COAST, inRange, rangeWeight, type Frame } from '../route'
import { WorldGen } from './worldGen'
import { getTextures } from './textures'
import { G } from './atmosphere'
import { mulberry32 } from '../noise'

const EDGE = ROAD_HALF + SHOULDER
const BLOCK = 600 // metres per block (culling unit)
const f0: Frame = { x: 0, y: 0, z: 0, h: 0, k: 0, grade: 0, bank: 0, tx: 0, tz: 1, nx: 1, nz: 0 }

export const tunnelLamp = { value: 1 }
export const lampsOn = { value: 0 } // street lamps intensity (dusk/rain)

type Prof = { l: number; up: number }[]

/** build a strip along s with a lateral profile -> geometry with uv(u = metres along profile, v = s) */
function strip(route: Route, s0: number, s1: number, ds: number, prof: (s: number) => Prof, opts: { flipNormals?: boolean; uvScale?: number; colorFn?: (s: number) => [number, number, number] } = {}) {
  const steps = Math.max(1, Math.ceil((s1 - s0) / ds))
  const P = prof(s0).length
  const pos = new Float32Array((steps + 1) * P * 3), uv = new Float32Array((steps + 1) * P * 2)
  const col = opts.colorFn ? new Float32Array((steps + 1) * P * 3) : null
  for (let k = 0; k <= steps; k++) {
    const s = Math.min(s1, s0 + k * ds)
    const f = route.frame(s, f0)
    const pr = prof(s)
    let acc = 0
    const tb = Math.tan(f.bank)
    for (let p = 0; p < P; p++) {
      const { l, up } = pr[p]
      const o = (k * P + p) * 3
      pos[o] = f.x + f.nx * l; pos[o + 1] = f.y + up + tb * l; pos[o + 2] = f.z + f.nz * l
      if (p > 0) acc += Math.hypot(l - pr[p - 1].l, up - pr[p - 1].up)
      uv[(k * P + p) * 2] = opts.uvScale ? l * opts.uvScale : acc; uv[(k * P + p) * 2 + 1] = s
      if (col) { const c = opts.colorFn!(s); col[o] = c[0]; col[o + 1] = c[1]; col[o + 2] = c[2] }
    }
  }
  const idx: number[] = []
  for (let k = 0; k < steps; k++) for (let p = 0; p < P - 1; p++) {
    const a = k * P + p, b = a + 1, c = a + P, d = c + 1
    if (opts.flipNormals) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function roadMaterial() {
  const tx = getTextures()
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0, vertexColors: true })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: tx.noise }; sh.uniforms.uDetail = { value: tx.detail }; sh.uniforms.uW = G.uWeather
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRoadUv; varying vec3 vRoadW;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvRoadUv = uv;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRoadW = (modelMatrix * vec4(transformed,1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uNoise, uDetail; uniform vec4 uW; varying vec2 vRoadUv; varying vec3 vRoadW;
      float roadWet; float roadMark; float roadPuddle;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float u = vRoadUv.x; float v = vRoadUv.y; float au = abs(u);
        vec4 g1 = texture2D(uDetail, vRoadW.xz * 0.9);
        vec4 g2 = texture2D(uDetail, vRoadW.xz * 0.23);
        vec4 nb = texture2D(uNoise, vec2(u * 0.02, v * 0.004));
        vec4 nm = texture2D(uNoise, vRoadW.xz * 0.03);
        // asphalt with aggregate, patch repairs and wheel-track polish
        float agg = g1.r * 0.6 + g2.g * 0.4;
        vec3 asphalt = vec3(0.075, 0.078, 0.082) * (0.78 + 0.5 * agg);
        float patchN = smoothstep(0.62, 0.66, nm.a) * step(au, ${ROAD_HALF.toFixed(2)} - 0.3);
        asphalt = mix(asphalt, asphalt * vec3(0.72), patchN);
        float track = exp(-pow((au - 1.85) / 0.55, 2.0));
        asphalt *= 1.0 + track * 0.1;
        // markings (vertex colour r = solid centre line, g = marking presence)
        float solidC = vColor.r; float markOn = vColor.g;
        float edgeL = step(${(ROAD_HALF - 0.42).toFixed(2)}, au) * step(au, ${(ROAD_HALF - 0.27).toFixed(2)});
        float dash = step(fract(v / 12.0), 0.38);
        float centre = step(au, 0.065) * max(dash, solidC);
        float centre2 = solidC * step(abs(au - 0.19), 0.06);
        float mark = max(edgeL, max(centre, centre2)) * markOn;
        mark *= smoothstep(0.15, 0.45, g2.r + 0.25 + nb.g * 0.3);
        roadMark = mark;
        vec3 col = mix(asphalt, vec3(0.78, 0.78, 0.74), mark);
        // shoulders: gravel and grit
        float sh = smoothstep(${(ROAD_HALF + 0.05).toFixed(2)}, ${(ROAD_HALF + 0.35).toFixed(2)}, au);
        vec3 gravel = vec3(0.21, 0.2, 0.18) * (0.6 + 0.7 * g1.b) * (0.8 + 0.3 * nb.r);
        col = mix(col, gravel, sh);
        // wetness & puddles
        roadWet = uW.x;
        roadPuddle = roadWet * smoothstep(0.58, 0.68, texture2D(uNoise, vRoadW.xz * 0.045).g + (1.0 - track) * 0.05) * (1.0 - sh) * (1.0 - mark * 0.7);
        col *= mix(1.0, 0.52, roadWet * (1.0 - mark * 0.4));
        col = mix(col, col * 0.4, roadPuddle);
        diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.86 - roadMark * 0.1, 0.24, roadWet) ;
        roughnessFactor = mix(roughnessFactor, 0.04, roadPuddle);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 gd = texture2D(uDetail, vRoadW.xz * 0.9).rgb - 0.5; normal = normalize(normal + (vec3(gd.r, 0.0, gd.g) * 0.12) * (1.0 - roadPuddle)); }`)
  }
  return m
}

function metalMat(color = 0xb9bec2) { return new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.52 }) }

export class RoadSystem {
  group = new THREE.Group()
  blocks: THREE.Group[] = []
  roadMat = roadMaterial()
  lampMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: new THREE.Color(1.0, 0.78, 0.45), emissiveIntensity: 0 })
  tunnelLightMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(1.0, 0.62, 0.26), emissiveIntensity: 6 })
  reflectorMat = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: new THREE.Color(1, 0.2, 0.05), emissiveIntensity: 0 })

  constructor(public route: Route, public gen: WorldGen, public heightAt: (x: number, z: number) => number) {
    this.group.name = 'road'
    for (let b = 0; b * BLOCK < ROUTE_LENGTH; b++) { const g = new THREE.Group(); g.name = 'block' + b; this.blocks.push(g); this.group.add(g) }
    this.build()
  }

  update(s: number, nightFactor: number, tunnelFactor: number) {
    const bi = Math.floor(s / BLOCK)
    for (let b = 0; b < this.blocks.length; b++) this.blocks[b].visible = b >= bi - 3 && b <= bi + 4
    this.lampMat.emissiveIntensity = nightFactor * 5
    this.reflectorMat.emissiveIntensity = 0.2 + nightFactor * 1.5 + tunnelFactor
  }

  private build() {
    const r = this.route, gen = this.gen
    const tx = getTextures()
    // ---------------- road surface per block
    const roadProf = (s: number): Prof => {
      const bridge = inRange(s, BRIDGES, 2), tunnel = inRange(s, TUNNELS, 2)
      const ext = bridge || tunnel ? 0.6 : 1.7
      const drop = bridge || tunnel ? 0 : -0.45
      return [{ l: EDGE + ext, up: drop }, { l: EDGE, up: 0.02 }, { l: ROAD_HALF + 0.2, up: 0.03 }, { l: ROAD_HALF, up: 0.04 }, { l: ROAD_HALF - 0.5, up: 0.045 }, { l: 2.2, up: 0.05 }, { l: 0, up: 0.055 }, { l: -2.2, up: 0.05 }, { l: -(ROAD_HALF - 0.5), up: 0.045 }, { l: -ROAD_HALF, up: 0.04 }, { l: -(ROAD_HALF + 0.2), up: 0.03 }, { l: -EDGE, up: 0.02 }, { l: -(EDGE + ext), up: drop }].reverse()
    }
    const markColor = (s: number): [number, number, number] => {
      const k = Math.abs(r.curvature(s))
      const solid = k > 1 / 240 || inRange(s, TUNNELS, 60) || inRange(s, BRIDGES, 0) ? 1 : 0
      return [solid, inRange(s, VILLAGES, -40) ? 0.0 : 1, 0]
    }
    for (let b = 0; b < this.blocks.length; b++) {
      const s0 = b * BLOCK, s1 = Math.min(ROUTE_LENGTH, s0 + BLOCK)
      const g = strip(r, s0, s1, 2, roadProf, { uvScale: 1, colorFn: markColor })
      const mesh = new THREE.Mesh(g, this.roadMat)
      mesh.receiveShadow = true; mesh.name = 'road'
      this.blocks[b].add(mesh)
    }
    // ---------------- barriers and furniture
    const railMat = metalMat(0xaeb4b8)
    const postGeo = new THREE.BoxGeometry(0.1, 0.95, 0.16); postGeo.translate(0, 0.47, 0)
    const delGeo = (() => {
      const body = new THREE.BoxGeometry(0.11, 1.05, 0.09); body.translate(0, 0.52, 0)
      const band = new THREE.BoxGeometry(0.115, 0.2, 0.095); band.translate(0, 0.82, 0)
      const c1 = new Float32Array(body.attributes.position.count * 3).fill(0.85), c2 = new Float32Array(band.attributes.position.count * 3).fill(0.03)
      body.setAttribute('color', new THREE.BufferAttribute(c1, 3)); band.setAttribute('color', new THREE.BufferAttribute(c2, 3))
      return mergeGeometries([body, band])!
    })()
    const delMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })
    const reflGeo = new THREE.PlaneGeometry(0.08, 0.14); reflGeo.translate(0, 0.82, 0.05)
    const chevGeo = (() => { const board = new THREE.PlaneGeometry(0.72, 0.72); board.translate(0, 1.35, 0.03); return board })()
    const chevPost = new THREE.BoxGeometry(0.07, 1.4, 0.07); chevPost.translate(0, 0.7, 0)
    const chevMatL = new THREE.MeshStandardMaterial({ map: tx.chevron, roughness: 0.5, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: tx.chevron, emissiveIntensity: 0.06 })
    const signGeo = new THREE.PlaneGeometry(0.9, 0.9); signGeo.translate(0, 2.0, 0.04)
    const signPost = new THREE.CylinderGeometry(0.035, 0.035, 2.1, 6); signPost.translate(0, 1.05, 0)
    const warnMatL = new THREE.MeshStandardMaterial({ map: tx.warnL, transparent: true, alphaTest: 0.5, roughness: 0.5, side: THREE.DoubleSide })
    const warnMatR = new THREE.MeshStandardMaterial({ map: tx.warnR, transparent: true, alphaTest: 0.5, roughness: 0.5, side: THREE.DoubleSide })
    const greyMat = new THREE.MeshStandardMaterial({ color: 0x6e7174, roughness: 0.5, metalness: 0.6 })
    const lampPole = (() => {
      const pole = new THREE.CylinderGeometry(0.06, 0.09, 5.6, 7); pole.translate(0, 2.8, 0)
      const arm = new THREE.CylinderGeometry(0.04, 0.04, 1.3, 5); arm.rotateZ(Math.PI / 2); arm.translate(-0.62, 5.5, 0)
      return mergeGeometries([pole.toNonIndexed(), arm.toNonIndexed()])!
    })()
    const lampHead = new THREE.BoxGeometry(0.5, 0.14, 0.26); lampHead.translate(-1.2, 5.42, 0)
    const lanternPole = (() => { const p = new THREE.CylinderGeometry(0.05, 0.08, 3.6, 7); p.translate(0, 1.8, 0); return p })()
    const lanternHead = (() => { const h = new THREE.CylinderGeometry(0.2, 0.12, 0.5, 6); h.translate(0, 3.85, 0); return h })()
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1c1f22, roughness: 0.55, metalness: 0.6 })

    type Inst = { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; list: THREE.Matrix4[]; shadow?: boolean }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3()
    const place = (s: number, l: number, yaw: number, up = 0, scale?: THREE.Vector3) => {
      const f = r.frame(s, f0)
      p.set(f.x + f.nx * l, f.y + up + Math.tan(f.bank) * l, f.z + f.nz * l)
      e.set(0, f.h + yaw, 0); q.setFromEuler(e)
      return new THREE.Matrix4().compose(p, q, scale || one)
    }
    for (let b = 0; b < this.blocks.length; b++) {
      const s0 = b * BLOCK, s1 = Math.min(ROUTE_LENGTH, s0 + BLOCK)
      const insts: Record<string, Inst> = {
        post: { geo: postGeo, mat: railMat, list: [], shadow: true },
        del: { geo: delGeo, mat: delMat, list: [], shadow: true },
        refl: { geo: reflGeo, mat: this.reflectorMat, list: [] },
        chev: { geo: chevGeo, mat: chevMatL, list: [] },
        chevPost: { geo: chevPost, mat: greyMat, list: [] },
        warnL: { geo: signGeo, mat: warnMatL, list: [] }, warnR: { geo: signGeo, mat: warnMatR, list: [] }, signPost: { geo: signPost, mat: greyMat, list: [] },
        lampPole: { geo: lampPole, mat: greyMat, list: [], shadow: true }, lampHead: { geo: lampHead, mat: this.lampMat, list: [] },
        lanternPole: { geo: lanternPole, mat: darkMetal, list: [], shadow: true }, lanternHead: { geo: lanternHead, mat: this.lampMat, list: [] },
      }
      // guard rails (continuous ribbons) + posts
      for (const left of [true, false]) {
        let runStart = -1
        const flush = (endS: number) => {
          if (runStart < 0 || endS - runStart < 6) { runStart = -1; return }
          const sgn = left ? 1 : -1
          const L = (EDGE + 0.28) * sgn
          const prof = (): Prof => [{ l: L, up: 0.48 }, { l: L - 0.05 * sgn, up: 0.58 }, { l: L, up: 0.68 }, { l: L - 0.05 * sgn, up: 0.78 }, { l: L, up: 0.85 }]
          const g = strip(r, runStart, endS, 2, prof, { flipNormals: !left })
          const back = strip(r, runStart, endS, 2, () => [{ l: L + 0.04 * sgn, up: 0.48 }, { l: L + 0.04 * sgn, up: 0.85 }], { flipNormals: left })
          const mesh = new THREE.Mesh(mergeGeometries([g, back])!, railMat)
          mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'rail'
          this.blocks[b].add(mesh)
          for (let s = runStart; s <= endS; s += 4) insts.post.list.push(place(s, L + 0.12 * sgn, 0))
          runStart = -1
        }
        for (let s = s0; s <= s1; s += 2) {
          const rail = gen.hasRail(s, left) && !inRange(s, TUNNELS, 4) && !inRange(s, BRIDGES, 2)
          if (rail && runStart < 0) runStart = s
          if (!rail && runStart >= 0) flush(s)
        }
        flush(s1)
      }
      // delineator posts (every 50 m, both sides where there is no rail or tunnel)
      for (let s = Math.ceil(s0 / 50) * 50; s < s1; s += 50) {
        if (inRange(s, TUNNELS, 10) || inRange(s, BRIDGES, 6) || inRange(s, VILLAGES, 10)) continue
        for (const left of [true, false]) {
          const sgn = left ? 1 : -1
          const onRail = gen.hasRail(s, left)
          const l = (onRail ? EDGE + 0.6 : EDGE + 0.45) * sgn
          insts.del.list.push(place(s, l, left ? Math.PI : 0))
          insts.refl.list.push(place(s, l, Math.PI))
        }
      }
      // chevrons on the outside of tighter bends
      for (let s = s0; s < s1; s += 4) {
        const k = r.curvature(s)
        if (Math.abs(k) < 1 / 200 || inRange(s, TUNNELS, 15) || inRange(s, BRIDGES, 5) || inRange(s, VILLAGES)) continue
        const spacing = Math.abs(k) > 1 / 90 ? 14 : 22
        if (Math.floor(s / spacing) === Math.floor((s - 4) / spacing)) continue
        const outerLeft = k < 0 // right turn -> outside is left
        const sgn = outerLeft ? 1 : -1
        const l = (EDGE + (gen.hasRail(s, outerLeft) ? 0.9 : 0.8)) * sgn
        // face the approaching driver: board normal toward -tangent, rotated slightly toward road
        const yaw = Math.PI + (outerLeft ? -0.25 : 0.25)
        const sc = new THREE.Vector3(outerLeft ? -1 : 1, 1, 1) // mirror arrow direction
        insts.chev.list.push(place(s, l, yaw, 0, sc))
        insts.chevPost.list.push(place(s, l, yaw))
      }
      // warning signs before sharp bends (right side, facing the driver)
      for (let s = s0; s < s1; s += 10) {
        const ahead = s + 110
        if (ahead >= ROUTE_LENGTH) continue
        const kA = r.curvature(ahead), kB = r.curvature(ahead - 30)
        if (Math.abs(kA) > 1 / 110 && Math.abs(kB) < 1 / 160 && !inRange(s, TUNNELS, 20) && !inRange(s, BRIDGES, 4) && !inRange(s, VILLAGES)) {
          const l = -(EDGE + 0.9)
          ;(kA > 0 ? insts.warnL : insts.warnR).list.push(place(s, l, Math.PI))
          insts.signPost.list.push(place(s, l, Math.PI))
        }
      }
      // street lamps: villages (both sides staggered) and coast promenade (left)
      for (let s = Math.ceil(s0 / 28) * 28; s < s1; s += 28) {
        const village = inRange(s, VILLAGES)
        const coast = inRange(s, COAST) && !inRange(s, BRIDGES, 4) && !inRange(s, TUNNELS, 6) && s > 22900
        if (village) {
          const left = Math.floor(s / 28) % 2 === 0
          const sgn = left ? 1 : -1
          insts.lanternPole.list.push(place(s, (EDGE + 1.4) * sgn, 0)); insts.lanternHead.list.push(place(s, (EDGE + 1.4) * sgn, 0))
        } else if (coast) {
          insts.lampPole.list.push(place(s, EDGE + 1.0, Math.PI)); insts.lampHead.list.push(place(s, EDGE + 1.0, Math.PI))
        }
      }
      for (const [, it] of Object.entries(insts)) {
        if (!it.list.length) continue
        const im = new THREE.InstancedMesh(it.geo, it.mat, it.list.length)
        it.list.forEach((mm, i) => im.setMatrixAt(i, mm))
        im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere()
        im.castShadow = !!it.shadow; im.receiveShadow = true
        this.blocks[b].add(im)
      }
    }
    this.buildTunnels()
    this.buildBridges()
    this.buildKerbsAndWalls()
  }

  private buildTunnels() {
    const r = this.route
    const tx = getTextures()
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xb8b2a6, roughness: 0.85, vertexColors: false })
    wallMat.onBeforeCompile = (sh) => {
      sh.uniforms.uDetail = { value: tx.detail }; sh.uniforms.uLamp = tunnelLamp
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTU;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvTU = uv;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDetail; uniform float uLamp; varying vec2 vTU;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float dirt = smoothstep(1.6, 0.0, vTU.x) ;
          vec4 dd = texture2D(uDetail, vTU * vec2(0.5, 0.25));
          diffuseColor.rgb *= (0.7 + 0.45 * dd.r) * (1.0 - dirt * 0.45);
          // panel seams
          diffuseColor.rgb *= 0.85 + 0.15 * step(0.04, fract(vTU.y / 6.0));`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float lampRow = exp(-pow((vTU.x - 7.2) / 1.4, 2.0)) + exp(-pow((vTU.x - 12.9) / 1.4, 2.0));
            float along = 0.55 + 0.45 * pow(max(0.0, cos(fract(vTU.y / 12.0) * 6.2832)), 4.0);
            totalEmissiveRadiance += vec3(1.0, 0.6, 0.25) * 0.07 * uLamp * (0.4 + lampRow * along) * diffuseColor.rgb * 4.0; }`)
    }
    const W = ROAD_HALF + 1.05
    const vault = (s: number): Prof => {
      const pts: Prof = [{ l: -W, up: -0.2 }, { l: -W, up: 1.0 }, { l: -W - 0.05, up: 4.2 }]
      for (let i = 1; i < 9; i++) { const a = Math.PI - (i / 9) * Math.PI; pts.push({ l: Math.cos(a) * (W + 0.05), up: 4.2 + Math.sin(a) * 2.6 }) }
      pts.push({ l: W + 0.05, up: 4.2 }, { l: W, up: 1.0 }, { l: W, up: -0.2 })
      void s
      return pts
    }
    const portalMat = new THREE.MeshStandardMaterial({ color: 0x8d877c, roughness: 0.9 })
    portalMat.onBeforeCompile = (sh) => {
      sh.uniforms.uDetail = { value: tx.detail }
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvPW = (modelMatrix*vec4(transformed,1.0)).xyz;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDetail; varying vec3 vPW;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 bp = vec2(vPW.x + vPW.z, vPW.y) * vec2(0.9, 1.6); vec2 bi = floor(bp + vec2(floor(bp.y) * 0.5, 0.0)); vec2 bf = fract(bp + vec2(floor(bp.y) * 0.5, 0.0));
          float mortar = step(0.06, bf.x) * step(0.08, bf.y);
          float bn = fract(sin(dot(bi, vec2(12.9, 78.2))) * 43758.5);
          diffuseColor.rgb *= (0.55 + 0.45 * mortar) * (0.8 + 0.3 * bn) * (0.8 + 0.4 * texture2D(uDetail, vPW.xy * 0.3).r);`)
    }
    for (const [a, b] of TUNNELS) {
      const g = strip(r, a - 1, b + 1, 3, vault, { flipNormals: true })
      const mesh = new THREE.Mesh(g, wallMat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'tunnel'
      // lamps
      const lampGeo = new THREE.BoxGeometry(0.35, 0.08, 1.6)
      const lamps: THREE.Matrix4[] = []
      for (let s = a + 6; s < b - 4; s += 12) for (const side of [-1, 1]) {
        const f = r.frame(s, f0)
        const l = side * (W * 0.62)
        const pp = new THREE.Vector3(f.x + f.nx * l, f.y + 6.3 + Math.tan(f.bank) * l, f.z + f.nz * l)
        lamps.push(new THREE.Matrix4().compose(pp, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, f.h, side * 0.5)), new THREE.Vector3(1, 1, 1)))
      }
      const lim = new THREE.InstancedMesh(lampGeo, this.tunnelLightMat, lamps.length)
      lamps.forEach((m, i) => lim.setMatrixAt(i, m)); lim.computeBoundingSphere()
      // portals (stone facades) at both ends
      const portals: THREE.BufferGeometry[] = []
      for (const [s, dir] of [[a, -1], [b, 1]] as [number, number][]) {
        const f = r.frame(s, f0)
        const shape = new THREE.Shape()
        shape.moveTo(-W - 3.2, -1.5); shape.lineTo(W + 3.2, -1.5); shape.lineTo(W + 3.2, 9.6); shape.lineTo(-W - 3.2, 9.6); shape.lineTo(-W - 3.2, -1.5)
        const hole = new THREE.Path()
        hole.moveTo(-W, -1.5); hole.lineTo(-W, 4.2); hole.absarc(0, 4.2, W, Math.PI, 0, true); hole.lineTo(W, -1.5); hole.lineTo(-W, -1.5)
        shape.holes.push(hole)
        const pg = new THREE.ExtrudeGeometry(shape, { depth: 1.4, bevelEnabled: false })
        pg.translate(0, 0, -0.7)
        const m = new THREE.Matrix4().compose(new THREE.Vector3(f.x, f.y, f.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, f.h + (dir > 0 ? 0 : 0), 0)), new THREE.Vector3(1, 1, 1))
        pg.applyMatrix4(m)
        portals.push(pg.toNonIndexed())
      }
      const pm = new THREE.Mesh(mergeGeometries(portals)!, portalMat); pm.castShadow = true; pm.receiveShadow = true
      const bi = Math.floor(a / BLOCK)
      this.blocks[bi].add(mesh, lim, pm)
    }
  }

  private buildBridges() {
    const r = this.route
    const tx = getTextures()
    const concrete = new THREE.MeshStandardMaterial({ color: 0xa9a49a, roughness: 0.9 })
    concrete.onBeforeCompile = (sh) => {
      sh.uniforms.uDetail = { value: tx.detail }
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCW = (modelMatrix*vec4(transformed,1.0)).xyz;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDetail; varying vec3 vCW;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float cn = texture2D(uDetail, vCW.xz * 0.2 + vCW.y * 0.1).r * 0.5 + texture2D(uDetail, vec2(vCW.x + vCW.z, vCW.y) * 0.15).g * 0.5;
          diffuseColor.rgb *= 0.7 + 0.5 * cn;
          diffuseColor.rgb *= 1.0 - 0.25 * smoothstep(3.0, 0.0, fract(vCW.y / 40.0) * 40.0) ;`)
    }
    const stone = new THREE.MeshStandardMaterial({ color: 0xb7a58a, roughness: 0.92 })
    stone.onBeforeCompile = concrete.onBeforeCompile
    const W = ROAD_HALF + 0.75
    for (const [a, b] of BRIDGES) {
      const arch = a < 9500 // older stone viaducts by the lakes, concrete elsewhere
      const mat = arch ? stone : concrete
      const parts: THREE.BufferGeometry[] = []
      // deck underside + parapets
      parts.push(strip(r, a - 6, b + 6, 3, () => [{ l: W + 0.35, up: 1.05 }, { l: W + 0.35, up: -1.4 }, { l: -W - 0.35, up: -1.4 }, { l: -W - 0.35, up: 1.05 }], { flipNormals: false }))
      parts.push(strip(r, a - 6, b + 6, 3, () => [{ l: W, up: 0.0 }, { l: W, up: 1.05 }, { l: W + 0.35, up: 1.05 }], { flipNormals: false }))
      parts.push(strip(r, a - 6, b + 6, 3, () => [{ l: -W - 0.35, up: 1.05 }, { l: -W, up: 1.05 }, { l: -W, up: 0.0 }], { flipNormals: false }))
      // piers
      const span = arch ? 26 : 46
      const n = Math.max(1, Math.round((b - a) / span))
      for (let i = 1; i < n; i++) {
        const s = a + (i / n) * (b - a)
        const f = r.frame(s, f0)
        const ground = Math.min(this.heightAt(f.x, f.z), this.heightAt(f.x + f.nx * 3, f.z + f.nz * 3), this.heightAt(f.x - f.nx * 3, f.z - f.nz * 3))
        const h = f.y - 1.3 - ground + 6
        if (h < 2) continue
        const pw = arch ? 3.2 : 2.4
        const pier = arch ? new THREE.BoxGeometry(2 * W + 0.7, h, pw) : new THREE.CylinderGeometry(pw * 0.55, pw * 0.75, h, 10)
        pier.translate(0, f.y - 1.3 - h / 2, 0)
        pier.applyMatrix4(new THREE.Matrix4().makeRotationY(f.h).setPosition(f.x, 0, f.z))
        parts.push(pier.toNonIndexed())
        if (!arch && h > 18) { // twin columns for the tall viaduct
          for (const sd of [-1, 1]) {
            const c = new THREE.CylinderGeometry(1.0, 1.3, h, 10); c.translate(f.nx * sd * 3.2, f.y - 1.3 - h / 2, f.nz * sd * 3.2); c.translate(f.x, 0, f.z)
            parts.push(c.toNonIndexed())
          }
        }
      }
      if (arch) {
        // arches between piers (semi-circular intrados as a ribbon)
        for (let i = 0; i < n; i++) {
          const sa = a + (i / n) * (b - a), sb = a + ((i + 1) / n) * (b - a)
          const fm = r.frame((sa + sb) / 2, f0)
          const ground = this.heightAt(fm.x, fm.z)
          const half = (sb - sa) / 2 - 1.6
          const archProf = (s: number): Prof => {
            const t = (s - sa - 1.6) / (2 * half)
            const y = -1.4 - (1 - Math.sin(Math.PI * Math.min(1, Math.max(0, t)))) * Math.min(half, Math.max(2, fm.y - ground - 2))
            return [{ l: -W - 0.35, up: y }, { l: W + 0.35, up: y }]
          }
          parts.push(strip(r, sa + 1.6, sb - 1.6, 1.5, archProf, { flipNormals: true }))
          // spandrel walls
          for (const sd of [-1, 1]) {
            parts.push(strip(r, sa + 1.6, sb - 1.6, 1.5, (s) => { const y = archProf(s)[0].up; return [{ l: sd * (W + 0.35), up: y }, { l: sd * (W + 0.35), up: -1.4 }] }, { flipNormals: sd > 0 }))
          }
        }
      }
      const geo = mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g).map(g => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g }))!
      geo.computeVertexNormals()
      const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'bridge'
      this.blocks[Math.floor(((a + b) / 2) / BLOCK)].add(mesh)
    }
  }

  private buildKerbsAndWalls() {
    const r = this.route, gen = this.gen
    const tx = getTextures()
    // stone retaining walls on village sides and coastal promenade wall, rock face cut strips
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xb9ab92, roughness: 0.9 })
    wallMat.onBeforeCompile = (sh) => {
      sh.uniforms.uDetail = { value: tx.detail }
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSW = (modelMatrix*vec4(transformed,1.0)).xyz;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDetail; varying vec3 vSW;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 bp = vec2(vSW.x + vSW.z, vSW.y) * vec2(1.4, 2.6); float row = floor(bp.y); vec2 bf = fract(bp + vec2(row * 0.37, 0.0));
          float mortar = smoothstep(0.02, 0.08, bf.x) * smoothstep(0.03, 0.1, bf.y);
          float bn = fract(sin(dot(floor(bp + vec2(row * 0.37, 0.0)), vec2(12.9, 78.2))) * 43758.5);
          diffuseColor.rgb *= (0.5 + 0.5 * mortar) * (0.75 + 0.35 * bn) * (0.8 + 0.35 * texture2D(uDetail, vSW.xz * 0.4 + vSW.y * 0.2).r);`)
    }
    const kerbMat = new THREE.MeshStandardMaterial({ color: 0x9c9890, roughness: 0.8 })
    for (let b = 0; b < this.blocks.length; b++) {
      const s0 = b * BLOCK, s1 = Math.min(ROUTE_LENGTH, s0 + BLOCK)
      const walls: THREE.BufferGeometry[] = [], kerbs: THREE.BufferGeometry[] = []
      for (const left of [true, false]) {
        const sgn = left ? 1 : -1
        let start = -1
        const flushWall = (end: number) => {
          if (start < 0 || end - start < 4) { start = -1; return }
          const st = gen.side((start + end) / 2, left)
          if (st === 4 /* village */) {
            // sidewalk kerb + low stone wall
            kerbs.push(strip(r, start, end, 2, () => [{ l: sgn * ROAD_HALF, up: 0.0 }, { l: sgn * ROAD_HALF, up: 0.16 }, { l: sgn * (EDGE + 0.9), up: 0.18 }], { flipNormals: !left }))
            walls.push(strip(r, start, end, 2, () => [{ l: sgn * (EDGE + 2.0), up: -0.3 }, { l: sgn * (EDGE + 2.0), up: 1.1 }, { l: sgn * (EDGE + 2.5), up: 1.1 }], { flipNormals: !left }))
          } else if (st === 3 && inRange((start + end) / 2, COAST)) {
            // coastal promenade with balustrade wall
            kerbs.push(strip(r, start, end, 2, () => [{ l: sgn * ROAD_HALF, up: 0.0 }, { l: sgn * ROAD_HALF, up: 0.15 }, { l: sgn * (EDGE + 1.6), up: 0.17 }], { flipNormals: !left }))
            walls.push(strip(r, start, end, 2, () => [{ l: sgn * (EDGE + 1.7), up: -0.4 }, { l: sgn * (EDGE + 1.7), up: 0.95 }, { l: sgn * (EDGE + 2.1), up: 0.95 }, { l: sgn * (EDGE + 2.1), up: -6 }], { flipNormals: !left }))
          }
          start = -1
        }
        for (let s = s0; s <= s1; s += 2) {
          const st = gen.side(s, left)
          const want = (st === 4 && !inRange(s, BRIDGES, 2)) || (st === 3 && inRange(s, COAST) && s > 22900 && !inRange(s, BRIDGES, 2) && !inRange(s, TUNNELS, 2))
          if (want && start < 0) start = s
          if (!want && start >= 0) flushWall(s)
        }
        flushWall(s1)
      }
      if (walls.length) { const m = new THREE.Mesh(mergeGeometries(walls)!, wallMat); m.castShadow = true; m.receiveShadow = true; this.blocks[b].add(m) }
      if (kerbs.length) { const m = new THREE.Mesh(mergeGeometries(kerbs)!, kerbMat); m.receiveShadow = true; this.blocks[b].add(m) }
    }
    void rangeWeight; void mulberry32
  }
}
