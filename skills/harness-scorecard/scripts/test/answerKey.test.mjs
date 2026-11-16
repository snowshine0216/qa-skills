// Answer-key reconciliation (SPEC-grok-pipeline-reader, Task 18). Rows come from the review pages;
// metrics score the first call, and a later hand revision on the page counts as a false first call.
// The expected numbers come from docs/2026-11-14-claim-ledger/answer-key.md. STATUS: SIGNED by the
// owner on 2026-11-14, so this test proves the numbers are right, not only that they are stable.
// Any change that moves a number must update the worksheet and be re-signed.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readGrok } from '../lib/readers/grok/index.mjs'
import { computeAll } from '../lib/metrics/compute.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'answer-key')

const EXPECTED = {
  rows: { 'pipeline-tc': 94, fix: 14 },
  quarantine: 1,
  metrics: {
    'review.coverage': { state: 'partial', k: 90, n: 94, pending: 0 },
    'review.prod-precision': { state: 'partial', k: 7, n: 8, pending: 1 }, // amended 2026-11-16 (known-issue rule)
    'review.prod-recall-observed': { state: 'partial', k: 5, n: 9, pending: 0 },
    misclassified: { state: 'partial', k: 4, n: 9, pending: 0 },
    'hand.conclusive': { state: 'ok', k: 10, n: 17, pending: 0 },
    'hand.product-recall-observed': { state: 'partial', k: 9, n: 9, pending: 0 },
    fallback: { state: 'partial', k: 11, n: 94, pending: 0 },
  },
}

describe('answer key: 2026-10-30 reporteditor, 2026-11-06 afternoon, 2026-11-10 afternoon', () => {
  let out, results, extractRoot

  beforeAll(() => {
    extractRoot = mkdtempSync(join(tmpdir(), 'hs-answer-key-'))
    out = readGrok({ root: FIXTURES, extractRoot, readAt: '2026-11-14T00:00:00Z' })
    results = computeAll(out.rows, { receipts: out.receipts, asOf: '2026-11-14' }).results
  })
  afterAll(() => rmSync(extractRoot, { recursive: true, force: true }))

  it('produces the signed row counts and quarantine', () => {
    const lanes = out.rows.reduce((acc, r) => ({ ...acc, [r.lane]: (acc[r.lane] ?? 0) + 1 }), {})
    expect(lanes).toEqual(EXPECTED.rows)
    expect(out.quarantine).toHaveLength(EXPECTED.quarantine)
  })

  it.each(Object.entries(EXPECTED.metrics))('%s matches the worksheet', (id, expected) => {
    expect(results.find((r) => r.metricId === id)).toMatchObject(expected)
  })

  it('metrics whose sources arrive in Milestone 2 are errors, never numbers', () => {
    results.filter((r) => /^(defect\.(precision|count)|fix|verify|plan|run|author|escape)/.test(r.metricId)).forEach((r) => {
      expect(r.state).toBe('error')
      expect(r.value).toBeNull()
    })
  })
})
