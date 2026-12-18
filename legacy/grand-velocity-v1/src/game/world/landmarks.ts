// Landmarks & settlements: villages, church, fortress island, waterfall, harbour, gondola, observatory, lighthouse
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Route, ROAD_HALF, SHOULDER, VILLAGES, BRIDGES, TUNNELS, inRange, type Frame } from '../route'
import { WorldGen, SideT, LAKE_LEVEL } from './worldGen'
import { getTextures, nameSign } from './textures'
import { mulberry32 } from '../noise'

const EDGE = ROAD_HALF + SHOULDER
const f0: Frame = { x: 0, y: 0, z: 0, h: 0, k: 0, grade: 0, bank: 0, tx: 0, tz: 1, nx: 1, nz: 0 }
const PASTELS = [[0.86, 0.72, 0.5], [0.82, 0.55, 0.38], [0.9, 0.82, 0.66], [0.8, 0.62, 0.55], [0.88, 0.78, 0.58], [0.74, 0.66, 0.52], [0.9, 0.86, 0.78], [0.78, 0.5, 0.36]]

function colorize(g: THREE.BufferGeometry, c: number[]) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2] }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g
}
function prep(g: THREE.BufferGeometry) { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k); if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); if (!n.attributes.color) colorize(n, [1, 1, 1]); return n }

/** box house with facade uv in metres/4 (u) and metres/3.2 (v) */
function houseGeo(w: number, d: number, h: number) {
  const g = new THREE.BoxGeometry(w, h, d)
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const nx = n.getX(i), nz = n.getZ(i)
    const along = Math.abs(nx) > 0.5 ? p.getZ(i) : p.getX(i)
    uv.setXY(i, (along + 50) / 4, (p.getY(i) + h / 2) / 3.2)
    if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, 0.02, 0.02)
  }
  g.translate(0, h / 2, 0)
  return g
}
function gableRoof(w: number, d: number, h: number, over = 0.45) {
  const hw = w / 2 + over, hd = d / 2 + over
  const v = new Float32Array([
    -hw, 0, -hd, hw, 0, -hd, 0, h, -hd, // gable front (as triangle)
    hw, 0, hd, -hw, 0, hd, 0, h, hd,
    -hw, 0, -hd, 0, h, -hd, 0, h, hd, -hw, 0, -hd, 0, h, hd, -hw, 0, hd, // left slope
    hw, 0, -hd, hw, 0, hd, 0, h, hd, hw, 0, -hd, 0, h, hd, 0, h, -hd, // right slope
  ])
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(v, 3))
  const uv = new Float32Array(v.length / 3 * 2)
  for (let i = 0; i < v.length / 3; i++) { uv[i * 2] = v[i * 3 + 2] * 0.5; uv[i * 2 + 1] = Math.hypot(v[i * 3], v[i * 3 + 1]) * 0.5 }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals(); return g
}

export class Landmarks {
  group = new THREE.Group()
  animated: ((t: number, dt: number) => void)[] = []
  beacon?: THREE.Object3D
  lampLights: THREE.Mesh[] = []
  waterfallPos = new THREE.Vector3()
  constructor(public route: Route, public gen: WorldGen, public heightAt: (x: number, z: number) => number, public lampMat: THREE.Material) {
    this.group.name = 'landmarks'
    this.villages()
    this.church(2226 + 45, 1, 'Riva')
    this.church(8180, -1, 'San Vito')
    this.fountain(8180 - 30)
    this.fortress()
    this.waterfall(4070)
    this.harbour(8700)
    this.gondola(17170)
    this.observatory(18160)
    this.lighthouse(23930)
    this.startFinish()
    this.townSigns()
  }

  private world(s: number, l: number, up = 0) { const f = this.route.frame(s, f0); return { x: f.x + f.nx * l, z: f.z + f.nz * l, y: f.y + up, h: f.h, f } }

