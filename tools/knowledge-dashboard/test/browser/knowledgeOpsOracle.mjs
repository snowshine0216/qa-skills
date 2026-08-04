import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const oraclePath = resolve(import.meta.dirname, '..', '..', '..', '..', 'docs', 'superpowers', 'plans', 'assets', '2026-08-04-knowledge-ops-console-source-of-truth.html')
const assetRoot = resolve(import.meta.dirname, '..', '..', 'static', 'assets')
const fontFiles = new Set([
  'bricolage-grotesque-latin-400.woff2', 'bricolage-grotesque-latin-500.woff2',
  'source-code-pro-latin-400.woff2', 'source-code-pro-latin-500.woff2',
])

const listen = server => new Promise((resolveListen, reject) => {
  server.once('error', reject)
  server.listen(0, '127.0.0.1', resolveListen)
})

const close = server => new Promise((resolveClose, reject) => {
  server.close(error => error ? reject(error) : resolveClose())
})

export async function startKnowledgeOpsOracle() {
  const body = await readFile(oraclePath)
  const fonts = await readFile(resolve(assetRoot, 'fonts.css'))
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://127.0.0.1').pathname
    if (pathname === '/__design-assets/fonts.css') {
      response.writeHead(200, { 'content-type': 'text/css; charset=utf-8' })
      response.end(fonts)
      return
    }
    if (pathname.startsWith('/__design-assets/fonts/')) {
      const name = basename(pathname)
      if (!fontFiles.has(name)) {
        response.writeHead(404); response.end(); return
      }
      response.writeHead(200, { 'content-type': 'font/woff2', 'cache-control': 'public, max-age=31536000, immutable' })
      response.end(await readFile(resolve(assetRoot, 'fonts', name)))
      return
    }
    if (pathname !== '/') {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      response.end('Not found')
      return
    }
    response.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'",
    })
    response.end(body)
  })
  await listen(server)
  const url = `http://127.0.0.1:${server.address().port}/`
  return Object.freeze({ url, close: () => close(server) })
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startKnowledgeOpsOracle()
    .then(({ url }) => console.log(`Knowledge Ops design oracle: ${url}`))
    .catch(error => { console.error(error.message); process.exitCode = 1 })
}
