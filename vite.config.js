import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { previewData } from './tools/preview.mjs'

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages'
  const base = pages ? (process.env.PAGES_BASE ?? '/steam-admin/').replace(/\/*$/, '/') : '/'
  if (!/^\/(?:[\w.-]+\/)*$/.test(base)) throw new Error('PAGES_BASE 应为站点路径，例如 /steam-admin/')
  return {
    base,
    appType: pages ? 'mpa' : 'spa',
    publicDir: false,
    // Choose the transport at build time. Never use a URL parameter to toggle demo mode.
    resolve: {
      alias: {
        '@admin/request': fileURLToPath(
          new URL(pages ? './tools/demo.js' : './src/request.js', import.meta.url)
        )
      }
    },
    plugins: [
      vue(),
      !pages && {
        name: 'local-examples',
        apply: 'serve',
        configureServer: previewData,
        configurePreviewServer: previewData
      },
      {
        name: 'admin-assets',
        apply: 'build',
        generateBundle() {
          this.emitFile({
            type: 'asset',
            fileName: 'assets/cat.svg',
            source: readFileSync(new URL('./public/icon.svg', import.meta.url))
          })
        },
        transformIndexHtml(html) {
          if (!pages) return html
          return {
            html: html.replace('Steam Plugin · 管理后台', 'Steam Plugin · 只读演示'),
            tags: [
              {
                tag: 'meta',
                attrs: {
                  'http-equiv': 'Content-Security-Policy',
                  content:
                    "default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"
                },
                injectTo: 'head-prepend'
              }
            ]
          }
        }
      }
    ],
    server: { host: '127.0.0.1', fs: { strict: true, allow: ['.'] } },
    preview: { host: '127.0.0.1', port: pages ? 4174 : 24817, strictPort: true },
    build: {
      outDir: pages ? 'pages-dist' : 'dist',
      rolldownOptions: pages ? { input: ['index.html', 'guide/index.html'] } : undefined,
      modulePreload: { polyfill: false },
      target: 'es2022',
      assetsInlineLimit: 0,
      license: { fileName: 'assets/licenses.txt' }
    }
  }
})
