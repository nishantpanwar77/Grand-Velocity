// The motorcycle rider: vehicles/deadpool_movie_model.glb -> public/models/cars/rider-deadpool.glb
// Scaled to 1.88 m (feet at y = 0, facing +Z), simplified, textures to WebP, and every vertex weighted to
// the skeleton in src/rider.js (JOINTS_0 / WEIGHTS_0; there is no glTF skin: the game bakes the pose on the
// CPU once per bike).   usage: node process-rider.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { prune, dedup, reorder, quantize, flatten, transformMesh, weld, simplify } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REST, BONES, RIDER_FILE } from '../../src/rider.js';

const SRC = fileURLToPath(new URL('../../vehicles/deadpool_movie_model.glb', import.meta.url));
const OUT = fileURLToPath(new URL('../../public/models/cars/' + RIDER_FILE, import.meta.url));
const HEIGHT = 1.88, RATIO = 0.45, TEX = 1024;

await MeshoptDecoder.ready; await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(SRC);
const root = doc.getRoot();
await doc.transform(flatten());
// bake node transforms into the meshes
const meshNodes = root.listNodes().filter(n => n.getMesh());
for (const n of meshNodes) { transformMesh(n.getMesh(), n.getWorldMatrix()); n.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
for (const n of root.listNodes()) if (!n.getMesh() && n.listChildren().length === 0) n.dispose();
// normalise: 1.88 m tall, feet on y = 0, centred on x and z
const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION'), v = [0, 0, 0]; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], v[k]); mx[k] = Math.max(mx[k], v[k]); } } }
const s = HEIGHT / (mx[1] - mn[1]), cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2;
const M = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, -cx * s, -mn[1] * s, -cz * s, 1];
for (const m of root.listMeshes()) transformMesh(m, M);
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: RATIO, error: 0.0008 }));

// ---- weights: nearest bone of the body region, blended with the neighbour bone near each joint
const rest = {};
for (const [k, v] of Object.entries(REST)) { rest[k] = v; if (k.endsWith('L')) rest[k.slice(0, -1) + 'R'] = [-v[0], v[1], v[2]]; }
const bones = BONES.map(([name, a, b, parent], i) => ({ name, a: rest[a], b: rest[b], parent, i }));
const child = bones.map((_, i) => bones.filter(c => c.parent === i));
const seg = (p, bn) => { const d = bn.b.map((v, k) => v - bn.a[k]), L2 = d.reduce((t, v) => t + v * v, 0); let t = d.reduce((u, v, k) => u + v * (p[k] - bn.a[k]), 0) / L2; t = Math.max(0, Math.min(1, t)); const q = bn.a.map((v, k) => v + d[k] * t); return { t, dist: Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) }; };
const pick = (names) => bones.filter(b => names.includes(b.name));
function region(p) {
  const [x, y, z] = p, side = x >= 0 ? 'L' : 'R', ax = Math.abs(x);
  const arm = pick(['upper' + side, 'forearm' + side, 'hand' + side]);
  const nearArm = () => Math.min(...arm.map(b => seg(p, b).dist));
  if (ax > 0.3 && y < 1.62) return arm; // clear of the body in the A-pose, fingertips included
  if (y < 0.86) return pick(['thigh' + side, 'shin' + side, 'foot' + side]);
  // only what hugs an arm bone follows the arm: the thigh holsters sit close to the hands' height
  if (ax > 0.17 && y < 1.62 && nearArm() < 0.09) return arm;
  if (y < 1.04 && ax < 0.3) return pick(['pelvis', 'thighL', 'thighR']);
  if (z < -0.08 && y > 1.0 && ax < 0.3) return pick(['chest', 'pelvis']); // the swords on the back
  if (ax > 0.13 && y > 1.38 && y < 1.62) return pick(['upper' + side, 'chest']);
  return pick(['pelvis', 'chest', 'neck', 'head']);
}
// Near a joint a vertex shares its weight with the neighbouring bone of the chain: TAU is the share of the bone's
// length over which the blend fades from 50/50 at the joint to none. The short neck bends along its whole length.
const TAU = 0.14, TAU_OF = { neck: 0.5, chest: 0.25 };
// the child that continues a bone's chain (starts where it ends): chest -> neck; arms and legs have one child
const next = bones.map(b => { const c = child[b.i].filter(k => k.a === b.b); return c.length === 1 ? c[0] : child[b.i].length === 1 ? child[b.i][0] : null; });
let nv = 0;
for (const m of root.listMeshes()) for (const prim of m.listPrimitives()) {
  const a = prim.getAttribute('POSITION'), n = a.getCount(), J = new Uint8Array(n * 4), W = new Float32Array(n * 4), p = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    a.getElement(i, p);
    let best = null, bd = Infinity, bt = 0;
    for (const bn of region(p)) { const r = seg(p, bn); if (r.dist < bd) { bd = r.dist; best = bn; bt = r.t; } }
    let other = -1, wo = 0;
    const tau = TAU_OF[best.name] ?? TAU;
    if (bt < tau && best.parent >= 0) { other = best.parent; wo = 0.5 * (1 - bt / tau); }
    else if (bt > 1 - tau && next[best.i]) { other = next[best.i].i; wo = 0.5 * (1 - (1 - bt) / tau); }
    J[i * 4] = best.i; W[i * 4] = 1 - wo;
    if (other >= 0 && wo > 0) { J[i * 4 + 1] = other; W[i * 4 + 1] = wo; }
  }
  prim.setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(J).setBuffer(root.listBuffers()[0]));
  prim.setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(W).setBuffer(root.listBuffers()[0]));
  nv += n;
}
// ---- textures
for (const tex of root.listTextures()) {
  const webp = await sharp(Buffer.from(tex.getImage())).resize(TEX, TEX, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82, effort: 4 }).toBuffer();
  tex.setImage(new Uint8Array(webp)).setMimeType('image/webp');
}
for (const mat of root.listMaterials()) mat.setDoubleSided(true);
await doc.transform(prune({ keepAttributes: true }), dedup());
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
doc.createExtension(EXTTextureWebP).setRequired(true);
await doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizeWeight: 8 }));
await io.write(OUT, doc);
const tris = root.listMeshes().reduce((t, m) => t + m.listPrimitives().reduce((u, p) => u + p.getIndices().getCount() / 3, 0), 0);
console.log(`rider: ${tris} tris, ${nv} verts, ${(fs.statSync(OUT).size / 1e6).toFixed(2)} MB -> ${OUT}`);
