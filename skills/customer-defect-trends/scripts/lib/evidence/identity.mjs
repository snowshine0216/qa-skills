import { createHash } from 'node:crypto'
import { SOURCE_KINDS } from './schema.mjs'

export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

export function nonempty(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function isoNow(now) {
  if (typeof now === 'function') return now()
  if (typeof now === 'string') return now
  return new Date().toISOString()
}

export function createSourceIdentity({
  kind,
  origin,
  id,
  version = null,
  digest = null,
  retrievedAt,
  availableAt = null,
}) {
  if (!SOURCE_KINDS.includes(kind)) throw new Error(`unknown source kind: ${kind}`)
  return Object.freeze({
    kind,
    origin,
    id,
    version,
    digest,
    retrievedAt,
    availableAt,
  })
}

export function captureKey(identity) {
  return [identity.kind, identity.id, identity.version ?? '', identity.digest ?? ''].join('\u001f')
}

export function parseViewPlanLink(url) {
  try {
    const parsed = new URL(String(url))
    if (parsed.pathname.includes('..')) return null
    const key = parsed.searchParams.get('key')
    if (!key || key.includes('..') || key.includes('/') || key.includes('\\')) return null
    return { origin: parsed.origin, key }
  } catch {
    return null
  }
}
