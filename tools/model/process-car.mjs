// Bake, split wheels, merge by material, compress textures -> game-ready car GLBs
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, dedup, textureCompress, reorder, quantize, weld, simplify } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [,, inPath, outPath, mode] = process.argv; // mode: 'full' | 'lite'
const LITE = mode === 'lite' || mode === 'far';
const LITE_BODY = +(process.argv[5] || 0.1);
await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(inPath);
const root = doc.getRoot();

// ---- wheel definitions (original model space) ----
const W = [
  { id: 'fl', x: -0.938, y: -0.316, z: -1.242, r: 0.3785, w: 0.326, front: true },
  { id: 'fr', x: 0.938, y: -0.316, z: -1.242, r: 0.3785, w: 0.326, front: true },
  { id: 'rl', x: -0.905, y: -0.260, z: 1.7735, r: 0.3965, w: 0.396, front: false },
  { id: 'rr', x: 0.905, y: -0.260, z: 1.7735, r: 0.3965, w: 0.396, front: false },
];
// NOTE: model faces -Z; its left side (driver's left) is -X. After rot180 our car faces +Z and left is +X.
const S = 2.70 / (1.7735 + 1.242);
const frontBottom = -0.316 - 0.3785, rearBottom = -0.260 - 0.3965;
const pitch = Math.atan2(rearBottom - frontBottom, 1.7735 + 1.242); // rear sits higher -> rotate to level
const zMid = (1.7735 - 1.242) / 2;
function xform(p) { // original world -> game car space
  // level: rotate about X through front-bottom contact so both tire bottoms share a plane
  let [x, y, z] = p; z -= zMid; y -= (frontBottom + rearBottom) / 2;
  const c = Math.cos(pitch), s = Math.sin(pitch);
  // rotation about X axis (y,z)
  const y2 = y * c - z * s, z2 = y * s + z * c; y = y2; z = z2;
  // rot 180 about Y
  x = -x; z = -z;
  return [x * S, y * S, z * S];
}
function xformDir(n) { let [x, y, z] = n; const c = Math.cos(pitch), s = Math.sin(pitch); const y2 = y * c - z * s, z2 = y * s + z * c; return [-x, y2, -z2]; }
// wheel centers in game space
const WG = W.map(w => ({ ...w, c: xform([w.x, w.y, w.z]), rg: w.r * S }));

function mulMat4Vec(m, v, wv = 1) { return [m[0]*v[0]+m[4]*v[1]+m[8]*v[2]+m[12]*wv, m[1]*v[0]+m[5]*v[1]+m[9]*v[2]+m[13]*wv, m[2]*v[0]+m[6]*v[1]+m[10]*v[2]+m[14]*wv]; }
function det3(m) { return m[0]*(m[5]*m[10]-m[6]*m[9]) - m[4]*(m[1]*m[10]-m[2]*m[9]) + m[8]*(m[1]*m[6]-m[2]*m[5]); }
function normalMatrix(m) { // inverse transpose of upper 3x3 (column-major in), returns row-major 3x3 apply fn
  const a=m[0],b=m[4],c=m[8],d=m[1],e=m[5],f=m[9],g=m[2],h=m[6],i=m[10];
  const A=e*i-f*h,B=-(d*i-f*g),C=d*h-e*g,D=-(b*i-c*h),E=a*i-c*g,F=-(a*h-b*g),G=b*f-c*e,H=-(a*f-c*d),I=a*e-b*d;
  const det=a*A+b*B+c*C; // inverse = adj^T/det ; inverse-transpose = cofactor/det
  return (n)=>{ const x=(A*n[0]+B*n[1]+C*n[2])/det, y=(D*n[0]+E*n[1]+F*n[2])/det, z=(G*n[0]+H*n[1]+I*n[2])/det; const l=Math.hypot(x,y,z)||1; return [x/l,y/l,z/l]; };
}

const DROP_MATS = new Set(['Material.008']); // ground decal plane
// Collect pieces: key = group|material
const buckets = new Map();
function bucket(group, mat) { const k = group + '|' + (mat ? mat.getName() : 'none'); if (!buckets.has(k)) buckets.set(k, { group, mat, pos: [], nor: [], uv: [], uv1: [], idx: [] }); return buckets.get(k); }
let usesUV1 = new Set();
for (const m of root.listMaterials()) for (const t of [m.getBaseColorTextureInfo(), m.getNormalTextureInfo(), m.getMetallicRoughnessTextureInfo(), m.getEmissiveTextureInfo(), m.getOcclusionTextureInfo()]) if (t && t.getTexCoord() !== 0) usesUV1.add(m.getName());
console.log('materials using uv1:', [...usesUV1].join(','));

