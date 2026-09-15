import { describe, expect, it } from 'vitest'
import {
  PRODUCTION_CASE_ACQUISITION_BUDGET,
  createRequestBudget,
  validateCaseAcquisitionBudget,
} from '../../lib/runtime/caseAcquisitionBudget.mjs'
import { createCaseAcquisitionSources } from '../../lib/runtime/caseAcquisitionSources.mjs'

const comment = (id) => ({ id: String(id), body: `c-${id}` })

const pageOf = (startAt, count, total) => ({
  startAt, maxResults: 100, total,
  comments: Array.from({ length: count }, (_, index) => comment(startAt + index + 1)),
})

describe('case acquisition budget', () => {
  it('bounded acquisition records every actual request and stops before ceiling', async () => {
    expect(validateCaseAcquisitionBudget(PRODUCTION_CASE_ACQUISITION_BUDGET)).toMatchObject({
      schemaVersion: 'customer-defect-trends-case-acquisition-budget/v1',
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
    })
    expect(PRODUCTION_CASE_ACQUISITION_BUDGET.pilotKeys).toEqual([
      'BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942',
    ])
    const journal = []
    const adapter = {
      getIssueComments: async () => {
        journal.push({ method: 'getIssueComments' })
        throw new Error('getIssueComments must not be called')
      },
      request: async (_config, method, path) => {
        journal.push({ method: 'request', http: method, path })
        const startAt = Number(new URL(`https://jira.example${path}`).searchParams.get('startAt') ?? 0)
        return pageOf(startAt, 100, 300)
      },
    }
    const budget = createRequestBudget({
      limits: {
        ...PRODUCTION_CASE_ACQUISITION_BUDGET,
        requestCeiling: 2,
        jiraCeiling: 2,
        githubCeiling: 1,
      },
      now: () => 0,
    })
    const sources = createCaseAcquisitionSources({
      adapter,
      config: {},
      requestBudget: budget,
      sourceCapture: { record() {} },
    })
    const walked = await sources.fetchCaseComments({ key: 'SRC-1000' })
    expect(journal).toHaveLength(2)
    expect(journal.map((row) => row.path)).toEqual([
      '/rest/api/3/issue/SRC-1000/comment?maxResults=100&startAt=0',
      '/rest/api/3/issue/SRC-1000/comment?maxResults=100&startAt=100',
    ])
    expect(budget.snapshot().requestCount).toBe(2)
    expect(walked.status).toBe('truncated')
    expect(walked.complete).toBe(false)
    expect(walked.continuation).toMatchObject({ startAt: 200 })
    expect(walked.pageCount).toBe(2)
    expect(walked.itemCount).toBe(200)
    expect(walked.serverHasMore).toBe(true)
    const blocked = await sources.fetchCaseCommentPage({ key: 'SRC-1000', startAt: 200 })
    expect(journal).toHaveLength(2)
    expect(blocked.limit).toBe(true)
    expect(blocked.continuation.reason).toMatch(/ceiling/)
  })
})
