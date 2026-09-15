import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  captureGithubResponse,
  createLiveGithubAdapter,
  readGhPullRequestFilesPage,
  searchGhPullRequestsPage,
  viewGhPullRequestPage,
} from '../../lib/analytics/githubAdapter.mjs'

const MANIFEST = Object.freeze({
  host: 'github.example.com',
  owner: 'mstr-kiai',
  repo: 'web-dossier',
})

const sha256Hex = (bytes) => createHash('sha256').update(bytes).digest('hex')

function memoryBudget({
  maxRequests = 10,
  searchPageCeiling = 1,
  filePageCeiling = 2,
} = {}) {
  const charges = []
  return {
    charges,
    charge({ kind, page = 1, isRetry = false } = {}) {
      if (kind === 'search' && page > searchPageCeiling) {
        return Object.freeze({
          allowed: false,
          reason: 'search-page-ceiling',
          requestCount: charges.length,
          continuation: { nextPage: page },
        })
      }
      if (kind === 'files' && page > filePageCeiling) {
        return Object.freeze({
          allowed: false,
          reason: 'file-page-ceiling',
          requestCount: charges.length,
          continuation: { nextPage: page },
        })
      }
      if (charges.length >= maxRequests) {
        return Object.freeze({
          allowed: false,
          reason: 'request-ceiling',
          requestCount: charges.length,
        })
      }
      const entry = Object.freeze({
        kind,
        page,
        isRetry,
        requestCount: charges.length + 1,
      })
      charges.push(entry)
      return Object.freeze({ allowed: true, requestCount: entry.requestCount })
    },
  }
}

function memoryCapture() {
  const records = []
  return { records, record(entry) { records.push(entry) } }
}

const searchStdout = (page, totalCount = 250) => JSON.stringify({
  total_count: totalCount,
  incomplete_results: false,
  items: [{
    title: `FEAT-1; page-${page}`,
    number: page,
    html_url: 'https://evil.example/other/repo/pull/99',
    repository_url: 'https://api.github.com/repos/other/repo',
  }],
})

const fileRow = (page, index) => ({
  filename: `src/p${page}-${index}.js`,
  sha: `sha-${page}-${index}`,
  status: 'modified',
  additions: 1,
  deletions: 0,
  changes: 1,
})