const scene = root.getDefaultScene() || root.listScenes()[0];
let triTotal = 0, triWheel = 0;
scene.traverse(node => {
  const mesh = node.getMesh(); if (!mesh) return;
  const M = node.getWorldMatrix(); const flip = det3(M) < 0; const NM = normalMatrix(M);
  for (const prim of mesh.listPrimitives()) {
    const mat = prim.getMaterial(); if (mat && DROP_MATS.has(mat.getName())) continue;
    if (prim.getMode() !== 4) continue;
    const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), T0 = prim.getAttribute('TEXCOORD_0'), T1 = prim.getAttribute('TEXCOORD_1');
    const I = prim.getIndices(); const n = P.getCount();
    const wp = new Array(n), wn = new Array(n);
    const tmp = [0,0,0];
    for (let v = 0; v < n; v++) { P.getElement(v, tmp); wp[v] = mulMat4Vec(M, tmp); if (N) { N.getElement(v, tmp); wn[v] = NM(tmp); } else wn[v] = [0,1,0]; }
    const tris = I ? I.getCount() / 3 : n / 3; const getI = (k) => I ? I.getScalar(k) : k;
    // classify triangles
    const cls = new Int8Array(tris); const counts = [0,0,0,0,0];
    for (let t = 0; t < tris; t++) {
      const a = wp[getI(3*t)], b = wp[getI(3*t+1)], c = wp[getI(3*t+2)];
      const cx = (a[0]+b[0]+c[0])/3, cy = (a[1]+b[1]+c[1])/3, cz = (a[2]+b[2]+c[2])/3;
      let k = 4;
      for (let wi = 0; wi < 4; wi++) { const w = W[wi]; const dyz = Math.hypot(cy - w.y, cz - w.z); const dx = Math.abs(cx - w.x); if (dyz <= w.r * 1.012 && dx <= w.w / 2 + 0.035) { k = wi; break; } }
      cls[t] = k; counts[k]++;
    }
    // whole-mesh wheel part: concentric -> spin, else hub (static/steer)
    let hubOf = -1;
    const wheelTris = counts[0]+counts[1]+counts[2]+counts[3];
    if (counts[4] === 0 && wheelTris > 0) {
      const wi = counts.indexOf(Math.max(...counts.slice(0,4)));
      let mn=[1e9,1e9,1e9], mx=[-1e9,-1e9,-1e9]; for (const p of wp) for (let j=0;j<3;j++){mn[j]=Math.min(mn[j],p[j]);mx[j]=Math.max(mx[j],p[j]);}
      const cy=(mn[1]+mx[1])/2, cz=(mn[2]+mx[2])/2; const w=W[wi];
      if (Math.hypot(cy-w.y, cz-w.z) > 0.03) hubOf = wi;
    }
    // emit vertices per class (re-index)
    const maps = new Map();
    for (let t = 0; t < tris; t++) {
      const k = cls[t];
      const group = k === 4 ? 'body' : (hubOf >= 0 ? 'hub_' + W[k].id : 'wheel_' + W[k].id);
      const B = bucket(group, mat);
      let vm = maps.get(group); if (!vm) { vm = new Map(); maps.set(group, vm); }
      const tri = [getI(3*t), getI(3*t+1), getI(3*t+2)]; if (flip) [tri[1], tri[2]] = [tri[2], tri[1]];
      for (const vi of tri) {
        let ni = vm.get(vi);
        if (ni === undefined) {
          ni = B.pos.length / 3; vm.set(vi, ni);
          let p = xform(wp[vi]); const nn = xformDir(wn[vi]);
          if (group !== 'body') { const wg = WG[k]; p = [p[0]-wg.c[0], p[1]-wg.c[1], p[2]-wg.c[2]]; }
          B.pos.push(...p); B.nor.push(...nn);
          if (T0) { T0.getElement(vi, tmp); B.uv.push(tmp[0], tmp[1]); } else B.uv.push(0,0);
          if (T1) { T1.getElement(vi, tmp); B.uv1.push(tmp[0], tmp[1]); } else B.uv1.push(0,0);
        }
        B.idx.push(ni);
      }
      triTotal++; if (k !== 4) triWheel++;
    }
  }
});
console.log('tris', triTotal, 'wheel tris', triWheel, 'buckets', buckets.size);


