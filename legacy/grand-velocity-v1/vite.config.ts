import { defineConfig, searchForWorkspaceRoot } from 'vite'
import react from '@vitejs/plugin-react'
import os from 'node:os'
import path from 'node:path'

// Vite's pre-bundled dependency cache lives in the OS temp folder, not node_modules/.vite.
// Vite builds that cache in a temp folder and then renames it into place. On Windows the rename
// fails if another process (an IDE/code indexer, antivirus or a second dev server) is holding
// files in the project folder, and the page stays blank with "504 (Outdated Optimize Dep)".
const cacheDir = path.join(os.tmpdir(), 'vite-grand-velocity')

export default defineConfig({
  plugins: [react()],
  base: './',
  cacheDir,
  worker: { format: 'es' },
  build: { target: 'es2020', chunkSizeWarningLimit: 3000, assetsInlineLimit: 0 },
  server: {
    host: true,
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), cacheDir] },
  },
})
