// Generic vehicle pipeline: source GLB -> game-ready car (body / wheel_xx / hub_xx) + far silhouette LOD
// + manifest entry. Conventions match public/models/car.glb: Y up, nose +Z, car's left +X, tyre contact y=0,
// z=0 midway between the axles, metres. Wheel and hub nodes sit at the wheel centre (geometry in a child node,
// so quantisation never moves the pivot); spin axis is local X.
//
// usage: node --max-old-space-size=8192 process-vehicle.mjs <id|all> [more ids] [--fast] [--no-far]
import { NodeIO, Material } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { prune, dedup, reorder, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VEHICLES, SRC_DIR, OUT_DIR } from './vehicles.config.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENTRY_DIR = path.join(HERE, '.entries');
const args = process.argv.slice(2);
const FAST = args.includes('--fast');
const NO_FAR = args.includes('--no-far');
const ids = args.filter(a => !a.startsWith('--'));
await MeshoptEncoder.ready; await MeshoptSimplifier.ready; await MeshoptDecoder.ready;
fs.mkdirSync(fileURLToPath(OUT_DIR), { recursive: true });
fs.mkdirSync(ENTRY_DIR, { recursive: true });

const WHEEL_IDS = ['fl', 'fr', 'rl', 'rr'];
const RX = {
  tyre: /tyre|tire|tread|sidewall|rubber|pneu|reifen/i,
  paint: /paint|(?<![a-z])lack(?![a-z])|body_?col/i,
  notPaint: /(?<![a-z])rims?(?![a-z])|wheel|calip|interior|(?<![a-z])int_|seat|engine|chassis|underbody|black|carbon|decal|leather|trim/i,
  rim: /(?<![a-z])rims?(?![a-z])(?!.*(badge|logo|cap|plastic))|wheel(?!.*(steer|sw_|paint|brake|calip|light))/i,
  glass: /glass|window|windshield|windscreen|plexi|screen/i,
  head: /head.?light|headlamp|front.?light|lights?_?front|lightfr|_hl_|drl/i,
  tail: /tail.?light|rear.?light|brake.?light|red.?gl?a+ss|_tl_|stop.?light/i,
};

async function main() {
const list = ids.includes('all') || !ids.length ? VEHICLES : VEHICLES.filter(v => ids.includes(v.id));
if (!list.length) { console.error('unknown id(s):', ids.join(' ')); process.exit(1); }
for (const cfg of list) {
  const t0 = Date.now();
  try {
    const entry = cfg.prebuilt ? await prebuiltEntry(cfg) : await processCar(cfg);
    fs.writeFileSync(path.join(ENTRY_DIR, cfg.id + '.json'), JSON.stringify(entry, null, 1));
    console.log(`[${cfg.id}] done in ${((Date.now() - t0) / 1000).toFixed(1)} s · ${entry.tris} tris · ${(entry.bytes / 1e6).toFixed(2)} MB`);
  } catch (e) { console.error(`[${cfg.id}] FAILED`, e); process.exitCode = 1 }
}
writeManifest();
}

// =====================================================================================================
function writeManifest() {
  const out = [];
  for (const v of VEHICLES) {
    const f = path.join(ENTRY_DIR, v.id + '.json');
    if (fs.existsSync(f)) out.push(JSON.parse(fs.readFileSync(f, 'utf8')));
  }
  fs.writeFileSync(new URL('cars.json', OUT_DIR), JSON.stringify(out, null, 2) + '\n');
  console.log('manifest:', out.length, 'cars');
}

const r3 = (v) => Math.round(v * 1000) / 1000;
const r4 = (v) => Math.round(v * 10000) / 10000;

async function prebuiltEntry(cfg) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const file = new URL(cfg.file, OUT_DIR);
  const doc = await io.read(fileURLToPath(file));
  const root = doc.getRoot();
  // geometric wheel centres (node translations of car.glb include quantisation offsets, so measure the geometry)
  const wheels = [];
  const all = box();
  let tris = 0;
  const bodyTri = [];
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const M = node.getWorldMatrix();
    const b = box();
    for (const prim of mesh.listPrimitives()) {
      const P = prim.getAttribute('POSITION'); const tmp = [0, 0, 0];
      for (let i = 0; i < P.getCount(); i++) { P.getElement(i, tmp); const w = mulM(M, tmp); grow(b, w); grow(all, w); }
      tris += (prim.getIndices() ? prim.getIndices().getCount() : P.getCount()) / 3;
    }
    if (!/^(wheel|hub)_/.test(node.getName()) && !/^(wheel|hub)_/.test(node.getParentNode()?.getName() || '')) for (const prim of mesh.listPrimitives()) { const P = prim.getAttribute('POSITION'), I = prim.getIndices(); const tmp = [0, 0, 0]; const idx = I ? I.getArray() : Array.from({ length: P.getCount() }, (_, i) => i); for (const v of idx) { P.getElement(v, tmp); const w = mulM(M, tmp); bodyTri.push(w[0], w[1], w[2]); } }
    const m = /^wheel_(fl|fr|rl|rr)$/.exec(node.getName());
    if (m) { const ex = node.getExtras(); wheels.push({ id: m[1], x: r4((b.mn[0] + b.mx[0]) / 2), y: r4(ex.radius), z: r4((b.mn[2] + b.mx[2]) / 2), r: r4(ex.radius), w: r4(b.mx[0] - b.mn[0]) }) }
  }
  wheels.sort((a, b) => WHEEL_IDS.indexOf(a.id) - WHEEL_IDS.indexOf(b.id))
  const wb = (wheels[0].z + wheels[1].z) / 2 - (wheels[2].z + wheels[3].z) / 2
  if (process.env.PROFILE) { const hm = heightMap(bodyTri); for (let z = -2.4; z <= 2.4; z += 0.1) console.log(z.toFixed(1), [0, 0.2, 0.35, 0.5, 0.7].map(x => r3(profileAt(hm, x - 0.1, x + 0.1, z))).join(' ')); }
  console.log(`[${cfg.id}] auto anchors (calibration):`, JSON.stringify(cameraAnchors(heightMap(bodyTri), { wb, trackHalf: Math.abs(wheels[0].x), side: 1, height: all.mx[1] })), 'configured eye', cfg.eye, 'hood', cfg.hood);
  return {
    id: cfg.id, file: cfg.file, far: cfg.far, bytes: fs.statSync(file).size, source: cfg.source, identity: cfg.identity,
    length: r3(all.mx[2] - all.mn[2]), width: r3(all.mx[0] - all.mn[0]), height: r3(all.mx[1] - all.mn[1]), wheelbase: r3(wb),
    wheels, materials: { paint: cfg.paint, glass: [], head: cfg.head, tail: cfg.tail, rim: cfg.rim, tyre: [] },
    eye: cfg.eye, hood: cfg.hood, bumper: cfg.bumper, tris, notes: cfg.notes,
  };
}


