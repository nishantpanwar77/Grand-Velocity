import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { defineConfig } from 'vite'

// Windows download managers (IDM) take over any request whose URL ends in a
// "download" extension such as .bin, .ogg or .mp3, and the page gets an empty
// response: the game would never finish loading. The game asks for those files
// as name.ext-gv (src/asset.js transport); here the suffix is mapped back while
// developing, and the production build ships the files under the suffixed name.
const SUFFIX = /\.(bin|ogg|mp3)-gv(\?.*)?$/i
const TYPES = { bin: 'application/x-grand-velocity', ogg: 'audio/x-grand-velocity', mp3: 'audio/mpeg' }
function transport(req, res, next) {
  const m = SUFFIX.exec(req.url || '')
  if (m) {
    req.url = req.url.replace(/-gv(\?.*)?$/i, '$1')
    const set = res.setHeader.bind(res)
    res.setHeader = (k, v) => set(k, /^content-type$/i.test(k) ? TYPES[m[1].toLowerCase()] : v)
  }
  next()
}
function rename(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) rename(p)
    else if (/\.(bin|ogg|mp3)$/i.test(e.name)) fs.renameSync(p, p + '-gv')
  }
}
let outDir = 'dist'
const downloadSafe = {
  name: 'download-safe-names',
  configResolved(c) { outDir = path.resolve(c.root, c.build.outDir) },
  configureServer(server) { server.middlewares.use(transport) },
  configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => {
      const m = SUFFIX.exec(req.url || '')
      if (m) { const set = res.setHeader.bind(res); res.setHeader = (k, v) => set(k, /^content-type$/i.test(k) ? TYPES[m[1].toLowerCase()] : v) }
      next()
    })
  },
  closeBundle() { if (fs.existsSync(outDir)) rename(outDir) },
}

export default defineConfig({
  cacheDir: path.join(os.tmpdir(), 'vite-grand-velocity'),
  plugins: [downloadSafe],
  server: { port: 5173 },
})