  private villages() {
    const tx = getTextures()
    const wallMat = new THREE.MeshStandardMaterial({ map: tx.facade, vertexColors: true, roughness: 0.9 })
    const roofMat = new THREE.MeshStandardMaterial({ map: tx.roof, color: 0xffffff, roughness: 0.85 })
    const rnd = mulberry32(42)
    for (const [a, b] of VILLAGES) {
      const walls: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = []
      for (const left of [true, false]) {
        const sgn = left ? 1 : -1
        let s = a + 8
        while (s < b - 6) {
          const w = 7 + rnd() * 5, d = 8 + rnd() * 4, storeys = 2 + Math.floor(rnd() * 2.6)
          const sc = s + w / 2
          if (this.gen.side(sc, left) === SideT.Water || inRange(sc, BRIDGES, 10) || inRange(sc, TUNNELS, 20)) { s += w + 4; continue }
          const lat = sgn * (EDGE + 3.2 + d / 2 + rnd() * 1.5)
          const P = this.world(sc, lat)
          const gy = Math.min(this.heightAt(P.x, P.z), P.y - 0.3)
          const h = storeys * 3.2 + 0.6
          const hg = houseGeo(w, d, h + (P.y - gy))
          colorize(hg, PASTELS[Math.floor(rnd() * PASTELS.length)])
          const m = new THREE.Matrix4().makeRotationY(P.h + (left ? Math.PI / 2 : -Math.PI / 2)).setPosition(P.x, gy, P.z)
          // rotate so that house width runs along the road
          const rot = new THREE.Matrix4().makeRotationY(Math.PI / 2)
          hg.applyMatrix4(rot); hg.applyMatrix4(m)
          walls.push(prep(hg))
          const rg = gableRoof(d, w, 1.6 + rnd() * 1.2)
          rg.translate(0, h + (P.y - gy), 0); rg.applyMatrix4(m)
          roofs.push(prep(rg))
          s += w + (rnd() < 0.25 ? 6 + rnd() * 10 : 0.3)
        }
      }
      if (walls.length) {
        const wm = new THREE.Mesh(mergeGeometries(walls)!, wallMat); wm.castShadow = true; wm.receiveShadow = true
        const rm = new THREE.Mesh(mergeGeometries(roofs)!, roofMat); rm.castShadow = true; rm.receiveShadow = true
        this.group.add(wm, rm)
      }
    }
  }

  private church(s: number, side: number, name: string) {
    const P = this.world(s, side * (EDGE + 16))
    const gy = Math.min(this.heightAt(P.x, P.z), P.y - 0.2)
    const stone = new THREE.MeshStandardMaterial({ color: 0xd9ccb2, roughness: 0.9 })
    const roof = new THREE.MeshStandardMaterial({ color: 0x8c4a32, roughness: 0.8 })
    const g = new THREE.Group()
    const nave = new THREE.Mesh(new THREE.BoxGeometry(11, 12, 24), stone); nave.position.y = 6
    const navR = new THREE.Mesh(gableRoof(11, 24, 4.2, 0.3), roof); navR.position.y = 12
    const tower = new THREE.Mesh(new THREE.BoxGeometry(5, 30, 5), stone); tower.position.set(8.5, 15, -8)
    const belfry = new THREE.Mesh(new THREE.BoxGeometry(5.4, 4, 5.4), new THREE.MeshStandardMaterial({ color: 0x2a2a2a })); belfry.position.set(8.5, 27, -8)
    const spire = new THREE.Mesh(new THREE.ConeGeometry(3.8, 7, 4), roof); spire.position.set(8.5, 33.5, -8); spire.rotation.y = Math.PI / 4
    const clock = new THREE.Mesh(new THREE.CircleGeometry(1.1, 20), new THREE.MeshStandardMaterial({ color: 0xf0ead8, emissive: 0x332a10 })); clock.position.set(8.5, 22, -10.52); clock.rotation.y = Math.PI
    for (const m of [nave, navR, tower, belfry, spire]) { m.castShadow = true; m.receiveShadow = true }
    g.add(nave, navR, tower, belfry, spire, clock)
    g.position.set(P.x, gy, P.z); g.rotation.y = P.h + (side > 0 ? Math.PI / 2 : -Math.PI / 2)
    this.group.add(g)
    void name
  }