// ----------------------------------------------------------------------------------------- top-down height map (body silhouette)
const HM = { cell: 0.02, x0: -1.6, z0: -3.6, nx: 160, nz: 360 };
function heightMap(tri) { // tri: flat xyz per triangle corner (final car space)
  const { cell, x0, z0, nx, nz } = HM; const h = new Float32Array(nx * nz).fill(-Infinity);
  const put = (x, y, z) => { const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell); if (i < 0 || j < 0 || i >= nx || j >= nz) return; const k = j * nx + i; if (y > h[k]) h[k] = y; };
  for (let t = 0; t < tri.length; t += 9) {
    const ax = tri[t], ay = tri[t + 1], az = tri[t + 2], bx = tri[t + 3], by = tri[t + 4], bz = tri[t + 5], cx = tri[t + 6], cy = tri[t + 7], cz = tri[t + 8];
    const span = Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - ax, cz - az), Math.hypot(cx - bx, cz - bz));
    const n = Math.min(60, Math.ceil(span / cell));
    if (n <= 1) { put(ax, ay, az); put(bx, by, bz); put(cx, cy, cz); continue; }
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) { const u = i / n, v = j / n, w = 1 - u - v; put(ax * w + bx * u + cx * v, ay * w + by * u + cy * v, az * w + bz * u + cz * v); }
  }
  return h;
}
/** median roof height over x in [xa, xb] at z (one 2 cm row); NaN if empty */
function profileAt(h, xa, xb, z) {
  const { cell, x0, z0, nx, nz } = HM; const j = Math.floor((z - z0) / cell); if (j < 0 || j >= nz) return NaN;
  const vals = []; for (let i = Math.max(0, Math.floor((xa - x0) / cell)); i <= Math.min(nx - 1, Math.floor((xb - x0) / cell)); i++) { const v = h[j * nx + i]; if (v > -Infinity) vals.push(v); }
  if (!vals.length) return NaN; vals.sort((a, b) => a - b); return vals[Math.floor(vals.length / 2)];
}
/** default camera anchors from the body silhouette: eye under the roof behind the windscreen header, hood cam just above the header */
/** top edge of the windscreen: highest point of forward/up-facing glass near the centreline */
function windscreenHeader(tri, wb) {
  const pts = [];
  for (let t = 0; t < tri.length; t += 9) {
    const cx = (tri[t] + tri[t + 3] + tri[t + 6]) / 3, cy = (tri[t + 1] + tri[t + 4] + tri[t + 7]) / 3, cz = (tri[t + 2] + tri[t + 5] + tri[t + 8]) / 3;
    if (Math.abs(cx) > 0.3 || cz < -0.25 * wb) continue;
    const ux = tri[t + 3] - tri[t], uy = tri[t + 4] - tri[t + 1], uz = tri[t + 5] - tri[t + 2], vx = tri[t + 6] - tri[t], vy = tri[t + 7] - tri[t + 1], vz = tri[t + 8] - tri[t + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (!l) continue;
    if (nz / l < 0.3 || ny / l < 0.3) continue; // outward: forward + up
    pts.push([cy, cz]);
  }
  if (pts.length < 4) return null;
  pts.sort((a, b) => b[0] - a[0]);
  const top = pts.slice(0, Math.max(2, Math.ceil(pts.length * 0.03)));
  return { y: top.reduce((s, p) => s + p[0], 0) / top.length, z: top.reduce((s, p) => s + p[1], 0) / top.length };
}
function cameraAnchors(h, { wb, trackHalf, side, height, header }) {
  const ex = side * 0.45 * trackHalf;
  const prof = (xa, xb, z) => profileAt(h, xa, xb, z);
  let roofMax = -Infinity, zRoof = 0;
  for (let z = -0.55 * wb; z <= 0.35 * wb; z += 0.02) { const v = prof(-0.25, 0.25, z); if (v > roofMax) { roofMax = v; zRoof = z; } }
  let zTop = zRoof;
  for (let z = zRoof; z <= 0.45 * wb; z += 0.02) { const v = prof(-0.25, 0.25, z); if (v >= roofMax - 0.03) zTop = z; else if (v < roofMax - 0.12) break; }
  if (header) zTop = header.z;
  const ez = zTop - (header ? 0.75 : 0.58);
  let above = -Infinity; for (let z = ez - 0.16; z <= ez + 0.16; z += 0.02) { const v = prof(ex - 0.1, ex + 0.1, z); if (v > above) above = v; }
  if (!Number.isFinite(above) || above < roofMax - 0.25) above = roofMax;
  const eye = [ex, header ? Math.min(header.y - 0.05, above - 0.08) : above - 0.11, ez];
  const hy = prof(-0.2, 0.2, zTop);
  const hood = [0, (Number.isFinite(hy) ? hy : roofMax) + 0.03, zTop];
  return { eye: eye.map(r3), hood: hood.map(r3), roofMax: r3(roofMax), zRoof: r3(zRoof), zTop: r3(zTop), header: header && [r3(header.y), r3(header.z)] };
}

// ----------------------------------------------------------------------------------------- math utils
function mulM(m, v) { return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]]; }
function det3(m) { return m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]); }
function normalFn(m) {
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, D = -(b * i - c * h), E = a * i - c * g, F = -(a * h - b * g), G = b * f - c * e, H = -(a * f - c * d), I = a * e - b * d;
  return (n) => { const x = A * n[0] + B * n[1] + C * n[2], y = D * n[0] + E * n[1] + F * n[2], z = G * n[0] + H * n[1] + I * n[2]; const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
}
function box() { return { mn: [Infinity, Infinity, Infinity], mx: [-Infinity, -Infinity, -Infinity] }; }
function grow(b, p) { for (let i = 0; i < 3; i++) { if (p[i] < b.mn[i]) b.mn[i] = p[i]; if (p[i] > b.mx[i]) b.mx[i] = p[i]; } }
function growXYZ(b, x, y, z) { if (x < b.mn[0]) b.mn[0] = x; if (x > b.mx[0]) b.mx[0] = x; if (y < b.mn[1]) b.mn[1] = y; if (y > b.mx[1]) b.mx[1] = y; if (z < b.mn[2]) b.mn[2] = z; if (z > b.mx[2]) b.mx[2] = z; }
const nameMatch = (name, list) => !!list && list.some(p => p instanceof RegExp ? p.test(name) : p === name);

// ===================================================================================================== main
async function processCar(cfg) {
  const log = (...a) => console.log(`[${cfg.id}]`, ...a);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const srcPath = fileURLToPath(new URL(cfg.src, SRC_DIR));
  const doc = await io.read(srcPath);
  const root = doc.getRoot();
  const scene = root.getDefaultScene() || root.listScenes()[0];

  // ---------------------------------------------------------------- 1. bake every triangle primitive to world space
  const pieces = [];
  const dropNodeRx = cfg.dropNodes || [];
  let skipped = 0;
  scene.traverse((node) => {
    const mesh = node.getMesh(); if (!mesh) return;
    const nm = node.getName() + '|' + mesh.getName();
    if (dropNodeRx.some(r => r.test(nm))) { skipped++; return; }
    const M = node.getWorldMatrix(); const flip = det3(M) < 0; const NM = normalFn(M);
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) { skipped++; continue; }
      const mat = prim.getMaterial();
      const mname = mat ? mat.getName() : '(none)';
      if (nameMatch(mname, cfg.dropMats)) { skipped++; continue; }
      if (mat && mat.getAlphaMode() === 'BLEND' && mat.getBaseColorFactor()[3] < 0.02) { skipped++; continue; } // invisible helpers
      const P = prim.getAttribute('POSITION'); if (!P) continue;
      const N = prim.getAttribute('NORMAL'), T0 = prim.getAttribute('TEXCOORD_0'), T1 = prim.getAttribute('TEXCOORD_1'), C0 = prim.getAttribute('COLOR_0');
      const n = P.getCount();
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
      const uv0 = T0 ? new Float32Array(n * 2) : null, uv1 = T1 ? new Float32Array(n * 2) : null, col = C0 ? new Float32Array(n * 4) : null;
      const tmp = [0, 0, 0, 0];
      for (let v = 0; v < n; v++) {
        P.getElement(v, tmp); const w = mulM(M, tmp); pos[3 * v] = w[0]; pos[3 * v + 1] = w[1]; pos[3 * v + 2] = w[2];
        if (N) { N.getElement(v, tmp); const nn = NM(tmp); nor[3 * v] = nn[0]; nor[3 * v + 1] = nn[1]; nor[3 * v + 2] = nn[2]; } else nor[3 * v + 1] = 1;
        if (T0) { T0.getElement(v, tmp); uv0[2 * v] = tmp[0]; uv0[2 * v + 1] = tmp[1]; }
        if (T1) { T1.getElement(v, tmp); uv1[2 * v] = tmp[0]; uv1[2 * v + 1] = tmp[1]; }
        if (C0) { tmp[3] = 1; C0.getElement(v, tmp); col[4 * v] = tmp[0]; col[4 * v + 1] = tmp[1]; col[4 * v + 2] = tmp[2]; col[4 * v + 3] = C0.getElementSize() === 4 ? tmp[3] : 1; }
      }
      const I = prim.getIndices();
      const idx = I ? Uint32Array.from(I.getArray()) : Uint32Array.from({ length: n }, (_, i) => i);
      if (flip) for (let t = 0; t < idx.length; t += 3) { const a = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = a; }
      pieces.push({ mat, mname, node: node.getName(), pos, nor, uv0, uv1, col, idx });
    }
  });
  const srcTris = pieces.reduce((a, p) => a + p.idx.length / 3, 0);
  log(`source: ${pieces.length} primitives, ${srcTris} tris, skipped ${skipped}`);

  // ---------------------------------------------------------------- 2. orient: nose -> +Z (rotation about Y only; no mirroring)
  const fwd = cfg.forward || '+z';
  const rot = { '+z': [1, 0, 0, 1], '-z': [-1, 0, 0, -1], '+x': [0, -1, 1, 0], '-x': [0, 1, -1, 0] }[fwd]; // x' = a x + b z ; z' = c x + d z
  if (!rot) throw new Error('bad forward ' + fwd);
  for (const p of pieces) for (const arr of [p.pos, p.nor]) for (let i = 0; i < arr.length; i += 3) { const x = arr[i], z = arr[i + 2]; arr[i] = rot[0] * x + rot[1] * z; arr[i + 2] = rot[2] * x + rot[3] * z; }
  const all = box();
  for (const p of pieces) for (let i = 0; i < p.pos.length; i += 3) growXYZ(all, p.pos[i], p.pos[i + 1], p.pos[i + 2]);
  const ext = [all.mx[0] - all.mn[0], all.mx[1] - all.mn[1], all.mx[2] - all.mn[2]];
  const Lz = ext[2];
  log('oriented bbox', all.mn.map(r4), all.mx.map(r4));

  // ---------------------------------------------------------------- 3. connected components (index connectivity + coincident positions)
  const q = Lz * 2e-5;
  const comps = []; // {piece, mn, mx, n}
  for (const p of pieces) {
    const n = p.pos.length / 3;
    const parent = new Int32Array(n); for (let i = 0; i < n; i++) parent[i] = i;
    const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    const unite = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
    for (let t = 0; t < p.idx.length; t += 3) { unite(p.idx[t], p.idx[t + 1]); unite(p.idx[t], p.idx[t + 2]); }
    const map = new Map();
    for (let i = 0; i < n; i++) { const k = Math.round(p.pos[3 * i] / q) + ',' + Math.round(p.pos[3 * i + 1] / q) + ',' + Math.round(p.pos[3 * i + 2] / q); const j = map.get(k); if (j === undefined) map.set(k, i); else unite(i, j); }
    const used = new Uint8Array(n); for (let t = 0; t < p.idx.length; t++) used[p.idx[t]] = 1;
    const label = new Int32Array(n).fill(-1); const ids = new Map();
    for (let i = 0; i < n; i++) {
      if (!used[i]) continue;
      const r = find(i); let l = ids.get(r);
      if (l === undefined) { l = comps.length; ids.set(r, l); comps.push({ piece: p, mname: p.mname, b: box(), n: 0, tris: 0, group: 'body' }); }
      label[i] = l; const c = comps[l]; c.n++; growXYZ(c.b, p.pos[3 * i], p.pos[3 * i + 1], p.pos[3 * i + 2]);
    }
    for (let t = 0; t < p.idx.length; t += 3) comps[label[p.idx[t]]].tris++;
    p.label = label;
  }
  log('components', comps.length);
  if (process.env.COMP_DEBUG) { const [zx, zz, rad] = process.env.COMP_DEBUG.split(',').map(Number); for (const c of comps) { const cx = (c.b.mn[0] + c.b.mx[0]) / 2, cz = (c.b.mn[2] + c.b.mx[2]) / 2; if (Math.abs(cx - zx) < rad && Math.abs(cz - zz) < rad && c.tris > 30) log('  comp', c.mname.slice(-34), 'x', c.b.mn[0].toFixed(6), c.b.mx[0].toFixed(6), 'y', c.b.mn[1].toFixed(6), c.b.mx[1].toFixed(6), 'z', c.b.mn[2].toFixed(6), c.b.mx[2].toFixed(6), 'tris', c.tris); } }

  // ---------------------------------------------------------------- 4. wheels (oriented, unscaled space)
  const xMid = (all.mn[0] + all.mx[0]) / 2, zMid = (all.mn[2] + all.mx[2]) / 2;
  let wheels;
  if (cfg.wheelsSrc) wheels = cfg.wheelsSrc.map(w => ({ ...w }));
  else {
    const cands0 = [];
    for (const c of comps) {
      const dx = c.b.mx[0] - c.b.mn[0], dy = c.b.mx[1] - c.b.mn[1], dz = c.b.mx[2] - c.b.mn[2];
      if (dy < 0.05 * Lz || dy > (cfg.bike ? 0.4 : 0.3) * Lz) continue;
      if (Math.abs(dy - dz) / Math.max(dy, dz) > 0.12) continue;
      if (dx > 0.9 * dy) continue;
      if (c.b.mn[1] > all.mn[1] + 0.08 * Lz) continue;
      if (c.n < 24) continue;
      // thin = a flat ring (sidewall): never picks a wheel by itself, but is added to a concentric one below
      cands0.push({ c, cx: (c.b.mn[0] + c.b.mx[0]) / 2, cy: (c.b.mn[1] + c.b.mx[1]) / 2, cz: (c.b.mn[2] + c.b.mx[2]) / 2, d: Math.max(dy, dz), out: 0, n: 0, bins: 0, thin: dx < 0.06 * dy });
    }
    // roundness: vertices must stay inside the inscribed circle (no box corners) and the outer ring must go all the way round
    const byComp = new Map(cands0.map(k => [k.c, k]));
    for (const p of pieces) {
      if (!cands0.some(k => k.c.piece === p)) continue;
      for (let v = 0, i = 0; v < p.label.length; v++, i += 3) {
        const l = p.label[v]; if (l < 0) continue;
        const k = byComp.get(comps[l]); if (!k) continue;
        const R = k.d / 2, rr = Math.hypot(p.pos[i + 1] - k.cy, p.pos[i + 2] - k.cz);
        k.n++;
        if (rr > 1.1 * R) k.out++;
        else if (rr > 0.8 * R) k.bins |= 1 << Math.min(23, Math.floor((Math.atan2(p.pos[i + 1] - k.cy, p.pos[i + 2] - k.cz) + Math.PI) / (2 * Math.PI) * 24));
      }
    }
    const pc = (x) => { let n = 0; while (x) { n += x & 1; x >>>= 1; } return n; };
    const round = cands0.filter(k => k.out <= 0.02 * k.n && pc(k.bins) >= 20);
    const rings = round.filter(k => k.thin);
    let cands = round.filter(k => !k.thin);
    if (process.env.WHEEL_DEBUG) for (const k of cands0) log('  cand', k.c.mname, 'c', r4(k.cx), r4(k.cy), r4(k.cz), 'd', r4(k.d), 'mnY', r4(k.c.b.mn[1]), 'out', k.out, '/', k.n, 'bins', pc(k.bins));
    const lowest = Math.min(...cands.map(k => k.c.b.mn[1]));
    cands = cands.filter(k => k.c.b.mn[1] <= lowest + 0.015 * Lz);
    log('wheel candidates', cands0.length, '->', cands.length);
    const corners = {};
    const centreTol = 0.12 * ext[0];
    for (const k of cands) {
      const side = cfg.bike || cfg.trike && Math.abs(k.cx - xMid) < centreTol ? 'c' : k.cx > xMid ? 'l' : 'r';
      const end = k.cz > zMid ? 'f' : 'r';
      const key = end + side;
      if (!corners[key] || k.d > corners[key].d) corners[key] = k;
    }
    wheels = [];
    for (const [key, best] of Object.entries(corners)) {
      // union of all candidates concentric with the best one (tyre split into tread/sidewall etc.)
      const b = box();
      for (const k of cands) if (Math.hypot(k.cy - best.cy, k.cz - best.cz) < 0.08 * best.d && Math.abs(k.cx - best.cx) < 0.6 * best.d && k.d > 0.85 * best.d) { grow(b, k.c.b.mn); grow(b, k.c.b.mx); }
      // tyre sidewalls exported as their own flat rings: same axis, a little larger than the rim
      let ringN = 0;
      for (const k of rings) if (Math.hypot(k.cy - best.cy, k.cz - best.cz) < 0.08 * best.d && Math.abs(k.cx - best.cx) < 0.6 * best.d && k.d > 0.85 * best.d && k.d < 1.5 * best.d) { grow(b, k.c.b.mn); grow(b, k.c.b.mx); ringN++; }
      if (ringN) log(`  wheel ${key}: +${ringN} sidewall ring(s), d ${r4(best.d)} -> ${r4(Math.max(b.mx[1] - b.mn[1], b.mx[2] - b.mn[2]))}`);
      const id = key === 'fc' ? 'fl' : key === 'rc' ? 'rl' : key;
      wheels.push({ id, x: (b.mn[0] + b.mx[0]) / 2, y: (b.mn[1] + b.mx[1]) / 2, z: (b.mn[2] + b.mx[2]) / 2, r: Math.max(b.mx[1] - b.mn[1], b.mx[2] - b.mn[2]) / 2, w: b.mx[0] - b.mn[0], mat: best.c.mname });
    }
  }
  wheels.sort((a, b) => WHEEL_IDS.indexOf(a.id) - WHEEL_IDS.indexOf(b.id));
  log('wheels (src):', wheels.map(w => `${w.id} c=(${r4(w.x)},${r4(w.y)},${r4(w.z)}) r=${r4(w.r)} w=${r4(w.w)} ${w.mat || ''}`).join(' | '));
  const front = wheels.filter(w => w.id[0] === 'f'), rear = wheels.filter(w => w.id[0] === 'r');
  if (!front.length || !rear.length || wheels.length < (cfg.bike ? 2 : cfg.trike ? 3 : 4)) throw new Error('wheel detection failed: ' + wheels.map(w => w.id).join(','));
  const avg = (a, k) => a.reduce((s, w) => s + w[k], 0) / a.length;

  // ---------------------------------------------------------------- 5. level tyre contact, scale to wheelbase, centre
  const zF0 = avg(front, 'z'), zR0 = avg(rear, 'z');
  const yF0 = front.reduce((s, w) => s + w.y - w.r, 0) / front.length, yR0 = rear.reduce((s, w) => s + w.y - w.r, 0) / rear.length;
  let pitch = Math.atan2(yF0 - yR0, zF0 - zR0);
  if (cfg.level === false || Math.abs(pitch) < 0.002) pitch = 0;
  const cpi = Math.cos(pitch), spi = Math.sin(pitch);
  // rotate about X by -pitch: y' = y cos + ... (lifts the lower end so both contact lines share a plane)
  const rotX = (y, z) => [y * cpi - z * spi, y * spi + z * cpi];
  for (const w of wheels) { const [y, z] = rotX(w.y, w.z); w.y = y; w.z = z; }
  const S = cfg.wheelbase / (avg(front, 'z') - avg(rear, 'z'));
  const pairsX = rear.length === 2 ? avg(rear, 'x') : avg(wheels, 'x');
  const T = [pairsX, Math.min(...wheels.map(w => w.y - w.r)), (avg(front, 'z') + avg(rear, 'z')) / 2];
  for (const w of wheels) { w.x = (w.x - T[0]) * S; w.y = (w.y - T[1]) * S; w.z = (w.z - T[2]) * S; w.r *= S; w.w *= S; }
  if (cfg.trike) for (const w of front) w.x = 0;
  if (cfg.bike) for (const w of wheels) w.x = 0;
  // ground every wheel exactly (radius = centre height) — per axle
  for (const w of wheels) w.y = w.r;
  for (const p of pieces) {
    const P = p.pos, N = p.nor;
    for (let i = 0; i < P.length; i += 3) {
      let y = P[i + 1], z = P[i + 2];
      if (pitch) { [y, z] = rotX(y, z); const [ny, nz] = rotX(N[i + 1], N[i + 2]); N[i + 1] = ny; N[i + 2] = nz; }
      P[i] = (P[i] - T[0]) * S; P[i + 1] = (y - T[1]) * S; P[i + 2] = (z - T[2]) * S;
    }
  }
  log(`scale ${S.toFixed(5)} pitch ${(pitch * 180 / Math.PI).toFixed(3)}°`);
  log('wheels:', wheels.map(w => `${w.id} (${r3(w.x)},${r3(w.y)},${r3(w.z)}) r=${r3(w.r)} w=${r3(w.w)}`).join(' | '));
  const wb = cfg.wheelbase, trackHalf = Math.max(...wheels.map(w => Math.abs(w.x))) || 0.8;

  // ---------------------------------------------------------------- 6. classify components (final space)
  const nW = wheels.length;
  const BINS = 24;
  const dropBoxes = cfg.dropBoxes || [];
  const dropped = new Map();
  for (const c of comps) { c.inside = new Int32Array(nW); c.bins = new Int32Array(nW); c.rmax = new Float32Array(nW); c.b = box(); c.sum = [0, 0, 0]; }
  for (const p of pieces) {
    const P = p.pos;
    for (let i = 0, v = 0; i < P.length; i += 3, v++) {
      const l = p.label[v]; if (l < 0) continue;
      const c = comps[l]; const x = P[i], y = P[i + 1], z = P[i + 2];
      growXYZ(c.b, x, y, z); c.sum[0] += x; c.sum[1] += y; c.sum[2] += z;
      for (let k = 0; k < nW; k++) {
        const w = wheels[k]; const dy = y - w.y, dz = z - w.z; const rad = Math.hypot(dy, dz);
        if (rad <= w.r * 1.06 && Math.abs(x - w.x) <= w.w / 2 + 0.35 * w.r) {
          c.inside[k]++;
          if (rad > c.rmax[k]) c.rmax[k] = rad;
          if (rad > 0.25 * w.r) c.bins[k] |= 1 << Math.min(BINS - 1, Math.floor((Math.atan2(dy, dz) + Math.PI) / (2 * Math.PI) * BINS));
        }
      }
    }
  }
  const popcount = (x) => { let n = 0; while (x) { n += x & 1; x >>>= 1; } return n; };
  const deferred = new Map(); // wheel|mat -> {comps, b}
  const groundY = 0;
  for (const c of comps) {
    const cx = c.sum[0] / c.n, cy = c.sum[1] / c.n, cz = c.sum[2] / c.n;
    const dx = c.b.mx[0] - c.b.mn[0], dy = c.b.mx[1] - c.b.mn[1], dz = c.b.mx[2] - c.b.mn[2];
    let why = '';
    if (c.b.mx[1] < groundY + 0.012 && dy < 0.01 && (dx > 0.4 || dz > 0.4)) why = 'ground plane';
    else if (Math.abs(cx) > trackHalf + 0.25 * wb + 0.3 || cz > wb * 0.5 + 0.62 * wb + 0.4 || cz < -wb * 0.5 - 0.62 * wb - 0.4 || cy > 1.25 * wb || c.b.mn[1] < -0.15) why = 'outside car';
    else if (dropBoxes.some(([mn, mx]) => cx >= mn[0] && cx <= mx[0] && cy >= mn[1] && cy <= mx[1] && cz >= mn[2] && cz <= mx[2])) why = 'dropBox';
    if (why) { c.group = 'drop'; const k = why + ' · ' + c.mname; const d = dropped.get(k) || { n: 0, tris: 0, b: box() }; d.n++; d.tris += c.tris; grow(d.b, c.b.mn); grow(d.b, c.b.mx); dropped.set(k, d); continue; }
    if (nameMatch(c.mname, cfg.paint) && !nameMatch(c.mname, cfg.rim)) continue; // body paint never rides on a wheel
    if (nameMatch(c.mname, cfg.bodyMats)) continue;
    let k = -1;
    for (let j = 0; j < nW; j++) if (c.inside[j] >= 0.9 * c.n) { k = j; break; }
    if (k < 0) continue;
    const w = wheels[k];
    if (nameMatch(c.mname, cfg.hubMats)) { c.group = 'hub_' + w.id; continue; }
    if (nameMatch(c.mname, cfg.spinMats)) { c.group = 'wheel_' + w.id; continue; }
    if (popcount(c.bins[k]) >= BINS * 0.75) { c.group = 'wheel_' + w.id; continue; }
    const key = k + '|' + c.mname;
    const d = deferred.get(key) || { comps: [], b: box(), bins: 0 }; d.comps.push(c); grow(d.b, c.b.mn); grow(d.b, c.b.mx); d.bins |= c.bins[k]; deferred.set(key, d);
  }
  for (const [key, d] of deferred) {
    const w = wheels[+key.split('|')[0]];
    const off = Math.hypot((d.b.mn[1] + d.b.mx[1]) / 2 - w.y, (d.b.mn[2] + d.b.mx[2]) / 2 - w.z) / w.r;
    const spin = off < 0.2 && popcount(d.bins) >= BINS * 0.4;
    for (const c of d.comps) c.group = (spin ? 'wheel_' : 'hub_') + w.id;
  }
  for (const [k, d] of dropped) log(`  drop ${k}: ${d.n} comps ${d.tris} tris bbox ${d.b.mn.map(r3)}..${d.b.mx.map(r3)}`);
  const groupTris = {};
  for (const c of comps) groupTris[c.group] = (groupTris[c.group] || 0) + c.tris;
  // bikes: the steering assembly (fork, triple clamps, bars, levers, front fender) leaves the body and turns
  // about the head axis in the game, together with the front wheel and its hub parts
  const steer = cfg.steer;
  if (steer) {
    let n = 0, tris = 0;
    const inBox = (x, y, z, list) => (list || []).some(([mn, mx]) => x >= mn[0] && x <= mx[0] && y >= mn[1] && y <= mx[1] && z >= mn[2] && z <= mx[2]);
    // near: parts whose centre lies within this distance of the head axis (side view), from the axle up to
    // 'over' metres past its upper point (the bars sit above the top clamp)
    const [[ay0, az0], [ay1, az1]] = steer.axis, aL = Math.hypot(ay1 - ay0, az1 - az0), uy = (ay1 - ay0) / aL, uz = (az1 - az0) / aL;
    const nearAxis = (cy, cz) => { if (!steer.near) return false; const t = (cy - ay0) * uy + (cz - az0) * uz; if (t < 0 || t > aL + (steer.over ?? 0.15)) return false; return Math.hypot(cy - ay0 - uy * t, cz - az0 - uz * t) <= steer.near; };
    // hug: every vertex of a near part must also lie within this distance of the axis (side view), so a
    // fairing or headlight shell whose centre happens to sit on the axis stays on the frame
    const far = new Float32Array(comps.length);
    if (steer.hug) for (const p of pieces) {
      for (let i = 0; i < p.label.length; i++) {
        const l = p.label[i]; if (l < 0) continue;
        const y = p.pos[3 * i + 1], z = p.pos[3 * i + 2], t = Math.max(0, Math.min(aL + (steer.over ?? 0.15), (y - ay0) * uy + (z - az0) * uz));
        const d = Math.hypot(y - ay0 - uy * t, z - az0 - uz * t); if (d > far[l]) far[l] = d;
      }
    }
    for (let ci = 0; ci < comps.length; ci++) {
      const c = comps[ci];
      if (c.group !== 'body' || nameMatch(c.mname, steer.notMats)) continue;
      const cx = c.sum[0] / c.n, cy = c.sum[1] / c.n, cz = c.sum[2] / c.n;
      if (inBox(cx, cy, cz, steer.notBoxes)) continue;
      if (inBox(cx, cy, cz, steer.boxes) || nearAxis(cy, cz) && !(steer.hug && far[ci] > steer.hug) || nameMatch(c.mname, steer.mats) && cz > 0) {
        c.group = 'steer'; n++; tris += c.tris; groupTris.body -= c.tris; groupTris.steer = (groupTris.steer || 0) + c.tris;
        if (process.env.STEER_DEBUG && c.tris > +process.env.STEER_DEBUG) log('  steer comp', c.mname.slice(-30), c.tris, 'tris, centre', [cx, cy, cz].map(r3).join(','), 'far', r3(far[ci]), 'box', c.b.mn.map(r3).join(','), '..', c.b.mx.map(r3).join(','));
      } else if (process.env.STEER_DEBUG && c.tris > +process.env.STEER_DEBUG && cy > ay1 - 0.1 && cz > 0.1 && cz < az0) log('  on the frame', c.mname.slice(-30), c.tris, 'tris, centre', [cx, cy, cz].map(r3).join(','));
    }
    log('steer', n, 'comps', tris, 'tris');
  }
  log('group tris', JSON.stringify(groupTris));
  const hubMatsLog = {};
  for (const c of comps) if (c.group.startsWith('hub_') || c.group.startsWith('wheel_')) { const k = c.group.slice(0, 3) + ':' + c.mname; hubMatsLog[k] = (hubMatsLog[k] || 0) + c.tris; }
  log('wheel/hub mats', JSON.stringify(hubMatsLog));

  // ---------------------------------------------------------------- 7. material split (front/rear halves)
  const splitMats = new Map();
  for (const name of cfg.split || []) {
    const m = root.listMaterials().find(mm => mm.getName() === name); if (!m) { log('split: no material', name); continue; }
    const f = m.clone().setName(name + '#front'), r = m.clone().setName(name + '#rear');
    splitMats.set(m, [f, r]);
  }

  // rimSplit: a material shared by rim and tyre (or by rim and bodywork). Its spinning parts that stay inside
  // 90 % of the tyre radius become '<name>#rim', so the game can recolour the rims alone.
  const rimMats = new Map();
  for (const name of cfg.rimSplit || []) {
    const m = root.listMaterials().find(mm => mm.getName() === name); if (!m) { log('rimSplit: no material', name); continue; }
    rimMats.set(m, m.clone().setName(name + '#rim'));
  }
  const wheelIdx = Object.fromEntries(wheels.map((w, i) => [w.id, i]));
  let rimTris = 0;

  // ---------------------------------------------------------------- 8. buckets per (group, material)
  const buckets = new Map();
  const usesUV1 = (m) => !!m && [m.getBaseColorTextureInfo(), m.getNormalTextureInfo(), m.getMetallicRoughnessTextureInfo(), m.getEmissiveTextureInfo(), m.getOcclusionTextureInfo()].some(t => t && t.getTexCoord() === 1);
  const colMats = new Set(pieces.filter(p => p.col).map(p => p.mat));
  const wheelById = Object.fromEntries(wheels.map(w => [w.id, w]));
  const matIndex = new Map(root.listMaterials().map((m, i) => [m, i]));
  for (const p of pieces) {
    const vm = new Map();
    const P = p.pos, idx = p.idx;
    for (let t = 0; t < idx.length; t += 3) {
      const c = comps[p.label[idx[t]]];
      if (c.group === 'drop') continue;
      let mat = p.mat;
      const sm = splitMats.get(mat);
      if (sm) {
        const ctr = [0, 1, 2].map(k => (P[3 * idx[t] + k] + P[3 * idx[t + 1] + k] + P[3 * idx[t + 2] + k]) / 3), half = ctr[2] >= 0 ? 0 : 1;
        // splitBoxes: only the lamps of a whole-vehicle atlas light up; the rest keeps the plain material
        const boxes = cfg.splitBoxes?.[mat.getName()]?.[half ? 'rear' : 'front'];
        if (!boxes || boxes.some(([mn, mx]) => ctr.every((v, k) => v >= mn[k] && v <= mx[k]))) mat = sm[half];
      }
      const rm = rimMats.get(mat);
      if (rm && c.group.startsWith('wheel_')) { const k = wheelIdx[c.group.slice(-2)]; if (c.rmax[k] <= 0.9 * wheels[k].r) { mat = rm; rimTris++; } }
      const key = c.group + '|' + (mat ? matIndex.get(mat) : -1);
      let B = buckets.get(key);
      if (!B) { B = { group: c.group, mat, pos: [], nor: [], uv0: [], uv1: usesUV1(mat) ? [] : null, col: colMats.has(p.mat) ? [] : null }; buckets.set(key, B); }
      let local = vm.get(key); if (!local) { local = new Map(); vm.set(key, local); }
      const off = c.group === 'body' || c.group === 'steer' ? null : wheelById[c.group.slice(-2)];
      for (let j = 0; j < 3; j++) {
        const vi = idx[t + j];
        let ni = local.get(vi);
        if (ni === undefined) {
          ni = B.pos.length / 3; local.set(vi, ni);
          if (off) B.pos.push(P[3 * vi] - off.x, P[3 * vi + 1] - off.y, P[3 * vi + 2] - off.z); else B.pos.push(P[3 * vi], P[3 * vi + 1], P[3 * vi + 2]);
          B.nor.push(p.nor[3 * vi], p.nor[3 * vi + 1], p.nor[3 * vi + 2]);
          if (p.uv0) B.uv0.push(p.uv0[2 * vi], p.uv0[2 * vi + 1]); else B.uv0.push(0, 0);
          if (B.uv1) { if (p.uv1) B.uv1.push(p.uv1[2 * vi], p.uv1[2 * vi + 1]); else B.uv1.push(0, 0); }
          if (B.col) { if (p.col) B.col.push(p.col[4 * vi], p.col[4 * vi + 1], p.col[4 * vi + 2], p.col[4 * vi + 3]); else B.col.push(1, 1, 1, 1); }
        }
        (B.idx ||= []).push(ni);
      }
    }
  }
  for (const B of buckets.values()) { B.pos = new Float32Array(B.pos); B.idx = new Uint32Array(B.idx || []); }
  let total = [...buckets.values()].reduce((a, B) => a + B.idx.length / 3, 0);
  log('kept tris', total);
  if (rimMats.size) log('rimSplit:', rimTris, 'rim tris ->', [...rimMats.values()].map(m => m.getName()).join(', '));

  // ---------------------------------------------------------------- 8b. weld "triangle soup" exports
  // some models ship every triangle with its own three vertices: 3x the data, and the simplifier treats every
  // vertex as a locked non-manifold seam so it cannot remove anything. Merge vertices that are identical.
  {
    let before = 0, after = 0;
    for (const B of buckets.values()) {
      if (B.pos.length / 3 < 2.5 * (B.idx.length / 3) || B.idx.length < 300) continue;
      before += B.pos.length / 3; weld(B); after += B.pos.length / 3;
    }
    if (before) { total = [...buckets.values()].reduce((a, B) => a + B.idx.length / 3, 0); log(`weld: ${before} -> ${after} vertices, ${total} tris`); }
  }

  // ---------------------------------------------------------------- 9. simplify to budget (absolute error in metres)
  const budget = cfg.maxTris || 300000;
  if (process.env.WELD_DEBUG) for (const [k, B] of buckets) {
    if (B.idx.length < 30000) continue;
    const nv = B.pos.length / 3, up = new Set(), un = new Set();
    for (let i = 0; i < nv; i++) { const a = Math.round(B.pos[3 * i] * 1e4) + ',' + Math.round(B.pos[3 * i + 1] * 1e4) + ',' + Math.round(B.pos[3 * i + 2] * 1e4); up.add(a); un.add(a + '|' + Math.round(B.nor[3 * i] * 50) + ',' + Math.round(B.nor[3 * i + 1] * 50) + ',' + Math.round(B.nor[3 * i + 2] * 50) + '|' + Math.round(B.uv0[2 * i] * 2048) + ',' + Math.round(B.uv0[2 * i + 1] * 2048)); }
    log('  bucket', k, B.mat && B.mat.getName(), 'tris', B.idx.length / 3, 'verts', nv, 'uniquePos', up.size, 'uniquePosNorUv', un.size, 'tex', !!(B.mat && B.mat.getBaseColorTexture()));
  }
  if (total > budget) {
    const orig = new Map([...buckets].map(([k, B]) => [k, B.idx]));
    for (const err of [0.0004, 0.0008, 0.0015, 0.0025, 0.004, 0.006, 0.01]) {
      const ratio = budget / [...orig.values()].reduce((a, i) => a + i.length / 3, 0);
      let sum = 0;
      for (const [k, B] of buckets) {
        const src = orig.get(k);
        if (src.length < 300) { B.idx = src; sum += src.length / 3; continue; }
        const target = Math.max(60, Math.floor(src.length / 3 * ratio) * 3);
        const [res] = MeshoptSimplifier.simplify(src, B.pos, 3, target, err, ['ErrorAbsolute']);
        B.idx = res; sum += res.length / 3;
      }
      total = sum;
      log(`  simplify err ${err} m -> ${total} tris`);
      if (total <= budget * 1.03) break;
    }
  }

  // ---------------------------------------------------------------- 10. new scene
  const buffer = root.listBuffers()[0] || doc.createBuffer();
  const newScene = doc.createScene('Car');
  const carNode = doc.createNode('car'); newScene.addChild(carNode);
  const groupNodes = {};
  const groupNode = (g) => {
    if (groupNodes[g]) return groupNodes[g];
    let nd;
    if (g === 'body' || g === 'steer') { nd = doc.createNode(g); carNode.addChild(nd); groupNodes[g] = { holder: nd, mesh: null }; return groupNodes[g]; }
    const w = wheelById[g.slice(-2)];
    const pivot = doc.createNode(g).setTranslation([w.x, w.y, w.z]).setExtras({ radius: r4(w.r), width: r4(w.w), front: w.id[0] === 'f' });
    carNode.addChild(pivot);
    const geo = doc.createNode(g + '_geo'); pivot.addChild(geo);
    groupNodes[g] = { holder: geo, mesh: null };
    return groupNodes[g];
  };
  const matTris = new Map();
  const matBox = new Map();
  let finalTris = 0;
  const fb = box();
  const farTri = []; // world-space positions for the far LOD
  const bodyTri = [];
  const bodyTriByMat = new Map();
  for (const B of buckets.values()) {
    const keep = compact(B);
    if (!keep) continue;
    const gn = groupNode(B.group);
    if (!gn.mesh) { gn.mesh = doc.createMesh(B.group); gn.holder.setMesh(gn.mesh); }
    const vc = B.pos.length / 3;
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(B.pos).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(B.nor)).setBuffer(buffer))
      .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(B.uv0)).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(vc > 65535 ? B.idx : new Uint16Array(B.idx)).setBuffer(buffer));
    if (B.uv1) prim.setAttribute('TEXCOORD_1', doc.createAccessor().setType('VEC2').setArray(new Float32Array(B.uv1)).setBuffer(buffer));
    if (B.col) prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setArray(new Float32Array(B.col)).setBuffer(buffer));
    if (B.mat) prim.setMaterial(B.mat);
    gn.mesh.addPrimitive(prim);
    const tris = B.idx.length / 3; finalTris += tris;
    const mn = B.mat ? B.mat.getName() : '';
    matTris.set(mn, (matTris.get(mn) || 0) + tris);
    const mb = matBox.get(B.group + ' ' + mn) || box(); matBox.set(B.group + ' ' + mn, mb);
    const off = B.group === 'body' || B.group === 'steer' ? [0, 0, 0] : (() => { const w = wheelById[B.group.slice(-2)]; return [w.x, w.y, w.z]; })();
    for (let i = 0; i < B.pos.length; i += 3) { growXYZ(fb, B.pos[i] + off[0], B.pos[i + 1] + off[1], B.pos[i + 2] + off[2]); growXYZ(mb, B.pos[i] + off[0], B.pos[i + 1] + off[1], B.pos[i + 2] + off[2]); }
    if (!NO_FAR) for (let t = 0; t < B.idx.length; t++) { const v = B.idx[t]; farTri.push(B.pos[3 * v] + off[0], B.pos[3 * v + 1] + off[1], B.pos[3 * v + 2] + off[2]); }
    if (B.group === 'body') { let arr = bodyTriByMat.get(mn); if (!arr) bodyTriByMat.set(mn, arr = []); for (let t = 0; t < B.idx.length; t++) { const v = B.idx[t]; bodyTri.push(B.pos[3 * v], B.pos[3 * v + 1], B.pos[3 * v + 2]); arr.push(B.pos[3 * v], B.pos[3 * v + 1], B.pos[3 * v + 2]); } }
  }
  for (const s of root.listScenes()) if (s !== newScene) s.dispose();
  root.setDefaultScene(newScene);
  const keepNodes = new Set(); newScene.traverse(n => keepNodes.add(n));
  for (const n of root.listNodes()) if (!keepNodes.has(n)) n.dispose();
  for (const a of root.listAnimations()) a.dispose();
  for (const s of root.listSkins()) s.dispose();
  for (const c of root.listCameras()) c.dispose();
  await doc.transform(prune({ keepAttributes: true }));
  log(`final ${finalTris} tris, bbox ${fb.mn.map(r3)}..${fb.mx.map(r3)}`);
  fs.writeFileSync(path.join(ENTRY_DIR, cfg.id + '.mats.txt'), [...matBox].map(([k, b]) => `${k.padEnd(48)} ${String(matTris.get(k.slice(k.indexOf(' ') + 1))).padStart(7)} tris  ${b.mn.map(r3).join(',')} .. ${b.mx.map(r3).join(',')}`).sort().join('\n') + '\n');

  // ---------------------------------------------------------------- 11. materials
  const allMats = root.listMaterials();
  const texAlpha = new Map();
  const alphaStats = async (tex) => {
    if (texAlpha.has(tex)) return texAlpha.get(tex);
    let res = { has: false, translucent: 0, clear: 0 };
    try {
      const img = sharp(Buffer.from(tex.getImage()));
      const meta = await img.metadata();
      if (meta.hasAlpha) {
        const { data } = await img.resize(256, 256, { fit: 'fill' }).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
        let tl = 0, cl = 0; for (const a of data) { if (a < 250) tl++; if (a < 8) cl++; }
        res = { has: true, translucent: tl / data.length, clear: cl / data.length };
      }
    } catch (e) { log('alpha read failed', tex.getName(), e.message); }
    texAlpha.set(tex, res); return res;
  };
  const fixes = [];
  for (const m of allMats) {
    const name = m.getName();
    const o = cfg.matFix?.[name] || cfg.matFix?.[name.replace(/#(front|rear|rim)$/, '')];
    const tr = m.getExtension('KHR_materials_transmission');
    if (tr && tr.getTransmissionFactor() > 0) {
      const bc = m.getBaseColorFactor().slice();
      const a = bc[3] >= 0.999 ? 0.35 : Math.min(0.45, Math.max(0.25, bc[3]));
      const lum = 0.2126 * bc[0] + 0.7152 * bc[1] + 0.0722 * bc[2];
      if (lum > 0.5 && !/light|lamp|lens|red|orange|amber|indicator/i.test(name)) { bc[0] = bc[1] = bc[2] = 0.06; }
      bc[3] = a; m.setBaseColorFactor(bc).setAlphaMode('BLEND');
      fixes.push(`${name}: transmission glass -> BLEND a=${a}`);
    } else if (m.getAlphaMode() !== 'OPAQUE' && m.getBaseColorFactor()[3] >= 0.99 && !o?.alphaMode) {
      const tex = m.getBaseColorTexture();
      const st = tex ? await alphaStats(tex) : { has: false, translucent: 0, clear: 0 };
      if (!st.has || st.translucent < 0.004) { fixes.push(`${name}: ${m.getAlphaMode()} -> OPAQUE (no alpha used)`); m.setAlphaMode('OPAQUE'); }
      else if (m.getAlphaMode() === 'BLEND' && st.clear > 0.02 && st.translucent - st.clear < 0.25 * st.translucent) { fixes.push(`${name}: BLEND -> MASK (binary alpha ${(st.clear * 100).toFixed(1)}% clear)`); m.setAlphaMode('MASK').setAlphaCutoff(0.5); }
    }
    if (o) {
      if (o.alphaMode) m.setAlphaMode(o.alphaMode);
      if (o.alphaCutoff != null) m.setAlphaCutoff(o.alphaCutoff);
      if (o.opacity != null) { const bc = m.getBaseColorFactor().slice(); bc[3] = o.opacity; m.setBaseColorFactor(bc); }
      if (o.color) { const bc = m.getBaseColorFactor().slice(); bc[0] = o.color[0]; bc[1] = o.color[1]; bc[2] = o.color[2]; m.setBaseColorFactor(bc); }
      if (o.doubleSided != null) m.setDoubleSided(o.doubleSided);
      if (o.metalness != null) m.setMetallicFactor(o.metalness);
      if (o.roughness != null) m.setRoughnessFactor(o.roughness);
      if (o.emissive) m.setEmissiveFactor(o.emissive);
      if (o.noEmissiveMap) m.setEmissiveTexture(null);
      if (o.noMap) m.setBaseColorTexture(null);
      if (o.clearcoat != null) { const cc = m.getExtension('KHR_materials_clearcoat'); if (cc) cc.setClearcoatFactor(o.clearcoat); }
      if (o.noTransmission) m.setExtension('KHR_materials_transmission', null);
      fixes.push(`${name}: override ${JSON.stringify(o)}`);
    }
  }
  for (const f of fixes) log('  mat', f);

  // ---------------------------------------------------------------- 12. textures -> webp, sized by importance
  const listed = (k) => (cfg[k] || []);
  const mainMats = new Set([...listed('paint'), ...listed('mainTexMats')]);
  for (const tex of root.listTextures()) {
    const size = tex.getSize(); if (!size) continue;
    let w = 0, main = false;
    for (const par of tex.listParents()) if (par instanceof Material) { w += matTris.get(par.getName()) || 0; if (mainMats.has(par.getName()) || (cfg.livery && listed('paint').includes(par.getName()))) main = true; }
    const share = w / Math.max(1, finalTris);
    let max = main || share > 0.15 ? 2048 : share > 0.015 ? 1024 : 512;
    if (cfg.texMax) max = Math.min(max, cfg.texMax);
    if (FAST) max = Math.min(max, 256);
    try {
      let pipe = sharp(Buffer.from(tex.getImage()));
      if (Math.max(...size) > max) pipe = pipe.resize(max, max, { fit: 'inside' });
      const webp = await pipe.webp({ quality: FAST ? 60 : 84, effort: FAST ? 0 : 4 }).toBuffer();
      tex.setImage(new Uint8Array(webp)).setMimeType('image/webp');
      const u = tex.getURI(); if (u) tex.setURI(u.replace(/\.(png|jpe?g|webp|tif|tiff|dds)$/i, '') + '.webp');
    } catch (e) { log('texture failed', tex.getName(), e.message); }
  }

  // ---------------------------------------------------------------- 13. compress + write
  await doc.transform(dedup({ keepUniqueNames: true }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: 8 }));
  const outFile = fileURLToPath(new URL(cfg.id + '.glb', OUT_DIR));
  await io.write(outFile, doc);
  const bytes = fs.statSync(outFile).size;

  // ---------------------------------------------------------------- 14. far LOD
  let farTris = 0;
  if (!NO_FAR) farTris = await writeFar(cfg, farTri, log);

  // ---------------------------------------------------------------- 15. manifest entry
  const matNames = allMats.map(m => m.getName()).filter(n => matTris.has(n));
  const auto = (rx, excl) => matNames.filter(n => rx.test(n) && !(excl && excl.test(n)));
  const pick = (k, rx, excl) => cfg[k] ?? auto(rx, excl);
  const glass = pick('glass', RX.glass, /red|orange|light|lamp/i).filter(n => { const m = allMats.find(mm => mm.getName() === n); return m && m.getAlphaMode() === 'BLEND'; });
  const height = fb.mx[1];
  const side = cfg.bike || cfg.trike || cfg.f1 ? 0 : cfg.rhd ? -1 : 1;
  const anchors = cameraAnchors(heightMap(bodyTri), { wb, trackHalf, side, height, header: windscreenHeader(glass.flatMap(n => bodyTriByMat.get(n) || []), wb) });
  log('auto anchors', JSON.stringify(anchors));
  // a ridden bike's driver camera sits behind and above the grips (src/rider.js, from the config's fit)
  const eye = cfg.rider ? (await import('../../src/rider.js')).saddleView(cfg.rider) : cfg.eye || anchors.eye;
  const paint = cfg.paint || auto(RX.paint, RX.notPaint);
  let livery = cfg.livery;
  if (livery == null) { // textured paint with real colour variation can't be recoloured by a tint
    livery = false;
    for (const n of paint) {
      const m = allMats.find(mm => mm.getName() === n); const tex = m?.getBaseColorTexture(); if (!tex) continue;
      try { const st = await sharp(Buffer.from(tex.getImage())).resize(128, 128, { fit: 'fill' }).removeAlpha().stats(); const sd = Math.max(...st.channels.map(c => c.stdev)); log(`paint ${n} texture stdev ${sd.toFixed(1)}`); if (sd > 18) livery = true; } catch { }
    }
  }
  const entry = {
    id: cfg.id, file: cfg.id + '.glb', far: cfg.id + '-far.glb', bytes,
    source: cfg.src.split('/').pop(), identity: cfg.identity || '',
    length: r3(fb.mx[2] - fb.mn[2]), width: r3(fb.mx[0] - fb.mn[0]), height: r3(height), wheelbase: cfg.wheelbase,
    wheels: wheels.map(w => ({ id: w.id, x: r4(w.x), y: r4(w.y), z: r4(w.z), r: r4(w.r), w: r4(w.w) })),
    materials: {
      paint, glass,
      head: pick('head', RX.head), tail: pick('tail', RX.tail),
      rim: pick('rim', RX.rim, /tyre|tire|steer|badge|logo/i), tyre: pick('tyre', RX.tyre),
    },
    ...(livery ? { livery: true } : {}),
    eye, hood: cfg.hood || anchors.hood, bumper: cfg.bumper || [0, 0.45, r3(fb.mx[2] - 0.05)],
    ...(cfg.tailPoints ? { tailPoints: cfg.tailPoints } : {}),
    ...(cfg.bike ? { bike: bikeEntry(cfg, wheels) } : {}),
    tris: finalTris, farTris, notes: cfg.notes || '',
  };
  return entry;
}