const PAINT_SET = new Set(['tire_pirelli_pzerocorsa_d.003_9_31','Material.010','Material.001','Material.012','Material.016']);
if (LITE) {
  // bake base color textures into vertex colors and merge into a few categories
  const texCache = new Map();
  async function texPixels(tex) {
    if (texCache.has(tex)) return texCache.get(tex);
    const { data, info } = await sharp(Buffer.from(tex.getImage())).resize(96, 96, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const r = { data, w: info.width, h: info.height }; texCache.set(tex, r); return r;
  }
  const s2l = (c) => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const merged = new Map();
  for (const B of buckets.values()) {
    if (!B.idx.length) continue;
    const m = B.mat; const name = m ? m.getName() : '';
    let cat = 'opaque';
    if (m && PAINT_SET.has(name)) cat = 'paint';
    else if (m && m.getAlphaMode() === 'BLEND') cat = 'glass';
    else if (m && (m.getEmissiveFactor().some(v => v > 0.01))) cat = 'emissive';
    const key = B.group + '|' + cat;
    if (!merged.has(key)) merged.set(key, { group: B.group, cat, pos: [], nor: [], uv: [], uv1: [], col: [], idx: [] });
    const T = merged.get(key);
    const base = m ? m.getBaseColorFactor() : [0.5,0.5,0.5,1];
    const tex = m ? m.getBaseColorTexture() : null; const px = tex ? await texPixels(tex) : null;
    const off = T.pos.length / 3; const vn = B.pos.length / 3;
    for (let v = 0; v < vn; v++) {
      let r = base[0], g = base[1], b = base[2];
      if (px && cat !== 'paint') { if (!px.avg) { let ar=0,ag=0,ab=0; const n=px.w*px.h; for (let q=0;q<n;q++){ar+=s2l(px.data[q*4]/255);ag+=s2l(px.data[q*4+1]/255);ab+=s2l(px.data[q*4+2]/255);} px.avg=[ar/n,ag/n,ab/n]; } r *= px.avg[0]; g *= px.avg[1]; b *= px.avg[2]; }
      if (cat === 'paint') { r = g = b = 1; }
      T.col.push(r, g, b, 1);
    }
    for (const v of B.pos) T.pos.push(v); for (const v of B.nor) T.nor.push(v); for (const v of B.uv) T.uv.push(v);
    for (const i of B.idx) T.idx.push(i + off);
  }
  buckets.clear();
  const mats = {
    paint: doc.createMaterial('lite_paint').setBaseColorFactor([1,1,1,1]).setMetallicFactor(0.45).setRoughnessFactor(0.28),
    glass: doc.createMaterial('lite_glass').setBaseColorFactor([0.02,0.025,0.03,0.72]).setAlphaMode('BLEND').setMetallicFactor(0.0).setRoughnessFactor(0.05),
    emissive: doc.createMaterial('lite_emissive').setBaseColorFactor([1,1,1,1]).setEmissiveFactor([0.6,0.6,0.6]).setMetallicFactor(0).setRoughnessFactor(0.4),
    opaque: doc.createMaterial('lite_opaque').setBaseColorFactor([1,1,1,1]).setMetallicFactor(0.35).setRoughnessFactor(0.5),
  };
  for (const T of merged.values()) { T.mat = mats[T.cat]; buckets.set(T.group + '|' + T.cat, T); }
}

// ---- build new scene ----
const out = doc; // reuse doc for materials/textures
const buffer = root.listBuffers()[0];
const newScene = out.createScene('Car');
const carNode = out.createNode('car'); newScene.addChild(carNode);
const groupNodes = {};
function groupNode(name) {
  if (groupNodes[name]) return groupNodes[name];
  const nd = out.createNode(name);
  if (name !== 'body') { const wid = name.split('_')[1]; const wg = WG.find(w => w.id === wid); nd.setTranslation(wg.c); nd.setExtras({ radius: wg.rg, front: wg.front }); }
  carNode.addChild(nd); groupNodes[name] = nd; return nd;
}
const meshes = {};
for (const B of buckets.values()) {
  if (!B.idx.length) continue;
  const nd = groupNode(B.group);
  let mesh = meshes[B.group]; if (!mesh) { mesh = out.createMesh(B.group); meshes[B.group] = mesh; nd.setMesh(mesh); }
  const vcount = B.pos.length / 3;
  const prim = out.createPrimitive()
    .setAttribute('POSITION', out.createAccessor().setType('VEC3').setArray(new Float32Array(B.pos)).setBuffer(buffer))
    .setAttribute('NORMAL', out.createAccessor().setType('VEC3').setArray(new Float32Array(B.nor)).setBuffer(buffer))
    .setIndices(out.createAccessor().setType('SCALAR').setArray(vcount > 65535 ? new Uint32Array(B.idx) : new Uint16Array(B.idx)).setBuffer(buffer));
  if (!LITE && B.mat && usesUV1.has(B.mat.getName())) prim.setAttribute('TEXCOORD_1', out.createAccessor().setType('VEC2').setArray(new Float32Array(B.uv1)).setBuffer(buffer));
  if (!LITE) prim.setAttribute('TEXCOORD_0', out.createAccessor().setType('VEC2').setArray(new Float32Array(B.uv)).setBuffer(buffer));
  if (B.col) prim.setAttribute('COLOR_0', out.createAccessor().setType('VEC4').setArray(new Float32Array(B.col)).setBuffer(buffer));
  if (B.mat) prim.setMaterial(B.mat);
  mesh.addPrimitive(prim);
}
// remove old scenes
for (const s of root.listScenes()) if (s !== newScene) s.dispose();
root.setDefaultScene(newScene);
// dispose old nodes not in new scene
const keep = new Set(); newScene.traverse(n => keep.add(n));
for (const n of root.listNodes()) if (!keep.has(n)) n.dispose();
await out.transform(prune(), dedup(), weld({ tolerance: 0.0001 }));

if (LITE) {
  await out.transform(weld({ tolerance: 0.002, toleranceNormal: 0.5 }), simplify({ simplifier: MeshoptSimplifier, ratio: LITE_BODY, error: mode === 'far' ? 0.02 : 0.004, lockBorder: false }));
  if (mode === 'far') {
    const { compactPrimitive } = await import('@gltf-transform/functions');
    for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION').getArray(); const idx = prim.getIndices();
      const ia = new Uint32Array(idx.getArray());
      const target = Math.max(24, Math.floor(ia.length / 3 * 0.35) * 3);
      if (ia.length <= target) continue;
      const [res] = MeshoptSimplifier.simplifySloppy(ia, pos instanceof Float32Array ? pos : new Float32Array(pos), 3, null, target, 1.0);
      if (res.length < 3) { prim.dispose(); continue; }
      idx.setArray(pos.length / 3 > 65535 ? new Uint32Array(res) : new Uint16Array(res));
      compactPrimitive(prim);
    }
  }
} else {
  await out.transform(simplify({ simplifier: MeshoptSimplifier, ratio: 0.4, error: 0.0009, lockBorder: true }));
}
// textures
const bodyTex = new Set(['Imcagxce_7', 'Imacgce_8', 'Image_67', 'Image_48']);
for (const tex of root.listTextures()) {
  const size = tex.getSize(); if (!size) continue;
  let max = LITE ? 256 : (bodyTex.has(tex.getName()) ? 2048 : 1024);
  const img = tex.getImage();
  let pipeline = sharp(Buffer.from(img));
  if (Math.max(...size) > max) pipeline = pipeline.resize(max, max, { fit: 'inside' });
  const webp = await pipeline.webp({ quality: LITE ? 70 : 84, effort: 4 }).toBuffer();
  tex.setImage(new Uint8Array(webp)).setMimeType('image/webp');
  const u = tex.getURI(); if (u) tex.setURI(u.replace(/\.(png|jpe?g)$/i, '.webp'));
}
out.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await out.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
// webp extension flag
const { EXTTextureWebP } = await import('@gltf-transform/extensions');
out.createExtension(EXTTextureWebP).setRequired(true);
for (const tex of root.listTextures()) { /* mime set above */ }
await io.write(outPath, out);
const info = { wheels: WG.map(w => ({ id: w.id, c: w.c.map(v => +v.toFixed(4)), r: +w.rg.toFixed(4), width: +(w.w*S).toFixed(4), front: w.front })), scale: S };
console.log(JSON.stringify(info));
