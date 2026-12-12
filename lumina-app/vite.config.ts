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

/**
 * Decodificadores do pdfjs (JPEG 2000, JBIG2, cores ICC) para a importação de
 * provas em PDF. Sem eles, imagens nesses formatos saem em branco na página.
 * No build, vão para /pdfjs/wasm; em desenvolvimento, o app aponta para
 * node_modules (src/lib/pdf-pages.ts).
 */
function pdfjsWasm(): Plugin {
  const root = path.resolve(__dirname, 'node_modules/pdfjs-dist/wasm')
  return {
    name: 'lumina-pdfjs-wasm',
    apply: 'build',
    generateBundle() {
      for (const name of readdirSync(root)) {
        if (name.startsWith('LICENSE')) continue
        this.emitFile({ type: 'asset', fileName: `pdfjs/wasm/${name}`, source: readFileSync(path.join(root, name)) })
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), excalidrawFonts(), pdfjsWasm()],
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
