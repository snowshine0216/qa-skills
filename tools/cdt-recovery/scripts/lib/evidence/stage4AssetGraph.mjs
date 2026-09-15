import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { dirname, join, normalize } from 'node:path/posix'
import { SHARED_MODULES } from '../../../../../skills/customer-defect-trends/scripts/lib/http/static.mjs'

const listedMatch = (source, pattern) => [...source.matchAll(pattern)].map(match => match[1])
const relativeFile = path => (path === '/' ? 'index.html' : path.replace(/^\/+/, ''))

export function htmlAssetRefs(html) {
  const scripts = listedMatch(html, /<script\b[^>]*\bsrc=["']([^"']+)["']/gi)
    .map(specifier => ({ specifier, kind: 'script' }))
  const styles = [...html.matchAll(/<link\b[^>]*>/gi)].flatMap(match => {
    const tag = match[0]
    if (!/\brel=["']stylesheet["']/i.test(tag)) return []
    const specifier = tag.match(/\bhref=["']([^"']+)["']/i)?.[1]
    return specifier ? [{ specifier, kind: 'style' }] : []
  })
  return [...scripts, ...styles]
}

export function esmAssetSpecifiers(source) {
  return [...source.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)]
    .map(match => match[1])
    .filter(value => value.startsWith('.') || value.startsWith('/'))
}

export function resolveServedAsset(fromPath, specifier) {
  if (typeof specifier !== 'string' || specifier.includes('\0')) return null
  const raw = specifier.startsWith('/')
    ? specifier
    : specifier.startsWith('.')
      ? join(fromPath === '/' ? '/' : dirname(fromPath), specifier)
      : null
  if (raw == null) return null
  const path = normalize(raw)
  if (!path.startsWith('/') || path === '/' || path.startsWith('/../') || path === '/..') return null
  return path
}

export function servedAssetKind(path) {
  if (path === '/') return 'index'
  if (/\.css$/i.test(path)) return 'style'
  if (/\.m?js$/i.test(path)) return 'script'
  return null
}

function containedFile(assetRoot, rel) {
  const abs = resolve(assetRoot, rel)
  const inside = relative(assetRoot, abs)
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) return null
  return abs
}

function diskFile(assetRoot, aliases, item) {
  if (Object.hasOwn(aliases, item.path)) return aliases[item.path]
  return containedFile(assetRoot, item.file)
}

function childAssets(item, source) {
  if (item.kind === 'index') {
    return htmlAssetRefs(source).flatMap(ref => {
      const path = resolveServedAsset('/', ref.specifier)
      return path ? [{ path, kind: ref.kind }] : []
    })
  }
  if (item.kind !== 'script') return []
  return esmAssetSpecifiers(source).flatMap(specifier => {
    const path = resolveServedAsset(item.path, specifier)
    const kind = path ? servedAssetKind(path) : null
    return path && kind && kind !== 'index' ? [{ path, kind }] : []
  })
}

function existingChild(assetRoot, aliases, seen, pending, ref) {
  const file = relativeFile(ref.path)
  const item = { path: ref.path, file, kind: ref.kind }
  if (seen.has(ref.path) || pending.some(row => row.path === ref.path)) return []
  const abs = diskFile(assetRoot, aliases, item)
  if (!abs || !existsSync(abs)) return []
  return [item]
}

function visitAssets(assetRoot, aliases, pending, seen, digestBytes) {
  if (pending.length === 0) return [...seen.values()]
  const [item, ...rest] = pending
  if (seen.has(item.path)) return visitAssets(assetRoot, aliases, rest, seen, digestBytes)
  const abs = diskFile(assetRoot, aliases, item)
  const bytes = abs && existsSync(abs) ? readFileSync(abs) : null
  const row = bytes == null ? { ...item, missing: true } : { ...item, sha256: digestBytes(bytes) }
  const seenNext = new Map(seen).set(item.path, row)
  const extra = bytes == null
    ? []
    : childAssets(item, bytes.toString('utf8')).flatMap(ref => existingChild(assetRoot, aliases, seenNext, rest, ref))
  return visitAssets(assetRoot, aliases, [...rest, ...extra], seenNext, digestBytes)
}

export function hashReachableAssets({ assetRoot, roots, digestBytes, aliases = SHARED_MODULES }) {
  return visitAssets(assetRoot, aliases, roots.map(row => ({ ...row })), new Map(), digestBytes)
}