/** bike: steering axis (through the head, raked back), lean pivot height and contact-shadow width, final space */
function bikeEntry(cfg, wheels) {
  const out = {};
  if (cfg.steer?.axis) {
    const [[y0, z0], [y1, z1]] = cfg.steer.axis, l = Math.hypot(y1 - y0, z1 - z0);
    out.steer = { p: [0, r4(y1), r4(z1)], axis: [0, r4((y1 - y0) / l), r4((z1 - z0) / l)] };
  }
  // tyre crowns are round: leaning about the crown centre keeps both tyres on the road
  out.crown = r4(cfg.crown ?? Math.max(...wheels.map(w => w.w)) / 2);
  out.shadow = r4(cfg.shadowWidth ?? 0.42);
  if (cfg.rider) out.rider = cfg.rider; // seat (hip joints), left grip, left peg, scale: src/rider.js
  return out;
}

/** drop unused vertices after simplification */
/** merge vertices with the same position (0.05 mm), normal, uv and colour; drops triangles that collapse */
function weld(B) {
  const n = B.pos.length / 3, map = new Map(), remap = new Uint32Array(n);
  const q = (v, s) => Math.round(v * s);
  let m = 0;
  for (let i = 0; i < n; i++) {
    let k = q(B.pos[3 * i], 2e4) + ',' + q(B.pos[3 * i + 1], 2e4) + ',' + q(B.pos[3 * i + 2], 2e4) + '|' + q(B.nor[3 * i], 64) + ',' + q(B.nor[3 * i + 1], 64) + ',' + q(B.nor[3 * i + 2], 64) + '|' + q(B.uv0[2 * i], 4096) + ',' + q(B.uv0[2 * i + 1], 4096);
    if (B.uv1) k += '|' + q(B.uv1[2 * i], 4096) + ',' + q(B.uv1[2 * i + 1], 4096);
    if (B.col) k += '|' + q(B.col[4 * i], 64) + ',' + q(B.col[4 * i + 1], 64) + ',' + q(B.col[4 * i + 2], 64) + ',' + q(B.col[4 * i + 3], 64);
    let j = map.get(k); if (j === undefined) { j = m++; map.set(k, j); }
    remap[i] = j;
  }
  const pick = (arr, c) => { if (!arr) return arr; const out = new Float32Array(m * c); for (let v = n - 1; v >= 0; v--) { const r = remap[v]; for (let j = 0; j < c; j++) out[r * c + j] = arr[v * c + j]; } return out; };
  B.pos = pick(B.pos, 3); B.nor = Array.from(pick(B.nor, 3)); B.uv0 = Array.from(pick(B.uv0, 2)); if (B.uv1) B.uv1 = Array.from(pick(B.uv1, 2)); if (B.col) B.col = Array.from(pick(B.col, 4));
  const idx = [];
  for (let t = 0; t < B.idx.length; t += 3) { const a = remap[B.idx[t]], b = remap[B.idx[t + 1]], c = remap[B.idx[t + 2]]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); }
  B.idx = Uint32Array.from(idx);
}