describe('bounded GitHub case-acquisition transport', () => {
  it('bounded search charges every page and stops before the next request', async () => {
    const calls = []
    const budget = memoryBudget({ maxRequests: 10, searchPageCeiling: 2 })
    const capture = memoryCapture()
    const exec = async (_command, args) => {
      calls.push(args)
      const pageArg = args.find((arg) => String(arg).startsWith('page='))
      const page = Number(String(pageArg).split('=')[1] ?? 1)
      return { stdout: searchStdout(page) }
    }
    const page1 = await searchGhPullRequestsPage({
      exec,
      query: 'FEAT-1',
      page: 1,
      requestBudget: budget,
      sourceCapture: capture,
      sourceManifest: MANIFEST,
    })
    const page2 = await searchGhPullRequestsPage({
      exec,
      query: 'FEAT-1',
      page: 2,
      requestBudget: budget,
      sourceCapture: capture,
      sourceManifest: MANIFEST,
    })
    const page3 = await searchGhPullRequestsPage({
      exec,
      query: 'FEAT-1',
      page: 3,
      requestBudget: budget,
      sourceCapture: capture,
      sourceManifest: MANIFEST,
    })
    expect(calls).toHaveLength(2)
    expect(budget.charges.map((row) => row.kind)).toEqual(['search', 'search'])
    expect(budget.charges.map((row) => row.page)).toEqual([1, 2])
    expect(calls[0]).toEqual([
      'api', '--method', 'GET', 'search/issues',
      '-f', 'q=FEAT-1 is:pr repo:mstr-kiai/web-dossier',
      '-F', 'per_page=100',
      '-F', 'page=1',
    ])
    expect(calls[1]).toEqual([
      'api', '--method', 'GET', 'search/issues',
      '-f', 'q=FEAT-1 is:pr repo:mstr-kiai/web-dossier',
      '-F', 'per_page=100',
      '-F', 'page=2',
    ])
    expect(JSON.stringify(calls)).not.toMatch(/--paginate|--slurp|graphql|search', 'prs/)
    expect(page1.total_count).toBe(250)
    expect(page1.incomplete_results).toBe(false)
    expect(page1.items[0].url).toBe('https://github.example.com/mstr-kiai/web-dossier/pull/1')
    expect(page1.items[0].url).not.toMatch(/evil\.example/)
    expect(page2.page).toBe(2)
    expect(page3.items).toEqual([])
    expect(page3.limit).toBe(true)
    expect(page3.continuation).toMatchObject({ reason: 'search-page-ceiling', nextPage: 3 })
  })

  it('bounded PR metadata capture has no hidden file requests', async () => {
    const calls = []
    const budget = memoryBudget({ maxRequests: 10 })
    const capture = memoryCapture()
    const exec = async (_command, args) => {
      calls.push(args)
      return {
        stdout: JSON.stringify({
          additions: 6,
          deletions: 1,
          changed_files: 250,
          base: { sha: 'base-sha' },
          head: { sha: 'head-sha' },
          merge_commit_sha: 'merge-sha',
          merged_at: '2026-09-01T00:00:00.000Z',
          state: 'closed',
          html_url: 'https://evil.example/mstr-kiai/web-dossier/pull/42',
        }),
      }
    }
    const meta = await viewGhPullRequestPage({
      exec,
      owner: 'mstr-kiai',
      repo: 'web-dossier',
      number: 42,
      requestBudget: budget,
      sourceCapture: capture,
      sourceManifest: MANIFEST,
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]).toEqual(['api', 'repos/mstr-kiai/web-dossier/pulls/42'])
    expect(JSON.stringify(calls[0])).not.toMatch(/files|--paginate|--slurp|graphql|pr', 'view/)
    expect(budget.charges).toEqual([
      expect.objectContaining({ kind: 'metadata', page: 1, requestCount: 1 }),
    ])
    expect(meta.changed_files).toBe(250)
    expect(meta.additions).toBe(6)
    expect(meta.deletions).toBe(1)
    expect(meta.url).toBe('https://github.example.com/mstr-kiai/web-dossier/pull/42')
    expect(meta.url).not.toMatch(/evil\.example/)
    expect(meta.revisions).toEqual({
      base: 'base-sha',
      head: 'head-sha',
      merge: 'merge-sha',
      mergedAt: '2026-09-01T00:00:00.000Z',
      state: 'closed',
    })
    expect(meta.files).toBeUndefined()
  })

  it('GitHub source capture hashes complete stdout before normalization', async () => {
    const stdout = '{\n  "total_count": 0, "incomplete_results": false, "items": []\n}\n'
    const capture = captureGithubResponse(stdout)
    expect(capture.representation).toBe('gh-api-json/v1')
    expect(capture.stdout).toBe(stdout)
    expect(capture.byteLength).toBe(Buffer.byteLength(stdout, 'utf8'))
    expect(capture.contentDigest).toBe(sha256Hex(stdout))
    expect(capture.contentDigest).not.toBe(sha256Hex(JSON.stringify(JSON.parse(stdout))))
    expect(capture.wireBytesDigest).toBeNull()
    const records = memoryCapture()
    const budget = memoryBudget({ maxRequests: 1, searchPageCeiling: 1 })
    await searchGhPullRequestsPage({
      exec: async () => ({ stdout }),
      query: 'FEAT-1',
      page: 1,
      requestBudget: budget,
      sourceCapture: records,
      sourceManifest: MANIFEST,
    })
    expect(records.records[0].capture.contentDigest).toBe(sha256Hex(stdout))
    expect(records.records[0].capture.stdout).toBe(stdout)
  })

  it('bounded file pagination preserves revisions and truthful completeness', async () => {
    const calls = []
    const budget = memoryBudget({ maxRequests: 10, filePageCeiling: 2 })
    const capture = memoryCapture()
    const exec = async (_command, args) => {
      calls.push(args)
      const joined = args.join(' ')
      if (joined.includes('/files')) {
        const page = Number(String(args[1]).match(/[?&]page=(\d+)/)?.[1] ?? 1)
        return { stdout: JSON.stringify(Array.from({ length: 100 }, (_, index) => fileRow(page, index))) }
      }
      return {
        stdout: JSON.stringify({
          additions: 250,
          deletions: 0,
          changed_files: 250,
          base: { sha: 'base-sha' },
          head: { sha: 'head-sha' },
          merge_commit_sha: 'merge-sha',
          merged_at: '2026-09-01T00:00:00.000Z',
          state: 'closed',
        }),
      }
    }
    const github = createLiveGithubAdapter({
      minIntervalMs: 0,
      execFile: exec,
      requestBudget: budget,
      sourceCapture: capture,
      sourceManifest: MANIFEST,
    })
    const diff = await github.fetchPullRequestDiff({
      owner: 'mstr-kiai',
      repo: 'web-dossier',
      number: 42,
    })
    expect(calls).toHaveLength(3)
    expect(calls[0]).toEqual(['api', 'repos/mstr-kiai/web-dossier/pulls/42'])
    expect(calls[1]).toEqual(['api', 'repos/mstr-kiai/web-dossier/pulls/42/files?per_page=100&page=1'])
    expect(calls[2]).toEqual(['api', 'repos/mstr-kiai/web-dossier/pulls/42/files?per_page=100&page=2'])
    expect(JSON.stringify(calls)).not.toMatch(/--paginate|--slurp|graphql|pr', 'view/)
    expect(diff.revisions).toEqual({
      base: 'base-sha',
      head: 'head-sha',
      merge: 'merge-sha',
      mergedAt: '2026-09-01T00:00:00.000Z',
      state: 'closed',
    })
    expect(diff.files).toHaveLength(200)
    expect(diff.files[0]).toMatchObject({ path: 'src/p1-0.js', sha: 'sha-1-0', status: 'modified' })
    expect(diff.changed_files).toBe(250)
    expect(diff.fileInventoryStatus).toMatchObject({
      status: 'partial',
      pageCount: 2,
      itemCount: 200,
      serverHasMore: true,
    })
    expect(diff.fileInventoryStatus.continuation).toMatchObject({
      reason: 'file-page-ceiling',
      nextPage: 3,
    })
    expect(diff.completeness.status).not.toBe('complete')
    const blocked = await readGhPullRequestFilesPage({
      exec,
      owner: 'mstr-kiai',
      repo: 'web-dossier',
      number: 42,
      page: 3,
      requestBudget: budget,
      sourceCapture: capture,
      sourceManifest: MANIFEST,
    })
    expect(calls).toHaveLength(3)
    expect(blocked.limit).toBe(true)
    expect(blocked.files).toEqual([])
  })
})
