import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { readdirSync, readFileSync, statSync } from 'fs'
import type { Plugin } from 'vite'

/**
 * Fontes do quadro branco (Excalidraw) servidas pela própria Lumina, sem CDN.
 * No build, vão para /excalidraw/fonts; em desenvolvimento, o app aponta
 * direto para node_modules. A Xiaolai (chinês, 13 MB) fica de fora.
 */
function excalidrawFonts(): Plugin {
  const root = path.resolve(__dirname, 'node_modules/@excalidraw/excalidraw/dist/prod/fonts')
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name)
      return statSync(full).isDirectory() ? walk(full) : [full]
    })
  return {
    name: 'lumina-excalidraw-fonts',
    apply: 'build',
    generateBundle() {
      for (const file of walk(root)) {
        const relative = path.relative(root, file).split(path.sep).join('/')
        if (relative.startsWith('Xiaolai/')) continue
        this.emitFile({ type: 'asset', fileName: `excalidraw/fonts/${relative}`, source: readFileSync(file) })
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), excalidrawFonts()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
