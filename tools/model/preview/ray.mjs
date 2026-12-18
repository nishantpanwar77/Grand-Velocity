// Material stack along rays through a processed car (nearest hit first).
// usage: node preview/ray.mjs <id> "ox,oy,oz>dx,dy,dz" ["ox,oy,oz>dx,dy,dz" ...]
//   e.g.  node preview/ray.mjs hellcat "0.6,0.9,-4>0,0,1"   (from behind the car into the left tail lamp)
import { chromium } from 'playwright';
import { serve } from './serve.mjs';
const [id, ...rays] = process.argv.slice(2);
const port = 5400 + Math.floor(Math.random() * 200);
const server = await serve(port);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1800, height: 1080 } });
await page.goto(`http://127.0.0.1:${port}/tools/model/preview/index.html?car=${encodeURIComponent(id)}&mode=normal`);
await page.waitForFunction(() => window.__done === true, null, { timeout: 120000 });
for (const r of rays) {
  const [o, d] = r.split('>').map(v => v.split(',').map(Number));
  const hits = await page.evaluate(([o, d]) => window.__ray(o, d, 12), [o, d]);
  console.log(`\n${id}  ray ${o} > ${d}`);
  for (const h of hits) console.log(`  d=${String(h.d).padEnd(6)} ${h.mat.padEnd(46)} ${h.grp.padEnd(9)} a=${h.alpha} col=${h.col} em=${h.em}${h.map ? ' map' : ''}  @ ${h.p}`);
}
await browser.close();
server.close();
