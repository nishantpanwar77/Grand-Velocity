// Contact sheets for processed cars (normal + debug) using the locally installed Chrome.
// usage: node preview/shoot.mjs <id|all> [...ids] [--out <dir>] [--debug-only] [--normal-only] [--far] [--big]
//        [--ids]  largest body materials in distinct colours with a legend
//        [--q "paint=ff00aa&rim=00ffcc"]  workshop paint / rim test;  [--q "cam=x,y,z&look=x,y,z&fov=30"]  free camera;  [--tag name]
//        [--ends]  lamp sheet (rear + front elevations with grid, 3/4 views);  --q "lamps=1" lights head / tail materials as in the game
//        try-out lists: --q "heads=a,b&tails=c&paints=d&rims=e&tp=x:y:z;x:y:z&hi=name1,name2"
//        [--seat]  camera-placement sheet (side + plan sections, the game's cockpit and hood cameras)
//        [--over file.json]  per-car try-out anchors: { "<id>": { "eye": [x,y,z], "hood": [x,y,z], "bumper": [x,y,z] } }
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const qIdx = args.indexOf('--q'); const extraQ = qIdx >= 0 ? '&' + args[qIdx + 1] : '';
const tagIdx = args.indexOf('--tag'); const tag = tagIdx >= 0 ? '-' + args[tagIdx + 1] : '';
const out = outIdx >= 0 ? args[outIdx + 1] : path.resolve('shots');
const overIdx = args.indexOf('--over'); const over = overIdx >= 0 ? JSON.parse(fs.readFileSync(args[overIdx + 1], 'utf8')) : {};
const seat = args.includes('--seat'); const ends = args.includes('--ends');
const valIdx = new Set([outIdx, qIdx, tagIdx, overIdx].filter(i => i >= 0).map(i => i + 1));
const ids0 = args.filter((a, i) => !a.startsWith('--') && !valIdx.has(i));
fs.mkdirSync(out, { recursive: true });
const port = 5199 + Math.floor(Math.random() * 200);
const server = await serve(port);
const manifest = JSON.parse(fs.readFileSync(new URL('../../../public/models/cars/cars.json', import.meta.url), 'utf8'));
const ids = ids0.includes('all') || !ids0.length ? manifest.map(m => m.id) : ids0;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1800, height: 1080 } });
page.on('pageerror', e => console.error('pageerror', e.message));
page.on('console', m => { if (m.type() === 'error') console.error('console', m.text()); });
const modes = seat || ends ? ['normal'] : args.includes('--ids') ? ['ids'] : args.includes('--debug-only') ? ['debug'] : args.includes('--normal-only') ? ['normal'] : ['normal', 'debug'];
for (const id of ids) {
  for (const mode of modes) {
    const q = `car=${encodeURIComponent(id)}&mode=${mode}${args.includes('--far') ? '&far=1' : ''}${args.includes('--big') ? '&view=front34big' : ''}${seat ? '&view=seat' : ''}${ends ? '&view=ends' : ''}${Object.entries(over[id] || {}).map(([k, v]) => `&${k}=${v.join(',')}`).join('')}${extraQ}`;
    await page.goto(`http://127.0.0.1:${port}/tools/model/preview/index.html?${q}`);
    try { await page.waitForFunction(() => window.__done === true, null, { timeout: 120000 }); }
    catch { console.error(id, mode, 'timed out'); continue; }
    const file = path.join(out, `${id}${mode === 'debug' ? '-debug' : mode === 'ids' ? '-ids' : ''}${args.includes('--far') ? '-far' : ''}${args.includes('--big') ? '-big' : ''}${seat ? '-seat' : ''}${ends ? '-ends' : ''}${tag}.png`);
    await page.locator('#sheet').screenshot({ path: file });
    console.log('saved', file);
  }
}
await browser.close();
server.close();
