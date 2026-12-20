// Tree pipeline: a source GLB in ../../objects -> a game-ready tree in public/models/trees/<id>.glb.
// Conventions: Y up, metres, the trunk's base at the origin, one mesh with one primitive per material.
// Materials are named 'bark' (opaque) or 'leaf' (alpha-tested cutout); src/tree-models.js reads those names.
//
// Every node's transform is baked into its vertices, so files that scatter a crown over thousands of nodes
// become a handful of primitives. The bark is simplified to a triangle budget (leaf cards are left alone),
// normal maps are dropped (the game shades trees with vertex normals), and textures become WebP.
//
// usage: node --max-old-space-size=8192 process-tree.mjs <id|all> [more ids]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { weld, simplifyPrimitive, dedup, prune, reorder, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '../../objects');
const OUT = path.join(HERE, '../../public/models/trees');

// height: metres from the base to the top of the crown. bark: triangle budget for the trunk and branches.
// leafTex / barkTex: largest texture side.
export const TREES = [
  { id: 'linden', src: 'tree_3d_model_linden_tree.glb', height: 18.5, bark: 9000, leafTex: 512, barkTex: 512,
    name: 'Linden', notes: 'A tall lime tree with a rounded crown.' },
  { id: 'old-tree', src: 'low_poly_big_old_tree_3d_model_free.glb', height: 13, bark: 9000, leafTex: 1024, barkTex: 512,
    name: 'Big old tree', notes: 'A broad, spreading old field tree.' },
  { id: 'banyan', src: 'big_banyan_tree_3d_model_free.glb', height: 15, bark: 26000, leafTex: 1024, barkTex: 1024,
    name: 'Banyan', notes: 'A huge banyan with hanging aerial roots.' },
  { id: 'anime-tree', src: 'anime_tree_v2.glb', height: 11.5, bark: 2600, leafTex: 512, barkTex: 512,
    name: 'Anime tree', notes: 'A stylised tree with painted leaf cards.' },
];

const args = process.argv.slice(2);
const want = args.includes('all') || !args.length ? TREES : TREES.filter(t => args.includes(t.id));
if (!want.length) { console.error('unknown tree id; known:', TREES.map(t => t.id).join(', ')); process.exit(1); }

await MeshoptDecoder.ready; await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
fs.mkdirSync(OUT, { recursive: true });
const manifestFile = path.join(OUT, 'trees.json');
const manifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : {};
for (const cfg of want) manifest[cfg.id] = await processTree(cfg);
// Keep the manifest in TREES order.
const ordered = {};
for (const t of TREES) if (manifest[t.id]) ordered[t.id] = manifest[t.id];
fs.writeFileSync(manifestFile, JSON.stringify(ordered, null, 1) + '\n');

function mul(m, x, y, z, w) {
  return [m[0] * x + m[4] * y + m[8] * z + m[12] * w, m[1] * x + m[5] * y + m[9] * z + m[13] * w, m[2] * x + m[6] * y + m[10] * z + m[14] * w];
}
// Inverse transpose of the upper 3x3, for normals.
function normalMatrix(m) {
  const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C || 1;
  return [A / det, B / det, C / det, -(b * i - c * h) / det, (a * i - c * g) / det, -(a * h - b * g) / det,
    (b * f - c * e) / det, -(a * f - c * d) / det, (a * e - b * d) / det];
}

