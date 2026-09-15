import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { canonicalJson } from '../../lib/classification/digest.mjs'
import {
  captureGithubResponse,
  captureProviderPayload,
  createCaseAcquisitionSources,
  fetchCaseCommentPage,
  searchCasePullRequestsPage,
} from '../../lib/runtime/caseAcquisitionSources.mjs'
import { createRequestBudget } from '../../lib/runtime/caseAcquisitionBudget.mjs'

const sha256Hex = (bytes) => createHash('sha256').update(bytes).digest('hex')

const comment = (id) => ({ id: String(id), body: `comment-${id}` })

function countingJira({ pages }) {
  const journal = []
  return {
    journal,
    getIssue: async () => {
      journal.push({ method: 'getIssue' })
      throw new Error('getIssue should not run in comment-page tests')
    },
    getIssueComments: async () => {
      journal.push({ method: 'getIssueComments' })
      throw new Error('getIssueComments must not be called')
    },
    request: async (config, method, path) => {
      journal.push({ method: 'request', http: method, path, config })
      const startAt = Number(new URL(`https://jira.example${path}`).searchParams.get('startAt') ?? 0)
      const page = pages.find((row) => row.startAt === startAt)
      if (page == null) throw new Error(`unexpected startAt ${startAt}`)
      return page
    },
  }
}

describe('case acquisition sources', () => {
  it('Jira second comment page captures comment 101 with counted explicit offset', async () => {
    const page1 = {
      startAt: 0, maxResults: 100, total: 101,
      comments: Array.from({ length: 100 }, (_, index) => comment(index + 1)),
    }
    const page2 = {
      startAt: 100, maxResults: 100, total: 101,
      comments: [comment(101)],
    }
    const adapter = countingJira({ pages: [page1, page2] })
    const charges = []
    const captures = []
    const budget = {
      charge(entry) {
        charges.push({ ...entry, requestCount: charges.length + 1 })
        return { allowed: true, requestCount: charges.length }
      },
    }
    const sources = createCaseAcquisitionSources({
      adapter,
      config: { site: 'jira.example' },
      requestBudget: budget,
      sourceCapture: { record: (row) => captures.push(row) },
    })
    const first = await fetchCaseCommentPage({ sources, key: 'SRC-1000', startAt: 0 })
    const second = await fetchCaseCommentPage({ sources, key: 'SRC-1000', startAt: 100 })
    expect(adapter.journal.every((row) => row.method !== 'getIssueComments')).toBe(true)
    expect(adapter.journal).toHaveLength(2)
    expect(charges).toHaveLength(2)
    expect(charges.map((row) => row.requestCount)).toEqual([1, 2])
    expect(adapter.journal[0].path).toBe(
      '/rest/api/3/issue/SRC-1000/comment?maxResults=100&startAt=0',
    )
    expect(adapter.journal[1].path).toBe(
      '/rest/api/3/issue/SRC-1000/comment?maxResults=100&startAt=100',
    )
    expect(first.body.startAt).toBe(0)
    expect(first.body.comments).toHaveLength(100)
    expect(second.body.startAt).toBe(100)
    expect(second.body.comments.map((row) => row.id)).toEqual(['101'])
    expect(captures[1].capture.representation).toBe('canonical-provider-json/v1')
    expect(JSON.parse(captures[1].capture.bytes).comments[0].id).toBe('101')
    const walked = await sources.fetchCaseComments({ key: 'SRC-2000' })
    expect(walked.comments.map((row) => row.id)).toContain('101')
    expect(walked.pageCount).toBe(2)
    expect(walked.complete).toBe(true)
    expect(adapter.journal.map((row) => row.path)).toEqual([
      '/rest/api/3/issue/SRC-1000/comment?maxResults=100&startAt=0',
      '/rest/api/3/issue/SRC-1000/comment?maxResults=100&startAt=100',
      '/rest/api/3/issue/SRC-2000/comment?maxResults=100&startAt=0',
      '/rest/api/3/issue/SRC-2000/comment?maxResults=100&startAt=100',
    ])
  })

  it('provider capture preserves complete JSON representation before projection', async () => {
    const issue = {
      key: 'SRC-1000',
      password: 'supersecret',
      fields: { summary: 'raw', customfield_999: { nested: true, token: 'wire-only' } },
    }
    const capture = captureProviderPayload(issue)
    const canonical = canonicalJson(issue)
    expect(capture.representation).toBe('canonical-provider-json/v1')
    expect(capture.bytes).toBe(canonical)
    expect(capture.byteLength).toBe(Buffer.byteLength(canonical, 'utf8'))
    expect(capture.contentDigest).toBe(sha256Hex(canonical))
    expect(capture.wireBytesDigest).toBeNull()
    expect(capture.bytes).toContain('supersecret')
    expect(capture.bytes).toContain('wire-only')
    const projected = { key: issue.key, fields: { summary: issue.fields.summary } }
    expect(capture.contentDigest).not.toBe(sha256Hex(canonicalJson(projected)))
    expect(capture.sanitizedDerivativeDigest).not.toBe(capture.contentDigest)
    expect(capture.sanitizedDerivative).not.toContain('supersecret')
    const stdout = '{\n  "total_count": 1, "incomplete_results": false, "items": [{"title":"SRC-1000; secret"}]\n}\n'
    const github = captureGithubResponse(stdout)
    expect(github.representation).toBe('gh-api-json/v1')
    expect(github.stdout).toBe(stdout)
    expect(github.contentDigest).toBe(sha256Hex(stdout))
    expect(github.contentDigest).not.toBe(sha256Hex(JSON.stringify(JSON.parse(stdout))))
    expect(github.wireBytesDigest).toBeNull()
    const budget = createRequestBudget({
      limits: {
        requestCeiling: 2, elapsedMs: 900000, retryCeiling: 1,
        jiraCeiling: 2, githubCeiling: 2, commentPageCeiling: 3,
        filePageCeiling: 2, searchPageCeiling: 1,
      },
      now: () => 0,
    })
    const execCalls = []
    const page = await searchCasePullRequestsPage({
      exec: async (_command, args) => {
        execCalls.push(args)
        return { stdout }
      },
      query: 'SRC-1000',
      page: 1,
      requestBudget: budget,
      sourceCapture: { record() {} },
      sourceManifest: { host: 'github.example.com', owner: 'mstr-kiai', repo: 'web-dossier' },
    })
    expect(execCalls).toHaveLength(1)
    expect(page.capture.contentDigest).toBe(sha256Hex(stdout))
    expect(page.items[0].title).toBe('SRC-1000; secret')
  })
})