  private fountain(s: number) {
    const P = this.world(s, -(EDGE + 9))
    const gy = P.y - 0.1
    const stone = new THREE.MeshStandardMaterial({ color: 0xcfc4ad, roughness: 0.8 })
    const water = new THREE.MeshStandardMaterial({ color: 0x4a7a86, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 })
    const g = new THREE.Group()
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.8, 24, 1, true), stone); basin.position.y = 0.4
    const wat = new THREE.Mesh(new THREE.CircleGeometry(3.15, 24), water); wat.rotation.x = -Math.PI / 2; wat.position.y = 0.62
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 2.6, 12), stone); col.position.y = 1.3
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), stone); bowl.position.y = 2.6; bowl.rotation.x = Math.PI
    g.add(basin, wat, col, bowl); g.position.set(P.x, gy, P.z)
    for (const m of [basin, col, bowl]) { m.castShadow = true }
    this.group.add(g)
  }

  private fortress() {
    // island in the lake, to the left of the viaduct
    const P = this.world(2960, 520)
    const g = new THREE.Group()
    const rock = new THREE.MeshStandardMaterial({ color: 0x6f6a5f, roughness: 0.95, flatShading: true })
    const isle = new THREE.SphereGeometry(70, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)
    const p = isle.attributes.position, rnd = mulberry32(7)
    for (let i = 0; i < p.count; i++) { const k = 0.8 + rnd() * 0.35; p.setXYZ(i, p.getX(i) * k, p.getY(i) * 0.42 * (0.8 + rnd() * 0.4), p.getZ(i) * k) }
    isle.computeVertexNormals()
    const isleM = new THREE.Mesh(isle, rock); isleM.position.y = LAKE_LEVEL - 6; isleM.receiveShadow = true
    const grassTop = new THREE.Mesh(new THREE.CircleGeometry(48, 20), new THREE.MeshStandardMaterial({ color: 0x4d5a2c, roughness: 1 })); grassTop.rotation.x = -Math.PI / 2; grassTop.position.y = LAKE_LEVEL + 21.5
    const wall = new THREE.MeshStandardMaterial({ color: 0xc9b997, roughness: 0.9 })
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(36, 38, 12, 8, 1, true), wall); ring.position.y = LAKE_LEVEL + 27; (ring.material as THREE.Material).side = THREE.DoubleSide
    const keep = new THREE.Mesh(new THREE.BoxGeometry(16, 26, 16), wall); keep.position.y = LAKE_LEVEL + 34
    g.add(isleM, grassTop, ring, keep)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const t = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 18, 10), wall); t.position.set(Math.cos(a) * 37, LAKE_LEVEL + 30, Math.sin(a) * 37)
      const cap = new THREE.Mesh(new THREE.ConeGeometry(5, 6, 10), new THREE.MeshStandardMaterial({ color: 0x7b3b26, roughness: 0.8 })); cap.position.set(Math.cos(a) * 37, LAKE_LEVEL + 42, Math.sin(a) * 37)
      g.add(t, cap)
    }
    for (let i = 0; i < 16; i++) { // crenellations on keep
      const c = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), wall); const a = i / 16 * Math.PI * 2; c.position.set(Math.sign(Math.cos(a)) * Math.min(7.6, Math.abs(Math.cos(a)) * 11), LAKE_LEVEL + 47.8, Math.sign(Math.sin(a)) * Math.min(7.6, Math.abs(Math.sin(a)) * 11)); g.add(c)
    }
    g.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
    g.position.set(P.x, 0, P.z)
    this.group.add(g)
  }

  private waterfall(s: number) {
    const tx = getTextures()
    const P = this.world(s, -62)
    const top = this.heightAt(P.x, P.z) + 34
    const base = this.heightAt(P.x, P.z) - 1
    const h = top - base
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uT: { value: 0 }, uN: { value: tx.noise } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uT; uniform sampler2D uN; varying vec2 vUv;
        void main(){ vec2 uv = vUv; float n = texture2D(uN, vec2(uv.x * 1.3, uv.y * 0.6 + uT * 0.9)).r; float n2 = texture2D(uN, vec2(uv.x * 2.7 + 0.3, uv.y * 1.4 + uT * 1.6)).g;
          float streak = smoothstep(0.35, 0.75, n * 0.6 + n2 * 0.6);
          float edge = smoothstep(0.0, 0.18, uv.x) * smoothstep(1.0, 0.82, uv.x);
          vec3 c = mix(vec3(0.62,0.7,0.72), vec3(0.97), streak);
          gl_FragColor = vec4(c, (0.55 + 0.4 * streak) * edge); }`,
    })
    const geo = new THREE.PlaneGeometry(9, h, 1, 8)
    const p = geo.attributes.position
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / h + 0.5; p.setZ(i, -Math.pow(1 - y, 2) * 4) }
    const fall = new THREE.Mesh(geo, mat)
    fall.position.set(P.x, base + h / 2, P.z); fall.rotation.y = P.h + Math.PI / 2
    // cliff behind
    const cliff = new THREE.Mesh(new THREE.BoxGeometry(34, h + 10, 14), new THREE.MeshStandardMaterial({ color: 0x5b5850, roughness: 0.95, flatShading: true }))
    const cp = cliff.geometry.attributes.position, rnd = mulberry32(3)
    for (let i = 0; i < cp.count; i++) cp.setXYZ(i, cp.getX(i) + (rnd() - 0.5) * 3, cp.getY(i), cp.getZ(i) + (rnd() - 0.5) * 3)
    cliff.geometry.computeVertexNormals()
    const dir = new THREE.Vector3(Math.cos(P.h), 0, -Math.sin(P.h)) // left normal
    cliff.position.set(P.x - dir.x * -9, base + (h + 10) / 2 - 4, P.z - dir.z * -9)
    cliff.position.set(P.x + dir.x * -9, base + (h + 10) / 2 - 4, P.z + dir.z * -9)
    cliff.rotation.y = P.h + Math.PI / 2
    cliff.castShadow = true; cliff.receiveShadow = true
    // pool + mist
    const pool = new THREE.Mesh(new THREE.CircleGeometry(9, 20), new THREE.MeshStandardMaterial({ color: 0x3f6c6a, roughness: 0.08, metalness: 0.2 }))
    pool.rotation.x = -Math.PI / 2; pool.position.set(P.x - dir.x * 3, base + 1.2, P.z - dir.z * 3)
    const mist = new THREE.Mesh(new THREE.SphereGeometry(6, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }))
    mist.position.set(P.x - dir.x * 2, base + 3, P.z - dir.z * 2); mist.scale.set(1.4, 0.6, 1)
    this.group.add(fall, cliff, pool, mist)
    this.waterfallPos.set(P.x, base + 4, P.z)
    this.animated.push((t) => { mat.uniforms.uT.value = t; mist.scale.y = 0.6 + Math.sin(t * 2) * 0.05 })
  }

  private harbour(s: number) {
    const g = new THREE.Group()
    const hull = (() => {
      const shape = new THREE.Shape(); shape.moveTo(0, -3.4); shape.quadraticCurveTo(1.4, -1.5, 1.3, 2.4); shape.lineTo(-1.3, 2.4); shape.quadraticCurveTo(-1.4, -1.5, 0, -3.4)
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.1, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2 })
      geo.rotateX(Math.PI / 2); geo.translate(0, 0.8, 0)
      return geo
    })()
    const rnd = mulberry32(12)
    const cols = [0xf2efe6, 0x2f5f8a, 0xb6412b, 0x3b6b4a, 0xd8c79e]
    for (let i = 0; i < 9; i++) {
      const P = this.world(s - 90 + i * 22 + rnd() * 6, 62 + rnd() * 46) // moored clear of the shore slope
      const m = new THREE.Mesh(hull, new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 0.5 }))
      m.position.set(P.x, LAKE_LEVEL - 0.35, P.z); m.rotation.y = P.h + Math.PI / 2 + (rnd() - 0.5) * 0.6
      m.castShadow = true
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 6 + rnd() * 3, 5), new THREE.MeshStandardMaterial({ color: 0xdedede }))
      mast.position.y = 4; if (rnd() < 0.6) m.add(mast)
      g.add(m)
      const ph = rnd() * 6
      this.animated.push((t) => { m.position.y = LAKE_LEVEL - 0.35 + Math.sin(t * 1.1 + ph) * 0.06; m.rotation.z = Math.sin(t * 0.9 + ph) * 0.03 })
    }
    // jetty
    const wood = new THREE.MeshStandardMaterial({ color: 0x6b5442, roughness: 0.9 })
    for (let i = 0; i < 3; i++) {
      const P = this.world(s - 60 + i * 60, 30)
      const jetty = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 40), wood)
      jetty.position.set(P.x + Math.cos(P.h) * 10, LAKE_LEVEL + 0.9, P.z - Math.sin(P.h) * 10); jetty.rotation.y = P.h + Math.PI / 2; jetty.receiveShadow = true; jetty.castShadow = true
      g.add(jetty)
    }
    // boathouse with arches
    const P = this.world(s + 70, 26)
    const bh = new THREE.Mesh(new THREE.BoxGeometry(20, 7, 10), new THREE.MeshStandardMaterial({ color: 0xcdb895, roughness: 0.9 }))
    bh.position.set(P.x, LAKE_LEVEL + 3.5, P.z); bh.rotation.y = P.h; bh.castShadow = true; bh.receiveShadow = true
    const roof = new THREE.Mesh(gableRoof(20, 10, 2.5), new THREE.MeshStandardMaterial({ color: 0x8c4a32, roughness: 0.8 }))
    roof.position.set(P.x, LAKE_LEVEL + 7, P.z); roof.rotation.y = P.h + Math.PI / 2
    g.add(bh, roof)
    this.group.add(g)
  }

  private gondola(s: number) {
    const f = this.route.frame(s, f0)
    const g = new THREE.Group()
    const steel = new THREE.MeshStandardMaterial({ color: 0x8b9196, metalness: 0.7, roughness: 0.4 })
    const red = new THREE.MeshStandardMaterial({ color: 0xc23a22, roughness: 0.5 })
    // line crosses the road at an angle
    const ang = f.h + Math.PI / 2 + 0.35
    const dir = new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang))
    const towers: THREE.Vector3[] = []
    for (const d of [-260, -90, 110, 300]) {
      const x = f.x + dir.x * d, z = f.z + dir.z * d
      const gy = this.heightAt(x, z)
      const top = Math.max(gy + 22, f.y + 26 + Math.abs(d) * 0.05)
      const h = top - gy
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.1, h, 8), steel); t.position.set(x, gy + h / 2, z)
      const bar = new THREE.Mesh(new THREE.BoxGeometry(8, 0.6, 0.8), red); bar.position.set(x, top, z); bar.rotation.y = ang + Math.PI / 2
      t.castShadow = true; g.add(t, bar)
      towers.push(new THREE.Vector3(x, top, z))
    }
    const across = new THREE.Vector3(Math.cos(ang), 0, -Math.sin(ang))
    const cablePts: THREE.Vector3[][] = [[], []]
    for (let c = 0; c < 2; c++) {
      const off = across.clone().multiplyScalar(c ? 3.6 : -3.6)
      for (let i = 0; i < towers.length - 1; i++) {
        const A = towers[i].clone().add(off), B = towers[i + 1].clone().add(off)
        for (let k = 0; k <= 12; k++) { const t = k / 12; const p = A.clone().lerp(B, t); p.y -= Math.sin(Math.PI * t) * 5; if (k > 0 || i === 0) cablePts[c].push(p) }
      }
      const curve = new THREE.CatmullRomCurve3(cablePts[c])
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, 0.05, 4), new THREE.MeshStandardMaterial({ color: 0x222222 }))
      g.add(cable)
      // cabins
      for (let n = 0; n < 4; n++) {
        const cab = new THREE.Group()
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 2.2), red); body.position.y = -2.6
        const glass = new THREE.Mesh(new THREE.BoxGeometry(2.64, 0.8, 2.24), new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.1, metalness: 0.5 })); glass.position.y = -2.2
        const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.5), steel); hanger.position.y = -0.8
        body.castShadow = true
        cab.add(body, glass, hanger); g.add(cab)
        const offset = n / 4 + c * 0.125
        const dirSign = c ? 1 : -1
        this.animated.push((t) => { let u = (offset + dirSign * t * 0.012) % 1; if (u < 0) u += 1; const pt = curve.getPointAt(u); cab.position.copy(pt); cab.rotation.y = ang })
      }
    }
    this.group.add(g)
  }

  private observatory(s: number) {
    const P = this.world(s, 95)
    const gy = this.heightAt(P.x, P.z)
    const g = new THREE.Group()
    const white = new THREE.MeshStandardMaterial({ color: 0xe9ebec, roughness: 0.4, metalness: 0.3 })
    const base = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.5, 9, 24), new THREE.MeshStandardMaterial({ color: 0xd5d0c4, roughness: 0.8 })); base.position.y = 4.5
    const dome = new THREE.Group(); dome.position.y = 9
    const shell = new THREE.Mesh(new THREE.SphereGeometry(9.2, 28, 14, 0.2, Math.PI * 2 - 0.4, 0, Math.PI / 2), white)
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 9, 12), new THREE.MeshStandardMaterial({ color: 0x2b2f35, metalness: 0.6, roughness: 0.4 }))
    scope.position.set(0, 4, 5); scope.rotation.x = 0.8
    dome.add(shell, scope)
    g.add(base, dome)
    g.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
    g.position.set(P.x, gy - 0.5, P.z)
    this.group.add(g)
    this.animated.push((t) => { dome.rotation.y = Math.sin(t * 0.07) * 1.2 + t * 0.02 })
  }

  private lighthouse(s: number) {
    const P = this.world(s, 34)
    const gy = Math.max(this.heightAt(P.x, P.z), 4)
    const g = new THREE.Group()
    const H = 22
    const tower = new THREE.CylinderGeometry(2.1, 3.0, H, 24, 8)
    const tc = new Float32Array(tower.attributes.position.count * 3)
    for (let i = 0; i < tower.attributes.position.count; i++) { const y = tower.attributes.position.getY(i) + H / 2; const band = Math.floor(y / 2.75) % 2; const c = band ? [0.75, 0.08, 0.06] : [0.93, 0.92, 0.88]; tc.set(c, i * 3) }
    tower.setAttribute('color', new THREE.BufferAttribute(tc, 3))
    const tm = new THREE.Mesh(tower, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })); tm.position.y = H / 2
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 0.4, 24), new THREE.MeshStandardMaterial({ color: 0x222222 })); gallery.position.y = H + 0.2
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 2.4, 16), new THREE.MeshStandardMaterial({ color: 0xfff1c4, emissive: 0xffe2a0, emissiveIntensity: 3, roughness: 0.2 })); lantern.position.y = H + 1.6
    const cap = new THREE.Mesh(new THREE.ConeGeometry(2, 1.8, 16), new THREE.MeshStandardMaterial({ color: 0x8b2a1c, roughness: 0.5 })); cap.position.y = H + 3.7
    // rotating beams
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
    const beamGeo = new THREE.ConeGeometry(9, 140, 16, 1, true); beamGeo.translate(0, -70, 0); beamGeo.rotateZ(Math.PI / 2)
    const beam = new THREE.Group(); beam.position.y = H + 1.6
    const b1 = new THREE.Mesh(beamGeo, beamMat), b2 = new THREE.Mesh(beamGeo, beamMat); b2.rotation.y = Math.PI
    beam.add(b1, b2)
    const house = new THREE.Mesh(new THREE.BoxGeometry(8, 4.2, 6), new THREE.MeshStandardMaterial({ color: 0xeee7da, roughness: 0.8 })); house.position.set(6.5, 2.1, 0)
    for (const m of [tm, house]) { m.castShadow = true; m.receiveShadow = true }
    g.add(tm, gallery, lantern, cap, beam, house)
    g.position.set(P.x, gy - 0.4, P.z)
    this.group.add(g)
    this.beacon = beam
    this.animated.push((t) => { beam.rotation.y = t * 0.9; beamMat.opacity = 0.05 + 0.14 * (this.night) })
  }
  night = 0

  private startFinish() {
    const mk = (s: number, title: string, sub: string) => {
      const f = this.route.frame(s, f0)
      const g = new THREE.Group()
      const steel = new THREE.MeshStandardMaterial({ color: 0x2c3136, metalness: 0.6, roughness: 0.4 })
      const W = EDGE + 1.6
      for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.4, 0.4), steel); p.position.set(sd * W, 3.2, 0); p.castShadow = true; g.add(p) }
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, 1.6), new THREE.MeshStandardMaterial({ map: nameSign(title, sub), side: THREE.DoubleSide, roughness: 0.6 }))
      banner.position.y = 5.6; g.add(banner)
      const check = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, 0.5), new THREE.MeshStandardMaterial({ map: checkerTex(), side: THREE.DoubleSide }))
      check.position.y = 4.55; g.add(check)
      g.position.set(f.x, f.y, f.z); g.rotation.y = f.h + Math.PI
      this.group.add(g)
    }
    mk(14, 'Partenza', 'Passo Lumina · 24 km')
    mk(23996, 'Arrivo', 'Capo Faro')
  }

  private townSigns() {
    const mk = (s: number, name: string, sub: string) => {
      const f = this.route.frame(s, f0)
      const l = -(EDGE + 1.2)
      const g = new THREE.Group()
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6), new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.6 })); post.position.y = 1.3
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.56), new THREE.MeshStandardMaterial({ map: nameSign(name, sub), side: THREE.DoubleSide })); board.position.y = 2.4
      g.add(post, board)
      g.position.set(f.x + f.nx * l, f.y, f.z + f.nz * l); g.rotation.y = f.h + Math.PI
      this.group.add(g)
    }
    mk(2040, 'Riva', 'Lago Azzurro')
    mk(7800, 'San Vito', '')
    mk(11260, 'Malga Serena', '')
    mk(23200, 'Capo Faro', '')
  }

  update(t: number, dt: number) { for (const a of this.animated) a(t, dt) }
}

let _checker: THREE.Texture | null = null
function checkerTex() {
  if (_checker) return _checker
  const c = document.createElement('canvas'); c.width = 256; c.height = 32
  const g = c.getContext('2d')!
  for (let y = 0; y < 2; y++) for (let x = 0; x < 16; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f0'; g.fillRect(x * 16, y * 16, 16, 16) }
  _checker = new THREE.CanvasTexture(c); _checker.colorSpace = THREE.SRGBColorSpace
  return _checker
}