async function processTree(cfg) {
  const t0 = Date.now();
  const src = await io.read(path.join(SRC, cfg.src));
  const root = src.getRoot();
  const scene = root.getDefaultScene() || root.listScenes()[0];
  // Gather every primitive in world space, grouped by material.
  const groups = new Map();
  const visit = (node) => {
    const mesh = node.getMesh();
    if (mesh) {
      const m = node.getWorldMatrix(), nm = normalMatrix(m);
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== 4) continue; // triangles only
        const mat = prim.getMaterial();
        if (!mat) continue;
        let g = groups.get(mat);
        if (!g) groups.set(mat, g = { pos: [], nor: [], uv: [], idx: [] });
        const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), U = prim.getAttribute('TEXCOORD_0');
        const base = g.pos.length / 3, n = P.getCount(), v = [0, 0, 0], t = [0, 0];
        for (let k = 0; k < n; k++) {
          P.getElement(k, v);
          g.pos.push(...mul(m, v[0], v[1], v[2], 1));
          if (N) {
            N.getElement(k, v);
            const x = nm[0] * v[0] + nm[3] * v[1] + nm[6] * v[2], y = nm[1] * v[0] + nm[4] * v[1] + nm[7] * v[2], z = nm[2] * v[0] + nm[5] * v[1] + nm[8] * v[2];
            const l = Math.hypot(x, y, z) || 1;
            g.nor.push(x / l, y / l, z / l);
          } else g.nor.push(0, 1, 0);
          if (U) { U.getElement(k, t); g.uv.push(t[0], t[1]); } else g.uv.push(0, 0);
        }
        const I = prim.getIndices();
        if (I) for (let k = 0; k < I.getCount(); k++) g.idx.push(base + I.getScalar(k));
        else for (let k = 0; k < n; k++) g.idx.push(base + k);
      }
    }
    for (const c of node.listChildren()) visit(c);
  };
  for (const n of scene.listChildren()) visit(n);

  // Classify: cutout materials are leaves, the rest bark.
  const leafy = (mat) => mat.getAlphaMode() !== 'OPAQUE';
  // Base: the bottom of the bark, centred on its lowest few percent; height from the whole tree.
  let minY = Infinity, maxY = -Infinity;
  for (const [mat, g] of groups) for (let k = 1; k < g.pos.length; k += 3) {
    if (!leafy(mat)) minY = Math.min(minY, g.pos[k]);
    maxY = Math.max(maxY, g.pos[k]);
  }
  const span = maxY - minY;
  let cx = 0, cz = 0, cn = 0;
  for (const [mat, g] of groups) {
    if (leafy(mat)) continue;
    for (let k = 0; k < g.pos.length; k += 3) if (g.pos[k + 1] < minY + span * 0.03) { cx += g.pos[k]; cz += g.pos[k + 2]; cn++; }
  }
  cx /= cn || 1; cz /= cn || 1;
  const s = cfg.height / span;

  // A fresh document: one node, one mesh, a primitive per material.
  const doc = new Document();
  const buffer = doc.createBuffer();
  const outMesh = doc.createMesh(cfg.id);
  const texCache = new Map();
  const copyTexture = async (tex, max, keepAlpha) => {
    if (!tex) return null;
    const key = tex.getName() + '|' + tex.getURI() + '|' + max + '|' + keepAlpha;
    if (texCache.has(key)) return texCache.get(key);
    let pipe = sharp(Buffer.from(tex.getImage()));
    const meta = await pipe.metadata();
    if (Math.max(meta.width, meta.height) > max) pipe = pipe.resize(max, max, { fit: 'inside' });
    if (!keepAlpha) pipe = pipe.removeAlpha();
    const webp = await pipe.webp({ quality: 86, alphaQuality: 100, effort: 4 }).toBuffer();
    const out = doc.createTexture(tex.getName() || cfg.id).setImage(new Uint8Array(webp)).setMimeType('image/webp');
    texCache.set(key, out);
    return out;
  };
  let tris = 0, barkIn = 0, barkOut = 0, leafTris = 0;
  for (const [mat, g] of groups) {
    const leaf = leafy(mat);
    for (let k = 0; k < g.pos.length; k += 3) {
      g.pos[k] = (g.pos[k] - cx) * s; g.pos[k + 1] = (g.pos[k + 1] - minY) * s; g.pos[k + 2] = (g.pos[k + 2] - cz) * s;
    }
    const material = doc.createMaterial(leaf ? 'leaf' : 'bark')
      .setBaseColorFactor(mat.getBaseColorFactor())
      .setDoubleSided(true).setMetallicFactor(0).setRoughnessFactor(1);
    const map = await copyTexture(mat.getBaseColorTexture(), leaf ? cfg.leafTex : cfg.barkTex, leaf);
    if (map) material.setBaseColorTexture(map);
    if (leaf) material.setAlphaMode('MASK').setAlphaCutoff(0.5);
    const prim = doc.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.pos)).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.nor)).setBuffer(buffer))
      .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(g.uv)).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(g.idx)).setBuffer(buffer));
    outMesh.addPrimitive(prim);
  }
  doc.createScene(cfg.id).addChild(doc.createNode(cfg.id).setMesh(outMesh));
  await doc.transform(weld());
  for (const prim of outMesh.listPrimitives()) {
    const count = prim.getIndices().getCount() / 3;
    if (prim.getMaterial().getName() !== 'bark') { leafTris += count; continue; }
    barkIn += count;
    // Simplify the bark to its budget; keep the silhouette within a centimetre-scale error.
    if (count > cfg.bark) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: cfg.bark / count, error: 0.02, lockBorder: false });
    barkOut += prim.getIndices().getCount() / 3;
  }
  // Merge primitives that ended up with identical materials (e.g. several bark materials).
  await doc.transform(dedup(), prune());
  for (const prim of outMesh.listPrimitives()) tris += prim.getIndices().getCount() / 3;

  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 }));
  const file = path.join(OUT, cfg.id + '.glb');
  await io.write(file, doc);
  const bytes = fs.statSync(file).size;
  // Crown extent for spacing and the far proxy (metres, around the trunk).
  let rx = 0, rz = 0;
  for (const g of groups.values()) for (let k = 0; k < g.pos.length; k += 3) { rx = Math.max(rx, Math.abs(g.pos[k])); rz = Math.max(rz, Math.abs(g.pos[k + 2])); }
  const entry = {
    id: cfg.id, name: cfg.name, file: cfg.id + '.glb', source: cfg.src, bytes,
    height: cfg.height, radius: Math.round(Math.max(rx, rz) * 100) / 100,
    tris, barkTris: Math.round(barkOut), leafTris: Math.round(leafTris), primitives: outMesh.listPrimitives().length, notes: cfg.notes,
  };
  console.log(`${cfg.id}: bark ${Math.round(barkIn)} -> ${Math.round(barkOut)} tris, leaves ${Math.round(leafTris)}, ` +
    `${entry.primitives} primitives, radius ${entry.radius} m, ${(bytes / 1048576).toFixed(2)} MB, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return entry;
}
