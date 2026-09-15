import { readFile } from 'node:fs/promises'
import { extname, join, normalize, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CSP, NOSNIFF } from './constants.mjs'

export const STATIC_ROOT = fileURLToPath(new URL('../../../static/', import.meta.url))

export const SHARED_MODULES = Object.freeze({
  '/scripts/lib/series/defectRelease.mjs': fileURLToPath(
    new URL('../../lib/series/defectRelease.mjs', import.meta.url),
  ),
  '/scripts/lib/overlay/rcaLabels.mjs': fileURLToPath(
    new URL('../../lib/overlay/rcaLabels.mjs', import.meta.url),
  ),
})

const TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
})

const headersFor = (type) => Object.freeze({
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': NOSNIFF,
  'Content-Type': type,
})

const PAGE_FILES = Object.freeze({
  '/': 'index.html',
  '/overlay': 'overlay.html',
})

export function staticPathFor(pathname) {
  if (Object.hasOwn(SHARED_MODULES, pathname)) return SHARED_MODULES[pathname]
  const raw = PAGE_FILES[pathname] ?? pathname.replace(/^\/+/, '')
  const resolved = normalize(join(STATIC_ROOT, raw))
  const rel = relative(STATIC_ROOT, resolved)
  if (!rel || rel.startsWith('..') || rel.startsWith(`..${sep}`)) return null
  return resolved
}

export function writeStatic(response, type, body) {
  response.writeHead(200, headersFor(type))
  response.end(body)
}

export async function serveStatic(pathname, response) {
  const path = staticPathFor(pathname)
  const type = TYPES[extname(path ?? '')]
  if (!path || !type) return false
  try {
    writeStatic(response, type, await readFile(path))
    return true
  } catch (error) {
    if (error?.code === 'ENOENT') return false
    throw error
  }
}
