import { createHash } from 'node:crypto'
import { fetchWithPolicy } from './http.mjs'

const sha = (value) => createHash('sha256').update(value, 'utf8').digest('hex')

function isCloud(config) {
  try {
    return new URL(config?.baseUrl ?? '').hostname.endsWith('atlassian.net')
  } catch {
    return false
  }
}

function authHeaders(config) {
  if (config.authType === 'bearer') return { Authorization: `Bearer ${config.token}` }
  return { Authorization: `Basic ${Buffer.from(`${config.email}:${config.token}`).toString('base64')}` }
}

function v2Url(config, path, params = {}) {
  const url = new URL(`${config.baseUrl}/wiki/api/v2${path}`)
  for (const [key, value] of Object.entries(params)) {
    if (value != null) url.searchParams.set(key, String(value))
  }
  return url.toString()
}

function unsupported(requestedVersion = null) {
  return {
    status: 'unsupported-format', reason: 'unsupported-provider', requestedVersion,
    resolvedVersion: null, body: null, pageCreatedAt: null, versionAvailableAt: null,
    responseDigest: null, requestCount: 0,
  }
}

function failed({ status, reason, version, requestCount = 1, extra = {} }) {
  return {
    status, reason, requestedVersion: version, resolvedVersion: null, body: null,
    pageCreatedAt: null, versionAvailableAt: null, responseDigest: null, requestCount, ...extra,
  }
}

export async function getPageVersionContent({
  config, pageId, version, fetchImpl = fetch, signal,
} = {}) {
  if (!isCloud(config)) return unsupported(version ?? null)
  const retrievedAt = new Date().toISOString()
  const url = v2Url(config, `/pages/${pageId}`, { version, 'body-format': 'storage' })
  const response = await fetchWithPolicy(url, { headers: authHeaders(config), signal, fetchImpl })
  if (response.status === 404) {
    return failed({ status: 'historical-version-unavailable', reason: 'not-retained', version })
  }
  if (!response.ok) {
    const status = response.status === 401 || response.status === 403 ? 'permission-denied' : 'unreachable'
    return failed({ status, reason: `http-${response.status}`, version })
  }
  const payload = await response.json()
  const responseDigest = sha(JSON.stringify(payload))
  const resolved = payload?.version?.number ?? null
  if (Number(resolved) !== Number(version)) {
    return {
      status: 'identity-unresolved', reason: 'resolved-version-mismatch', requestedVersion: version,
      resolvedVersion: resolved, body: null, pageCreatedAt: payload?.createdAt ?? null,
      versionAvailableAt: null, responseDigest, requestCount: 1, retrievedAt,
    }
  }
  const text = payload?.body?.storage?.value ?? null
  if (text == null) {
    return failed({
      status: 'historical-version-unavailable', reason: 'missing-body', version,
      extra: {
        resolvedVersion: resolved, pageCreatedAt: payload?.createdAt ?? null,
        versionAvailableAt: payload?.version?.createdAt ?? null, responseDigest,
      },
    })
  }
  return {
    status: 'captured', reason: null, requestedVersion: version, resolvedVersion: resolved,
    pageCreatedAt: payload.createdAt ?? null, versionAvailableAt: payload.version?.createdAt ?? null,
    retrievedAt,
    body: {
      format: 'confluence-storage', text, digest: sha(text),
      byteLength: Buffer.byteLength(text, 'utf8'),
    },
    responseDigest, requestCount: 1,
    query: { method: 'GET', path: `/wiki/api/v2/pages/${pageId}`, version, bodyFormat: 'storage' },
  }
}

export async function listPageVersions({
  config, pageId, fetchImpl = fetch, signal, budget = {},
} = {}) {
  if (!isCloud(config)) {
    return { status: 'unsupported-format', reason: 'unsupported-provider', versions: [], requestCount: 0 }
  }
  const versions = []
  const seen = new Set()
  const maxPages = budget.maxPages ?? 8
  const maxRequests = budget.maxRequests ?? 8
  let cursor = null
  let requestCount = 0
  let pageCount = 0
  for (;;) {
    if (cursor != null && seen.has(cursor)) {
      return {
        versions, status: 'truncated', reason: 'continuation-cycle', truncated: true,
        requestCount, pageCount, continuation: { cursor },
      }
    }
    if (pageCount >= maxPages || requestCount >= maxRequests) {
      return {
        versions, status: 'truncated',
        reason: pageCount >= maxPages ? 'max-pages' : 'max-requests',
        truncated: true, requestCount, pageCount, continuation: { cursor },
      }
    }
    if (cursor != null) seen.add(cursor)
    requestCount += 1
    const url = v2Url(config, `/pages/${pageId}/versions`, cursor ? { cursor } : {})
    const response = await fetchWithPolicy(url, { headers: authHeaders(config), signal, fetchImpl })
    if (!response.ok) {
      return { versions, status: 'unreachable', reason: `http-${response.status}`, requestCount, pageCount }
    }
    const payload = await response.json()
    pageCount += 1
    versions.push(...(payload.results ?? []).map((row) => ({
      number: row.number, createdAt: row.createdAt,
    })))
    const next = payload?._links?.next
    if (!next) {
      return { versions, status: 'captured', truncated: false, requestCount, pageCount, continuation: null }
    }
    cursor = new URL(next, config.baseUrl).searchParams.get('cursor') ?? next
  }
}
