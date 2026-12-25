import { readdirSync, readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Serve the PDF.js character maps from our own origin. They load only when a PDF needs them.
function cmaps(): Plugin {
  const folder = new URL('./node_modules/pdfjs-dist/cmaps/', import.meta.url)
  const files = new Set(readdirSync(folder))
  return {
    name: 'pdfjs-cmaps',
    configureServer(server) {
      server.middlewares.use('/cmaps/', (req, res, next) => {
        const name = req.url?.slice(1) ?? ''
        if (!files.has(name)) return next()
        res.setHeader('Content-Type', 'application/octet-stream')
        res.end(readFileSync(new URL(name, folder)))
      })
    },
    generateBundle() {
      for (const name of files)
        this.emitFile({
          type: 'asset',
          fileName: 'cmaps/' + name,
          source: readFileSync(new URL(name, folder)),
        })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), cmaps()],
})
