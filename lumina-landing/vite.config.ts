import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Endereço oficial do site, usado no canonical e no Open Graph do index.html.
  const env = loadEnv(mode, __dirname)
  const siteUrl = (env.VITE_SITE_URL || 'https://luminaeduapp.com.br').replace(/\/+$/, '')
  // Páginas da plataforma que valem para buscadores, só quando estão no mesmo domínio.
  const singleDomain = env.VITE_SINGLE_DOMAIN === 'true' || process.env.VITE_SINGLE_DOMAIN === 'true'
  const pages = ['/', ...(singleDomain ? ['/termos', '/privacidade'] : [])]
  return {
    plugins: [
      react(),
      tailwindcss(),
      { name: 'site-url', transformIndexHtml: { order: 'pre' as const, handler: (html: string) => html.replaceAll('%SITE_URL%', siteUrl) } },
      {
        // robots.txt e sitemap com o endereço oficial, gerados a cada build.
        name: 'robots-e-sitemap',
        apply: 'build' as const,
        generateBundle() {
          const robots = ['User-agent: *', 'Allow: /', ...(singleDomain ? ['Disallow: /app/', 'Disallow: /api/'] : []), '', `Sitemap: ${siteUrl}/sitemap.xml`, '']
          this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots.join('\n') })
          const urls = pages.map((p) => `  <url><loc>${siteUrl}${p}</loc></url>`)
          const sitemap = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', '']
          this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap.join('\n') })
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
  }
})
