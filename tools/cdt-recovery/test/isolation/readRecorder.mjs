import fs from 'node:fs'
import fsPromises from 'node:fs/promises'
import http from 'node:http'
import https from 'node:https'
import { isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const logPath = process.env.CDT_READ_LOG
const nodePrefix = resolve(process.execPath, '..', '..')
const skipPrefixes = [
  nodePrefix,
  '/dev', '/etc', '/usr', '/System', '/opt/homebrew', '/opt/local',
  '/private/etc', '/private/var/db', '/var/db', '/Library/Apple',
]

const asPath = (value) => {
  if (value == null || typeof value === 'number') return null
  if (typeof value === 'string') return value
  if (value instanceof URL) return value.protocol === 'file:' ? fileURLToPath(value) : value.href
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(value)) return value.toString()
  return typeof value.path === 'string' ? value.path : null
}

const resolved = (value) => {
  const path = asPath(value)
  if (path == null || path === '') return null
  if (path.startsWith('http:') || path.startsWith('https:')) return path
  return isAbsolute(path) ? path : resolve(path)
}

const skipped = (path) => {
  if (path == null) return true
  if (logPath && (path === logPath || path.startsWith(`${logPath}.`))) return true
  return skipPrefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
}

const append = (entry) => {
  if (!logPath) return
  if (entry.kind === 'network' ? skipped(entry.host) : skipped(entry.path)) return
  fs.appendFileSync(logPath, `${JSON.stringify(entry)}\n`)
}

const wrap = (target, name, kind) => {
  const original = target[name]
  if (typeof original !== 'function' || original.__cdtReadRecorder) return
  const wrapped = function wrappedFs(...args) {
    append({ kind, op: name, path: resolved(args[0]) })
    return original.apply(this, args)
  }
  wrapped.__cdtReadRecorder = true
  target[name] = wrapped
}

const hostOf = (first, second) => {
  const candidate = typeof first === 'string' || first instanceof URL ? first : first ?? second
  try {
    if (typeof candidate === 'string' || candidate instanceof URL) return new URL(candidate).hostname
  } catch { /* fall through */ }
  if (candidate && typeof candidate === 'object') {
    if (typeof candidate.url === 'string') {
      try { return new URL(candidate.url).hostname } catch { return candidate.hostname ?? null }
    }
    return candidate.hostname ?? candidate.host ?? null
  }
  return null
}

const wrapRequest = (mod, name) => {
  const original = mod[name]
  if (typeof original !== 'function' || original.__cdtReadRecorder) return
  const wrapped = function wrappedHttp(first, second, third) {
    append({ kind: 'network', op: name, host: hostOf(first, second) })
    return original.call(this, first, second, third)
  }
  wrapped.__cdtReadRecorder = true
  mod[name] = wrapped
}

for (const name of ['readFileSync', 'openSync', 'readdirSync', 'readFile', 'open', 'readdir']) wrap(fs, name, 'read')
for (const name of ['readFile', 'open', 'readdir']) {
  wrap(fs.promises, name, 'read')
  wrap(fsPromises, name, 'read')
}
wrapRequest(http, 'request')
wrapRequest(http, 'get')
wrapRequest(https, 'request')
wrapRequest(https, 'get')

const originalFetch = globalThis.fetch
if (typeof originalFetch === 'function' && !originalFetch.__cdtReadRecorder) {
  const wrappedFetch = function wrappedFetch(input, init) {
    append({ kind: 'network', op: 'fetch', host: hostOf(input) })
    return originalFetch.call(this, input, init)
  }
  wrappedFetch.__cdtReadRecorder = true
  globalThis.fetch = wrappedFetch
}

export const CDT_READ_LOG_ENV = 'CDT_READ_LOG'
