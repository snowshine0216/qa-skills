import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeFileAtomicExclusive, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { canonicalJson } from '../classification/digest.mjs'
import { sha256Hex } from '../evidence/identity.mjs'

export const BUDGET_SCHEMA_VERSION = 'customer-defect-trends-case-acquisition-budget/v1'
const GITHUB_KINDS = new Set(['search', 'metadata', 'files', 'github-search', 'github-pr', 'github-files'])
const fail = (message) => { throw new Error(message) }
const listed = (value) => (Array.isArray(value) ? value : [])

export const PRODUCTION_CASE_ACQUISITION_BUDGET = Object.freeze({
  schemaVersion: BUDGET_SCHEMA_VERSION,
  pilotKeys: Object.freeze([
    'BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942',
  ]),
  requestCeiling: 90,
  elapsedMs: 900000,
  concurrency: 1,
  retryCeiling: 1,
  jiraCeiling: 48,
  githubCeiling: 42,
  commentPageSize: 100,
  commentPageCeiling: 3,
  maxSourceIssues: 6,
  maxUniquePrs: 12,
  filePageSize: 100,
  filePageCeiling: 2,
  searchPageSize: 100,
  searchPageCeiling: 1,
  maxSearchPages: 6,
  repositories: Object.freeze([
    Object.freeze({ host: 'github.com', owner: 'mstr-kiai', repo: 'web-dossier' }),
  ]),
})

const NUMBERS = Object.freeze([
  'requestCeiling', 'elapsedMs', 'concurrency', 'retryCeiling', 'jiraCeiling', 'githubCeiling',
  'commentPageSize', 'commentPageCeiling', 'maxSourceIssues', 'maxUniquePrs', 'filePageSize',
  'filePageCeiling', 'searchPageSize', 'searchPageCeiling', 'maxSearchPages',
])

export function validateCaseAcquisitionBudget(budget) {
  if (budget?.schemaVersion !== BUDGET_SCHEMA_VERSION) fail('invalid acquisition budget schema')
  if (!Array.isArray(budget.pilotKeys) || budget.pilotKeys.length === 0) fail('pilotKeys required')
  for (const field of NUMBERS) {
    if (!Number.isFinite(budget[field])) fail(`budget.${field} must be numeric`)
  }
  return budget
}

function parsedBudget(value) {
  if (value?.schemaVersion === 'customer-defect-trends-case-acquisition-budget/v2'
    && value.mode === 'historical-tests') {
    return value
  }
  return validateCaseAcquisitionBudget(value)
}

export async function loadCaseAcquisitionBudget({ budgets, budgetFile } = {}) {
  if (budgets != null) return parsedBudget(budgets)
  if (typeof budgetFile !== 'string' || budgetFile === '') fail('budget file required')
  return parsedBudget(JSON.parse(await readFile(budgetFile, 'utf8')))
}

export function budgetDigest(budget) {
  return sha256Hex(canonicalJson(validateCaseAcquisitionBudget(budget)))
}

function deny(reason, requestCount, continuation) {
  return Object.freeze({ allowed: false, reason, requestCount, continuation })
}

export function createRequestBudget({ limits, now = Date.now } = {}) {
  const startedAt = now()
  const charges = []
  let requestCount = 0
  let jiraCount = 0
  let githubCount = 0
  const snapshot = () => Object.freeze({
    requestCount, jiraCount, githubCount, charges: [...charges],
  })
  function charge({ kind, page = 1, isRetry = false, provider } = {}) {
    const resolved = provider ?? (GITHUB_KINDS.has(kind) ? 'github' : 'jira')
    if (now() - startedAt >= limits.elapsedMs) return deny('elapsed-ceiling', requestCount)
    if (kind === 'jira-comments' && page > limits.commentPageCeiling) {
      return deny('comment-page-ceiling', requestCount, { nextPage: page })
    }
    if (kind === 'search' && page > limits.searchPageCeiling) {
      return deny('search-page-ceiling', requestCount, { nextPage: page })
    }
    if (kind === 'files' && page > limits.filePageCeiling) {
      return deny('file-page-ceiling', requestCount, { nextPage: page })
    }
    if (requestCount >= limits.requestCeiling) return deny('request-ceiling', requestCount)
    if (resolved === 'jira' && jiraCount >= limits.jiraCeiling) return deny('jira-ceiling', requestCount)
    if (resolved === 'github' && githubCount >= limits.githubCeiling) return deny('github-ceiling', requestCount)
    requestCount += 1
    if (resolved === 'jira') jiraCount += 1
    else githubCount += 1
    const entry = Object.freeze({ kind, page, isRetry, provider: resolved, requestCount })
    charges.push(entry)
    return Object.freeze({ allowed: true, requestCount, reason: null })
  }
  return { charge, snapshot }
}

