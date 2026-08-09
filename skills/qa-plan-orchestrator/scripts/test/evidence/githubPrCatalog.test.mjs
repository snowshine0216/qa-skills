import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { buildGithubPrCatalog } from '../../lib/evidence/githubPrCatalog.mjs'
import { validateGithubPrCatalog } from '../../lib/evidence/githubPrCatalogValidation.mjs'

const diff = { content: 'diff --git a/file b/file\n+one complete patch\n' }
const DIGEST = createHash('sha256').update(diff.content).digest('hex')
const jiraInventory = {
  rows: [
    { key: 'FEAT-1', type: 'Feature', excluded: false },
    { key: 'STORY-2', type: 'Story', excluded: false },
    { key: 'DEF-3', type: 'Defect', excluded: false },
  ],
}

const completeSearch = (key, candidateIds) => ({
  key,
  status: 'complete',
  candidateIds,
  query: { surface: 'pull_request_title_body_commit_branch', value: key },
  sourceUrl: `https://github.com/search?q=${encodeURIComponent(key)}`,
  capturedAt: '2026-08-09T00:00:00.000Z',
  fetch: { status: 'complete', completedAt: '2026-08-09T00:00:00.000Z' },
  resultCount: candidateIds.length,
})

const canonicalJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

const metadataFor = (keys, number = 10) => ({
  repository: 'example/product',
  number,
  url: `https://github.com/example/product/pull/${number}`,
  title: `Implement ${keys.join(' and ')}`,
  body: keys.slice(1).map((key) => `Also resolves ${key}.`).join(' '),
  headRefName: `feature/${keys.join('-and-')}`,
  baseRefName: 'main',
  commits: [{ oid: String(number).padStart(40, '0'), message: `${keys.join(' ')} implementation` }],
  linkedJiraComments: [],
})

const completeFor = (capturedMetadata) => ({
  status: 'complete',
  metadataDigest: createHash('sha256').update(canonicalJson(capturedMetadata)).digest('hex'),
  diffDigest: DIGEST,
})

const metadata = metadataFor(['STORY-2'])
const mixedMetadata = metadataFor(['STORY-2', 'DEF-3'], 11)
const forgedMetadata = metadataFor(['STORY-2', 'DEF-3', 'LATE-4'], 12)
const complete = completeFor(metadata)

const proofMetadata = {
  repository: 'example/product',
  number: 77,
  url: 'https://github.com/example/product/pull/77',
  title: 'Implement STORY-2 sorting',
  body: 'Also resolves DEF-3 for the same path.',
  headRefName: 'feature/STORY-2-and-DEF-3',
  baseRefName: 'main',
  commits: [{ oid: '1'.repeat(40), message: 'STORY-2 implementation; DEF-3 regression fix' }],
  linkedJiraComments: [],
}

const proofFetch = {
  status: 'complete',
  metadataDigest: createHash('sha256').update(canonicalJson(proofMetadata)).digest('hex'),
  diffDigest: DIGEST,
}

