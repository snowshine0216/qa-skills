// skills/fix-tracker/scripts/server.mjs
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { snapshotPath, registryPath } from './lib/paths.mjs'
import { resolveFix } from './lib/resolve.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const STATIC = join(SCRIPT_DIR, '..', 'static')
const ASSETS = { '/styles.css': ['styles.css', 'text/css; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'] }

function readSnapshot(repoRoot) {
  const p = snapshotPath(repoRoot)
  if (!existsSync(p)) return { generated_at: null, fixes: [], initializing: true }
  return JSON.parse(readFileSync(p, 'utf8'))
}

function renderDashboard(refreshSeconds) {
  const seconds = Number.isFinite(refreshSeconds) && refreshSeconds > 0 ? Math.floor(refreshSeconds) : 30
  return readFileSync(join(STATIC, 'index.html'), 'utf8').replace('__REFRESH_SECONDS__', String(seconds))
}

async function fixByKey(repoRoot, key, topology, deps) {
  const p = registryPath(repoRoot)
  // Pre-first-sweep, registry.json doesn't exist yet — that's not an error, there's
  // just nothing tracked yet, same graceful shape as /api/snapshot's `initializing`.
  if (!existsSync(p)) return null
  const reg = JSON.parse(readFileSync(p, 'utf8'))
  const entry = reg.entries.find((e) => e.root_pr && `${e.root_pr.owner}__${e.root_pr.repo}__${e.root_pr.number}` === key)
  if (!entry) return null
  return resolveFix({ rootPr: entry.root_pr, topology, deps })
}

// Effect: start the thin viewer; returns the http.Server
export function startServer({ repoRoot, port, refreshSeconds, topology, deps }) {
  const server = createServer(async (req, res) => {
    if (req.url === '/' || req.url === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(renderDashboard(refreshSeconds))
      return
    }
    if (ASSETS[req.url]) {
      const [file, type] = ASSETS[req.url]
      res.writeHead(200, { 'content-type': type })
      res.end(readFileSync(join(STATIC, file)))
      return
    }
    if (req.url === '/api/snapshot') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(readSnapshot(repoRoot)))
      return
    }
    // F4: strip the query string before matching — req.url is the raw request
    // target (path + query), and without this a client-appended `?t=...` (e.g.
    // cache-busting) folds into the captured key and never matches a registry
    // entry.
    const [pathOnly] = req.url.split('?')
    const fixMatch = pathOnly.match(/^\/api\/fix\/(.+)$/)
    if (fixMatch) {
      try {
        const fix = await fixByKey(repoRoot, decodeURIComponent(fixMatch[1]), topology, deps)
        if (!fix) { res.writeHead(404); res.end('{"error":"not found"}'); return }
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify(fix))
      } catch (err) {
        res.writeHead(500, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: String(err.message ?? err) }))
      }
      return
    }
    res.writeHead(404); res.end('not found')
  })
  server.listen(port)
  return server
}