export function buildCaseAcquisitionManifest({
  runId, keys, budget, expectedContext, repositories, sourceKeys, startedAt,
  adapterVersion = 'case-acquisition-sources/v1',
} = {}) {
  const valid = validateCaseAcquisitionBudget(budget)
  return Object.freeze({
    schemaVersion: 'customer-defect-trends-case-acquisition-manifest/v1',
    runId,
    keys: [...keys],
    expectedContext: expectedContext ?? null,
    budget: valid,
    budgetDigest: budgetDigest(valid),
    startedAt,
    adapterVersion,
    repositories: listed(repositories ?? valid.repositories),
    sourceKeys: listed(sourceKeys),
    continuation: null,
  })
}

export const sourceCacheKey = (kind, identity) => `${kind}::${identity}`

export function captureDigestRow(capture) {
  if (capture == null) return null
  return {
    representation: capture.representation, contentDigest: capture.contentDigest,
    byteLength: capture.byteLength, wireBytesDigest: null,
    sanitizedDerivativeDigest: capture.sanitizedDerivativeDigest ?? null,
  }
}

export async function persistSourceCapture(root, family, capture) {
  if (capture == null) return null
  const bytes = capture.bytes ?? capture.stdout ?? ''
  try {
    await writeFileAtomicExclusive(join(root, 'source', family, capture.contentDigest), bytes)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  return capture.contentDigest
}

export async function cachedSource(cache, kind, identity, fetch) {
  const key = sourceCacheKey(kind, identity)
  if (cache.has(key)) return cache.get(key)
  const row = await fetch()
  cache.set(key, row)
  return row
}

export async function preloadSourceCache(root) {
  const index = await readJson(join(root, 'source-index.json'), { entries: [] })
  const cache = new Map()
  for (const entry of listed(index.entries)) {
    try {
      const bytes = await readFile(join(root, 'source', entry.sourceKind, entry.contentDigest), 'utf8')
      if (sha256Hex(bytes) !== entry.contentDigest) continue
      const parsed = JSON.parse(bytes)
      cache.set(sourceCacheKey(entry.sourceKind, entry.sourceIdentity), {
        reused: true, limit: false, capture: { ...entry, bytes, stdout: bytes },
        issue: parsed, walked: parsed, comments: parsed.comments, items: parsed.items ?? [],
        incomplete_results: parsed.incomplete_results, total_count: parsed.total_count,
        serverHasMore: parsed.incomplete_results === true, complete: parsed.complete === true,
        pageCount: parsed.pageCount,
      })
    } catch { /* unverified captures are not reused */ }
  }
  return cache
}

export function sourceIndexEntries(cache, dependentCaseKeysFor) {
  return [...cache.entries()].flatMap(([key, row]) => {
    const split = key.indexOf('::')
    const capture = row.capture ?? row.meta?.capture
    if (capture?.contentDigest == null) return []
    const sourceIdentity = key.slice(split + 2)
    return [{
      sourceKind: key.slice(0, split), sourceIdentity, requestedVersion: null, resolvedVersion: null,
      contentDigest: capture.contentDigest, representation: capture.representation,
      byteLength: capture.byteLength, wireBytesDigest: null,
      sanitizedDerivativeDigest: capture.sanitizedDerivativeDigest ?? null,
      receiptIds: [], dependentCaseKeys: dependentCaseKeysFor(sourceIdentity),
    }]
  })
}

export async function writeSourceIndex(root, entries) {
  await writeJsonAtomic(join(root, 'source-index.json'), {
    schemaVersion: 'customer-defect-trends-source-index/v1', entries,
  })
}
