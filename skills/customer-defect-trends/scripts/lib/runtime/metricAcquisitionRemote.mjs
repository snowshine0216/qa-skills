import { getPageVersionContent, listPageVersions } from '../../../../../lib/confluence/version-content.mjs'
import { sha256Hex } from '../evidence/identity.mjs'
import { confluenceReceipt } from './metricAcquisitionReceipts.mjs'
import { matchedCutoffs, selectPageVersion, verifyHistoricalManifest } from './metricAcquisitionSelect.mjs'

const listed = (value) => (Array.isArray(value) ? value : [])

function historyStatus(result) {
  if (result?.reason === 'http-403' || result?.reason === 'http-401') return { status: 'permission-denied', reason: result.reason }
  if (result?.reason === 'http-404') return { status: 'historical-version-unavailable', reason: 'searched-unavailable' }
  if (result?.status === 'unsupported-format') return { status: 'unsupported-format', reason: 'unsupported-provider' }
  if (result?.status === 'truncated' || result?.truncated === true) return { status: 'truncated', reason: result.reason ?? 'pagination-budget-exhausted' }
  if (result?.status === 'captured') return { status: 'captured', reason: null }
  return { status: 'unreachable', reason: result?.reason ?? 'unreachable' }
}

function failureReceipt({ page, error, clock }) {
  const reason = error?.message ?? String(error)
  const status = reason === 'redirect-blocked' || reason === 'retry-blocked' ? 'truncated' : 'unreachable'
  return confluenceReceipt({
    page, status, reason, requestCount: 0, pageCount: 0, continuation: null, version: null,
    contentDigests: [], clock, nextAction: 'bounded-retry-or-next-proposal',
  })
}

async function readCutoff({ page, readFile }) {
  const path = page.versionSelection?.cutoffInput?.path
  if (!path) return { cutoffs: [], digest: null }
  const bytes = await readFile(path)
  const digest = verifyHistoricalManifest({ bytes, path })
  const parsed = JSON.parse(bytes.toString('utf8'))
  return { cutoffs: matchedCutoffs({ manifest: parsed, page }), digest }
}

async function historyFor({ page, config, fetchImpl, signal, clock }) {
  const listedVersions = await listPageVersions({
    config, pageId: page.pageId, fetchImpl, signal, budget: { maxPages: 1, maxRequests: 1 },
  })
  const mapped = historyStatus(listedVersions)
  return {
    listedVersions, mapped,
    receipt: confluenceReceipt({
      page, status: mapped.status, reason: mapped.reason,
      requestCount: listedVersions.requestCount ?? 1, pageCount: listedVersions.pageCount ?? 0,
      continuation: listedVersions.continuation ?? null, version: null, contentDigests: [], clock,
      nextAction: listedVersions.continuation ? 'retain-cursor-no-follow' : null,
    }),
  }
}

async function bodyFor({ page, config, fetchImpl, signal, selection, clock, sources }) {
  if (selection.version == null) {
    return confluenceReceipt({
      page, status: 'identity-unresolved', reason: 'no-version-selection', requestCount: 0,
      pageCount: 0, continuation: null, version: null, contentDigests: [], clock,
      nextAction: 'resolve-cutoff-or-history',
    })
  }
  const captured = await getPageVersionContent({
    config, pageId: page.pageId, version: selection.version.number, fetchImpl, signal,
  })
  if (captured.status !== 'captured') {
    return confluenceReceipt({
      page, status: captured.status === 'permission-denied' ? 'permission-denied' : captured.status,
      reason: captured.reason, requestCount: captured.requestCount ?? 1, pageCount: 1,
      continuation: null, version: selection.version.number, contentDigests: [], clock,
    })
  }
  const text = captured.body?.text ?? ''
  sources.push({ digest: captured.body.digest, sourceKind: 'confluence-page', body: text, pageId: page.pageId })
  return confluenceReceipt({
    page, status: 'captured', reason: null, requestCount: captured.requestCount ?? 1, pageCount: 1,
    continuation: selection.pending?.length ? { pendingVersions: selection.pending } : null,
    version: selection.version.number, clock,
    contentDigests: [{
      representation: 'confluence-storage', contentDigest: captured.body.digest,
      byteLength: captured.body.byteLength, wireBytesDigest: null, sanitizedDerivativeDigest: null,
    }],
  })
}

export async function acquireConfluencePages({
  pages, config, fetchImpl, clock, readFile, sources = [],
} = {}) {
  const receipts = []
  for (const page of listed(pages)) {
    try {
      const cutoff = await readCutoff({ page, readFile })
      const history = await historyFor({ page, config, fetchImpl, signal: AbortSignal.timeout(15000), clock })
      receipts.push(history.receipt)
      if (history.mapped.status === 'permission-denied' || history.mapped.status === 'historical-version-unavailable'
        || history.mapped.status === 'unsupported-format' || history.mapped.status === 'unreachable') continue
      const selection = selectPageVersion({ versions: history.listedVersions.versions, cutoffs: cutoff.cutoffs })
      receipts.push(await bodyFor({ page, config, fetchImpl, signal: AbortSignal.timeout(15000), selection, clock, sources }))
    } catch (error) {
      receipts.push(failureReceipt({ page, error, clock }))
    }
  }
  return receipts
}