describe('GitHub PR catalog', () => {
  it('requires one completed search row per searchable key and retains only eligible merged PRs', () => {
    const result = buildGithubPrCatalog({
      jiraInventory,
      searchLedger: [
        completeSearch('FEAT-1', []),
        completeSearch('STORY-2', ['PR-10', 'PR-11', 'PR-12']),
      ],
      candidates: [
        { id: 'PR-10', matchedKeys: ['STORY-2'], keyTypes: { 'STORY-2': 'Story' }, state: 'merged', fetchStatus: complete, metadata, diff: { ...diff, sha256: DIGEST } },
        { id: 'PR-11', matchedKeys: ['STORY-2', 'DEF-3'], keyTypes: { 'STORY-2': 'Story', 'DEF-3': 'Defect' }, state: 'merged', fetchStatus: completeFor(mixedMetadata), metadata: mixedMetadata },
        { id: 'PR-12', matchedKeys: ['STORY-2'], keyTypes: { 'STORY-2': 'Story' }, state: 'open', fetchStatus: complete, metadata },
      ],
    })

    expect(result.catalog.map((entry) => entry.id)).toEqual(['PR-10'])
    expect(result.excludedLedger.map((entry) => entry.id)).toEqual(['PR-11', 'PR-12'])
    expect(validateGithubPrCatalog({ jiraInventory, ...result })).toEqual({ ok: true, failures: [] })
  })

  it('uses Jira inventory types and cutoff eligibility instead of candidate-supplied types', () => {
    const result = buildGithubPrCatalog({
      jiraInventory: {
        rows: [
          { key: 'STORY-2', type: 'Story', excluded: false },
          { key: 'DEF-3', type: 'Defect', excluded: false },
          { key: 'LATE-4', type: 'Story', excluded: true },
        ],
      },
      searchLedger: [completeSearch('STORY-2', ['PR-forged'])],
      candidates: [{
        id: 'PR-forged',
        matchedKeys: ['STORY-2', 'DEF-3', 'LATE-4'],
        keyTypes: { 'STORY-2': 'Story', 'DEF-3': 'Story', 'LATE-4': 'Task' },
        state: 'merged', fetchStatus: completeFor(forgedMetadata), metadata: forgedMetadata, diff: { ...diff, sha256: DIGEST },
      }],
    })

    expect(result.catalog).toEqual([])
    expect(result.excludedLedger[0]).toMatchObject({ id: 'PR-forged', generatorVisible: false })
    expect(validateGithubPrCatalog({
      jiraInventory: {
        rows: [
          { key: 'STORY-2', type: 'Story', excluded: false },
          { key: 'DEF-3', type: 'Defect', excluded: false },
          { key: 'LATE-4', type: 'Story', excluded: true },
        ],
      },
      ...result,
    }).ok).toBe(true)
  })

  it('fails closed for an unresolved Jira type, incomplete key search, missing included diff, or a PR without a ledger disposition', () => {
    const result = buildGithubPrCatalog({
      jiraInventory: { rows: [...jiraInventory.rows, { key: 'EPIC-4', type: 'Epic', excluded: false }] },
      searchLedger: [completeSearch('FEAT-1', []), { ...completeSearch('STORY-2', ['PR-10']), status: 'incomplete' }],
      candidates: [
        { id: 'PR-10', matchedKeys: ['STORY-2'], keyTypes: { 'STORY-2': 'Story' }, state: 'merged', fetchStatus: complete, metadata, diff: { ...diff, sha256: DIGEST } },
      ],
    })
    const malformed = {
      ...result,
      catalog: [{ ...result.catalog[0], diff: undefined }],
      excludedLedger: [],
    }

    const validation = validateGithubPrCatalog({ jiraInventory: { rows: [...jiraInventory.rows, { key: 'EPIC-4', type: 'Epic', excluded: false }] }, ...malformed })
    expect(validation.ok).toBe(false)
    expect(validation.failures.join('\n')).toMatch(/unresolved Jira key types|search ledger|complete metadata and diff|missing deterministic disposition/)
  })

  it('rejects blank ledger rows and included diffs whose bytes do not match both SHA-256 digests', () => {
    const result = buildGithubPrCatalog({
      jiraInventory,
      searchLedger: [completeSearch('FEAT-1', []), completeSearch('STORY-2', ['PR-10'])],
      candidates: [{ id: 'PR-10', matchedKeys: ['STORY-2'], keyTypes: { 'STORY-2': 'Story' }, state: 'merged', fetchStatus: complete, metadata, diff: { ...diff, sha256: DIGEST } }],
    })
    const validation = validateGithubPrCatalog({
      jiraInventory,
      ...result,
      searchLedger: [...result.searchLedger, { status: 'complete', candidateIds: [] }],
      catalog: [{ ...result.catalog[0], diff: { content: 'truncated', sha256: DIGEST } }],
    })

    expect(validation.ok).toBe(false)
    expect(validation.failures.join('\n')).toMatch(/missing or invalid key|diff digest does not match/)
  })

  it('rejects a completed key search that omits its discovered candidate from the disposition ledgers', () => {
    const result = buildGithubPrCatalog({
      jiraInventory,
      searchLedger: [completeSearch('FEAT-1', []), completeSearch('STORY-2', [])],
      candidates: [{ id: 'PR-10', matchedKeys: ['STORY-2'], state: 'merged', fetchStatus: complete, metadata, diff: { ...diff, sha256: DIGEST } }],
    })
    expect(validateGithubPrCatalog({ jiraInventory, ...result }).ok).toBe(false)
  })

  it('rejects a fabricated empty complete row without deterministic query, source, capture, fetch, and count provenance', () => {
    const result = buildGithubPrCatalog({
      jiraInventory,
      searchLedger: [
        completeSearch('FEAT-1', []),
        { key: 'STORY-2', status: 'complete', candidateIds: [] },
      ],
      candidates: [],
    })

    const validation = validateGithubPrCatalog({ jiraInventory, ...result })
    expect(validation.ok).toBe(false)
    expect(validation.failures.join('\n')).toMatch(/query|source URL|capture timestamp|fetch|result count/)
  })

  it('rejects result counts that do not equal the candidate IDs captured by the exact query', () => {
    const result = buildGithubPrCatalog({
      jiraInventory,
      searchLedger: [completeSearch('FEAT-1', []), { ...completeSearch('STORY-2', []), resultCount: 1 }],
      candidates: [],
    })

    expect(validateGithubPrCatalog({ jiraInventory, ...result }).failures.join('\n')).toMatch(/result count/)
  })

  it('rejects hostile and wrong-key URLs even when a search row claims it completed empty', () => {
    for (const sourceUrl of [
      'https://example.invalid/search?q=STORY-2',
      'https://github.com/search?q=FEAT-1',
      'https://github.com/issues?q=STORY-2',
      'https://github.com/search?q=STORY-20',
      'https://github.com:443/search?q=STORY-2',
      'https://github.com:444/search?q=STORY-2',
      'https://github.com/search?q=STORY-2&q=FEAT-1',
    ]) {
      const result = buildGithubPrCatalog({
        jiraInventory,
        searchLedger: [completeSearch('FEAT-1', []), { ...completeSearch('STORY-2', []), sourceUrl }],
        candidates: [],
      })

      expect(validateGithubPrCatalog({ jiraInventory, ...result }).failures.join('\n')).toMatch(/source URL/)
    }
  })

  it('rejects a mixed PR whose captured metadata proves a retained defect key omitted from matchedKeys', () => {
    const validation = validateGithubPrCatalog({
      jiraInventory,
      searchLedger: [completeSearch('FEAT-1', []), completeSearch('STORY-2', ['PR-hostile'])],
      catalog: [{
        id: 'PR-hostile', matchedKeys: ['STORY-2'], keyTypes: { 'STORY-2': 'Story' },
        state: 'merged', fetchStatus: proofFetch, metadata: proofMetadata,
        diff: { ...diff, sha256: DIGEST }, disposition: 'included', generatorVisible: true,
      }],
      excludedLedger: [],
    })

    expect(validation.ok).toBe(false)
    expect(validation.failures.join('\n')).toMatch(/matchedKeys|captured metadata|Jira key membership/i)
  })

  it('rejects metadata-derived Jira keys that have no authoritative inventory type', () => {
    const unknownMetadata = metadataFor(['STORY-2', 'UNKNOWN-9'], 99)
    const excluded = {
      id: 'PR-unknown', matchedKeys: ['STORY-2', 'UNKNOWN-9'],
      keyTypes: { 'STORY-2': 'Story' }, state: 'merged',
      fetchStatus: completeFor(unknownMetadata), metadata: unknownMetadata,
      disposition: 'excluded_unresolved_key_type', generatorVisible: false,
    }
    const validation = validateGithubPrCatalog({
      jiraInventory,
      searchLedger: [completeSearch('FEAT-1', []), completeSearch('STORY-2', ['PR-unknown'])],
      catalog: [], excludedLedger: [excluded],
    })

    expect(validation.ok).toBe(false)
    expect(validation.failures.join('\n')).toMatch(/untyped|unresolved.*UNKNOWN-9|UNKNOWN-9.*inventory/i)
  })
})
