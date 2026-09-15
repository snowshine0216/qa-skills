import { describe, expect, it } from 'vitest'
import { createHistoricalAcquisitionBudget } from '../../lib/runtime/historicalAcquisitionBudget.mjs'

const LIMITS = Object.freeze({
  requestCeiling: 120,
  elapsedMs: 900000,
  concurrency: 1,
  retryCeiling: 1,
  singleRequestTimeoutMs: 15000,
  requestReservation: 12,
  maxRedirects: 2,
  providerCeilings: {
    'confluence-page': 48, 'portal-plan': 24, 'xmind-attachment': 18, 'jira-context-delta': 18, github: 0,
  },
  localLimits: { maxFiles: 120, maxFileBytes: 8388608, maxTotalBytes: 134217728, maxRuns: 30 },
  xmindLimits: { maxConversions: 6 },
})

describe('historical acquisition budget', () => {
  it('global historical budget charges provider retries redirects files and conversions once', async () => {
    const now = (() => {
      let value = 0
      return () => value
    })()
    const budget = createHistoricalAcquisitionBudget({ limits: LIMITS, now })
    const first = budget.charge({ family: 'confluence-page', kind: 'request' })
    expect(first.allowed).toBe(true)
    const retry = budget.charge({ family: 'confluence-page', kind: 'request', isRetry: true, logicalId: 'page-1' })
    expect(retry.allowed).toBe(true)
    const retryAgain = budget.charge({ family: 'confluence-page', kind: 'request', isRetry: true, logicalId: 'page-1' })
    expect(retryAgain.allowed).toBe(false)
    const redirect = budget.charge({ family: 'portal-plan', kind: 'redirect' })
    expect(redirect.allowed).toBe(true)
    const file = budget.charge({ family: 'planner-plan', kind: 'file', contentId: 'plan-bytes' })
    expect(file.allowed).toBe(true)
    const fileAgain = budget.charge({ family: 'planner-plan', kind: 'file', contentId: 'plan-bytes' })
    expect(fileAgain.allowed).toBe(true)
    expect(fileAgain.duplicate).toBe(true)
    expect(fileAgain.requestCount).toBe(file.requestCount)
    const conversion = budget.charge({ family: 'xmind-attachment', kind: 'conversion', contentId: 'xmind-1' })
    expect(conversion.allowed).toBe(true)
    const conversionAgain = budget.charge({ family: 'xmind-attachment', kind: 'conversion', contentId: 'xmind-1' })
    expect(conversionAgain.duplicate).toBe(true)
    const snapshot = budget.snapshot()
    expect(snapshot.requestCount).toBe(4)
    expect(snapshot.fileCount).toBe(1)
    expect(snapshot.conversionCount).toBe(1)
    expect(snapshot.charges.filter((row) => row.kind === 'request' || row.kind === 'redirect')).toHaveLength(3)
    const wrapped = []
    const fetchImpl = budget.wrapFetch(async (url) => {
      wrapped.push(url)
      return { status: 200, ok: true, headers: new Headers(), url }
    })
    await fetchImpl('http://127.0.0.1/wiki/api/v2/pages/1', { family: 'confluence-page' })
    expect(wrapped).toEqual(['http://127.0.0.1/wiki/api/v2/pages/1'])
    expect(budget.snapshot().requestCount).toBe(5)
    const denied = budget.charge({ family: 'github', kind: 'request' })
    expect(denied.allowed).toBe(false)
    expect(denied.reason).toMatch(/github|ceiling/i)
  })
})