function compact(B) {
  if (!B.idx.length) return false;
  const n = B.pos.length / 3;
  const remap = new Int32Array(n).fill(-1); let m = 0;
  for (let i = 0; i < B.idx.length; i++) { const v = B.idx[i]; if (remap[v] < 0) remap[v] = m++; }
  if (m === n) { B.idx = Uint32Array.from(B.idx); return true; }
  const pick = (arr, k) => { if (!arr) return arr; const out = new Float32Array(m * k); for (let v = 0; v < n; v++) { const r = remap[v]; if (r >= 0) for (let j = 0; j < k; j++) out[r * k + j] = arr[v * k + j]; } return out; };
  B.pos = pick(B.pos, 3); B.nor = pick(B.nor, 3); B.uv0 = pick(B.uv0, 2); B.uv1 = pick(B.uv1, 2); B.col = pick(B.col, 4);
  B.idx = Uint32Array.from(B.idx, v => remap[v]);
  return true;
}

/** far LOD: weld everything on a 1 cm grid, sloppy-simplify to <= 12k triangles, one material */
async function writeFar(cfg, tri, log) {
  const grid = 0.01;
  const map = new Map(); const pos = []; const idx = [];
  for (let i = 0; i < tri.length; i += 3) {
    const k = Math.round(tri[i] / grid) + ',' + Math.round(tri[i + 1] / grid) + ',' + Math.round(tri[i + 2] / grid);
    let v = map.get(k); if (v === undefined) { v = pos.length / 3; map.set(k, v); pos.push(tri[i], tri[i + 1], tri[i + 2]); }
    idx.push(v);
  }
  // drop degenerate triangles
  const ia = []; for (let t = 0; t < idx.length; t += 3) if (idx[t] !== idx[t + 1] && idx[t] !== idx[t + 2] && idx[t + 1] !== idx[t + 2]) ia.push(idx[t], idx[t + 1], idx[t + 2]);
  const P = new Float32Array(pos);
  let I = new Uint32Array(ia);
  const target = (cfg.farTris || 12000) * 3;
  if (I.length > target) {
    let [res] = MeshoptSimplifier.simplifySloppy(I, P, 3, null, target, 1.0);
    if (res.length < 300) [res] = MeshoptSimplifier.simplify(I, P, 3, target, 0.05, ['ErrorAbsolute']);
    I = res;
  }
  const B = { pos: P, nor: null, uv0: null, uv1: null, col: null, idx: I };
  compact(B);
  // flat-ish normals are fine for a shadow caster; compute smooth normals anyway
  const nor = new Float32Array(B.pos.length);
  for (let t = 0; t < B.idx.length; t += 3) {
    const a = B.idx[t] * 3, b = B.idx[t + 1] * 3, c = B.idx[t + 2] * 3;
    const ux = B.pos[b] - B.pos[a], uy = B.pos[b + 1] - B.pos[a + 1], uz = B.pos[b + 2] - B.pos[a + 2];
    const vx = B.pos[c] - B.pos[a], vy = B.pos[c + 1] - B.pos[a + 1], vz = B.pos[c + 2] - B.pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) { nor[o] += nx; nor[o + 1] += ny; nor[o + 2] += nz; }
  }
  for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
  const { Document } = await import('@gltf-transform/core');
  const doc = new Document();
  const buf = doc.createBuffer();
  const mat = doc.createMaterial('far').setBaseColorFactor([0.3, 0.3, 0.32, 1]).setMetallicFactor(0.3).setRoughnessFactor(0.5).setDoubleSided(true);
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(B.pos).setBuffer(buf))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nor).setBuffer(buf))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(B.pos.length / 3 > 65535 ? B.idx : new Uint16Array(B.idx)).setBuffer(buf))
    .setMaterial(mat);
  const scene = doc.createScene('Car');
  const car = doc.createNode('car'); scene.addChild(car);
  const body = doc.createNode('body').setMesh(doc.createMesh('body').addPrimitive(prim)); car.addChild(body);
  doc.getRoot().setDefaultScene(scene);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 8 }));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  await io.write(fileURLToPath(new URL(cfg.id + '-far.glb', OUT_DIR)), doc);
  log(`far ${B.idx.length / 3} tris`);
  return B.idx.length / 3;
}

await main();
