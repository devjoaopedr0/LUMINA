import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Endereço oficial do site, usado no canonical e no Open Graph do index.html.
  const siteUrl = (loadEnv(mode, __dirname).VITE_SITE_URL || 'https://luminaeduapp.com.br').replace(/\/+$/, '')
  return {
    plugins: [
      react(),
      tailwindcss(),
      { name: 'site-url', transformIndexHtml: { order: 'pre' as const, handler: (html: string) => html.replaceAll('%SITE_URL%', siteUrl) } },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
  }
})
