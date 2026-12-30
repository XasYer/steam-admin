// Local development and dist/ preview only. GitHub Pages serves no API.
import { readFileSync } from 'node:fs'
import { request } from './demo.js'

export function previewData(server) {
  server.middlewares.use(async (req, res, next) => {
    const { pathname, search } = new URL(req.url, 'http://127.0.0.1')
    if (pathname === '/assets/cat.svg') {
      res.setHeader('Content-Type', 'image/svg+xml')
      return res.end(readFileSync(new URL('../public/icon.svg', import.meta.url)))
    }
    if (!pathname.startsWith('/api/')) return next()
    const response = await request(pathname.slice(5) + search, req.method === 'GET' ? undefined : {}, {
      docs: process.env.LOCAL_HANDBOOK
    })
    res.statusCode = response.status
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.end(await response.text())
  })
}
