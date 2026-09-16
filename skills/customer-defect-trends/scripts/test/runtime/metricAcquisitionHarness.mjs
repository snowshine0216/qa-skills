import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

export const SECRET = 'sk-live-secret-confluence'
export const PAGE_IDS = Object.freeze(['5466423374', '6619136038', '6564085774'])
const sha = (value) => createHash('sha256').update(value).digest('hex')

export function writeBytes(path, body) {
  mkdirSync(dirname(path), { recursive: true })
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : `${JSON.stringify(body)}\n`)
  writeFileSync(path, bytes)
  return { path, digest: sha(bytes), bytes }
}

function remoteQuery(pageId, sourceKey, cutoffPath) {
  return {
    pageId, sourceKey, candidateKind: 'QA-plan candidate',
    history: {
      method: 'GET', path: `/wiki/api/v2/pages/${pageId}/versions`, query: {},
      adapter: { function: 'listPageVersions', file: 'lib/confluence/version-content.mjs', budget: { maxPages: 1, maxRequests: 1 } },
    },
    versionSelection: {
      cutoffInput: {
        path: cutoffPath, selector: { array: 'cases', filterField: 'source.id', equals: sourceKey },
        caseIdentityField: 'caseKey', cutoffField: 'cutoff.at', cutoffKindField: 'cutoff.kind',
        binding: 'Verify original manifest SHA256 and retain each matched caseKey/source/cutoff.',
      },
    },
    body: {
      method: 'GET', path: `/wiki/api/v2/pages/${pageId}`,
      query: { version: 'exact integer chosen by the preceding version-selection rule', 'body-format': 'storage' },
      adapter: { function: 'getPageVersionContent', file: 'lib/confluence/version-content.mjs' },
    },
  }
}

export function seedProposal(dirs, { includeMissingLocal = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'cdt-s55-acq-'))
  dirs.push(root)
  const outputRoot = join(root, 'first-pass')
  const currentPath = join(root, 'CURRENT.json')
  writeBytes(currentPath, { pointer: 'production-current' })
  const local = writeBytes(join(root, 'local', 'jira-issue.json'), { key: 'BCIN-6936', fields: { summary: 'retained issue' } })
  const cutoffFile = writeBytes(join(root, 'historical-source-manifest.json'), {
    schemaVersion: 'customer-defect-trends-historical-source-manifest/v1',
    cases: [
      { caseKey: 'BCDA-6766', source: { id: 'BCDA-6766' }, cutoff: { at: '2026-01-15T12:00:00.000Z', kind: 'complaint' } },
      { caseKey: 'BCIN-9122', source: { id: 'BCIN-9122' }, cutoff: { at: '2026-01-15T12:00:00.000Z', kind: 'complaint' } },
    ],
  })
  const proposal = {
    schemaVersion: 'cdt-stage5-source-attempt-proposal/v1', status: 'proposed-not-executed',
    localReplay: [
      { path: local.path, sha256: local.digest, sourceKind: 'jira-issue', sourceIdentity: 'BCIN-6936', readMode: 'exact retained bytes; no recursive search' },
      ...(includeMissingLocal ? [{
        path: join(root, 'local', 'missing-adapter.json'), sha256: 'a'.repeat(64), sourceKind: 'exposure-source',
        sourceIdentity: 'exposure-missing', readMode: 'exact retained bytes; no recursive search',
      }] : []),
    ],
    localLimits: { maxFiles: 36, maxFileBytes: 8388608, maxTotalBytes: 134217728, maxDirectoryEntries: 0, maxConversions: 0 },
    remoteEstimate: {
      nominalRequests: 6, maxRequests: 12, maxElapsedMs: 180000, singleRequestTimeoutMs: 15000,
      concurrency: 1, transientRetriesPerRequest: 1, maxRedirects: 0,
      retryEligible: ['HTTP429', 'HTTP5xx'],
      nonRetry: ['permission-denied', 'not-found', 'unsupported-provider', 'identity-unresolved', 'transport-exception'],
    },
    remoteQueries: PAGE_IDS.map((pageId, index) => remoteQuery(pageId, index === 0 ? 'BCDA-6766' : 'BCIN-9122', cutoffFile.path)),
    checkpoint: { id: 'CP5-SOURCES-1', requiredFields: ['independentQAdmission', 'missingAuthority'] },
  }
  return {
    root, outputRoot, currentPath, currentBefore: readFileSync(currentPath, 'utf8'),
    local, originalLocalDigest: local.digest, cutoffFile, manifest: proposal,
    manifestPath: writeBytes(join(root, 'proposal.json'), proposal).path, proposal,
  }
}

export function confluenceConfig() {
  return {
    origin: 'env', baseUrl: 'https://example.atlassian.net', apiPath: '/wiki/rest/api',
    authType: 'basic', email: 'qa@example.invalid', token: SECRET,
  }
}

function jsonResponse(status, body, headers = {}) {
  return {
    status, ok: status >= 200 && status < 300, headers: new Headers(headers),
    json: async () => body, text: async () => JSON.stringify(body),
  }
}

export function scriptedFetch({ events, mode = 'bounded' }) {
  const byUrl = []
  return async (url) => {
    events.push({ type: 'io', url: String(url) })
    const parsed = new URL(url)
    byUrl.push(parsed.pathname)
    if (parsed.pathname.includes('/redirected')) throw new Error('redirect-io-must-not-run')
    if (mode === 'retry-redirect') {
      const count = byUrl.filter((path) => path === parsed.pathname).length
      if (parsed.pathname.endsWith('/versions') && count === 1) return jsonResponse(429, { message: 'retry' }, { 'retry-after': '0' })
      if (parsed.pathname.endsWith('/versions') && count === 2) return jsonResponse(302, {}, { location: '/wiki/redirected-path' })
    }
    if (parsed.pathname.endsWith('/5466423374/versions')) {
      return jsonResponse(200, { results: [{ number: 3, createdAt: '2025-06-01T00:00:00.000Z' }, { number: 4, createdAt: '2026-08-01T00:00:00.000Z' }], _links: { next: '/wiki/api/v2/pages/5466423374/versions?cursor=page-2' } })
    }
    if (parsed.pathname.endsWith('/6619136038/versions')) return jsonResponse(403, { message: 'denied' })
    if (parsed.pathname.endsWith('/6564085774/versions')) return jsonResponse(404, { message: 'missing' })
    if (parsed.pathname === '/wiki/api/v2/pages/5466423374') {
      return jsonResponse(200, {
        id: '5466423374', createdAt: '2025-01-01T00:00:00.000Z',
        version: { number: Number(parsed.searchParams.get('version') ?? 3), createdAt: '2025-06-01T00:00:00.000Z' },
        body: { storage: { value: '<h1>QA plan 5466423374</h1><p>scenario title only</p>' } },
      })
    }
    return jsonResponse(404, { message: 'not-called' })
  }
}

export function existsCurrent(root) {
  try {
    readFileSync(join(root, 'CURRENT.json'))
    return true
  } catch {
    return false
  }
}
