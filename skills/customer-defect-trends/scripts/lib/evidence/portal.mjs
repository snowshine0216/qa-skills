import { completeStatus, unavailableStatus } from './completeness.mjs'
import { createSourceIdentity, isoNow, parseViewPlanLink, sha256Hex } from './identity.mjs'

export { parseViewPlanLink }

const FORBIDDEN_HEADER = /^(authorization|cookie|set-cookie)$/i

export function assertSafePortalGet({ origin, key, headers, allowedOrigins }) {
  if (!(allowedOrigins ?? []).includes(origin)) {
    throw new Error(`portal origin not allowed: ${origin}`)
  }
  const value = String(key ?? '')
  if (!value || value.includes('..') || value.includes('/') || value.includes('\\')) {
    throw new Error('portal key rejected: path traversal')
  }
  const bad = Object.keys(headers ?? {}).find((name) => FORBIDDEN_HEADER.test(name))
  if (bad) throw new Error(`portal credential header rejected: ${bad}`)
}

export function portalMarkdownUrl(origin, key) {
  return `${origin}/api/plan?key=${encodeURIComponent(key)}`
}

async function readBody(response) {
  if (typeof response?.text === 'function') return response.text()
  return String(response?.body ?? '')
}

export async function fetchPortalPlan({
  origin,
  key,
  fetch,
  allowedOrigins,
  now,
  headers = {},
  mtime = null,
}) {
  assertSafePortalGet({ origin, key, headers, allowedOrigins })
  const retrievedAt = isoNow(now)
  const response = await fetch(portalMarkdownUrl(origin, key), { method: 'GET' })
  const text = await readBody(response)
  const ok = response?.ok !== false && (response?.status ?? 200) < 400
  const identity = createSourceIdentity({
    kind: 'portal',
    origin,
    id: key,
    version: null,
    digest: ok ? sha256Hex(text) : null,
    retrievedAt,
    availableAt: null,
  })
  if (!ok) {
    return {
      identity,
      completeness: unavailableStatus({ reason: `portal-status-${response?.status ?? 'error'}` }),
      text: null,
      mtime,
    }
  }
  return {
    identity,
    completeness: completeStatus('portal-markdown'),
    text,
    mtime,
  }
}
