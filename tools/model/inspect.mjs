// Inspect a source GLB: world bbox, per-material stats (tris, bbox), node names with mesh.
// usage: node inspect.mjs <in.glb> [out.txt]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'node:fs';

const [,, inPath, outPath] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(inPath);
const root = doc.getRoot();
const scene = root.getDefaultScene() || root.listScenes()[0];
const lines = [];
const log = (...a) => lines.push(a.join(' '));

function mul(m, v) { return [m[0]*v[0]+m[4]*v[1]+m[8]*v[2]+m[12], m[1]*v[0]+m[5]*v[1]+m[9]*v[2]+m[13], m[2]*v[0]+m[6]*v[1]+m[10]*v[2]+m[14]]; }
const box = () => ({ mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] });
const grow = (b, p) => { for (let i = 0; i < 3; i++) { b.mn[i] = Math.min(b.mn[i], p[i]); b.mx[i] = Math.max(b.mx[i], p[i]); } };
const fmt = (b) => `[${b.mn.map(v => v.toFixed(3)).join(',')}]..[${b.mx.map(v => v.toFixed(3)).join(',')}]`;

const all = box();
const mats = new Map();
const nodeRows = [];
let tris = 0;
const tmp = [0, 0, 0];
scene.traverse((node) => {
  const mesh = node.getMesh(); if (!mesh) return;
  const M = node.getWorldMatrix();
  const nb = box(); let nt = 0; const nm = new Set();
  for (const prim of mesh.listPrimitives()) {
    const P = prim.getAttribute('POSITION'); if (!P) continue;
    const mat = prim.getMaterial(); const name = mat ? mat.getName() : '(none)';
    nm.add(name);
    let m = mats.get(name); if (!m) { m = { b: box(), tris: 0, mat, prims: 0 }; mats.set(name, m); }
    m.prims++;
    const n = P.getCount();
    const step = Math.max(1, Math.floor(n / 20000));
    for (let v = 0; v < n; v += step) { P.getElement(v, tmp); const w = mul(M, tmp); grow(all, w); grow(m.b, w); grow(nb, w); }
    const I = prim.getIndices(); const t = (I ? I.getCount() : n) / 3;
    m.tris += t; nt += t; tris += t;
  }
  nodeRows.push({ name: node.getName(), mesh: mesh.getName(), tris: nt, b: nb, mats: [...nm] });
});
log('FILE', inPath);
log('tris', tris, 'nodes', root.listNodes().length, 'meshes', root.listMeshes().length, 'materials', root.listMaterials().length, 'textures', root.listTextures().length);
log('world bbox', fmt(all), 'size', all.mx.map((v, i) => (v - all.mn[i]).toFixed(3)).join(' x '));
log('scenes', root.listScenes().length, 'animations', root.listAnimations().length);
log('--- materials (name | tris | alpha | baseColor | metal/rough | tex | ext | bbox)');
for (const [name, m] of [...mats.entries()].sort((a, b) => b[1].tris - a[1].tris)) {
  const mat = m.mat;
  const ext = mat ? mat.listExtensions().map(e => e.extensionName.replace('KHR_materials_', '')).join(',') : '';
  const bc = mat ? mat.getBaseColorFactor().map(v => v.toFixed(2)).join(',') : '';
  const tex = mat ? [mat.getBaseColorTexture() && 'C:' + (mat.getBaseColorTexture().getName() || mat.getBaseColorTexture().getURI()) + ':' + (mat.getBaseColorTexture().getSize() || []).join('x'), mat.getNormalTexture() && 'N', mat.getMetallicRoughnessTexture() && 'MR', mat.getEmissiveTexture() && 'E', mat.getOcclusionTexture() && 'AO'].filter(Boolean).join(' ') : '';
  const em = mat ? mat.getEmissiveFactor().map(v => v.toFixed(2)).join(',') : '';
  log(`${name} | ${m.tris} | ${mat ? mat.getAlphaMode() : ''} | ${bc} | ${mat ? mat.getMetallicFactor().toFixed(2) + '/' + mat.getRoughnessFactor().toFixed(2) : ''} | ${tex} | em ${em} | ${ext} | ${fmt(m.b)}`);
}
log('--- mesh nodes (name | mesh | tris | mats | bbox)');
for (const r of nodeRows) log(`${r.name} | ${r.mesh} | ${r.tris} | ${r.mats.join(',')} | ${fmt(r.b)}`);
const txt = lines.join('\n');
if (outPath) fs.writeFileSync(outPath, txt); else console.log(txt);
console.error('done', inPath, 'tris', tris);
