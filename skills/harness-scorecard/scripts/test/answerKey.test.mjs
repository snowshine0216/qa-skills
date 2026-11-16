// Answer-key reconciliation (SPEC-grok-pipeline-reader, Task 18). Rows come from the review pages;
// metrics score the first call, and a later hand revision on the page counts as a false first call.
// The expected numbers come from docs/2026-11-14-claim-ledger/answer-key.md. STATUS: SIGNED by the
// owner on 2026-11-14, so this test proves the numbers are right, not only that they are stable.
// Any change that moves a number must update the worksheet and be re-signed.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readGrok } from '../lib/readers/grok/index.mjs'
import { breakdown, computeAll, computeOne } from '../lib/metrics/compute.mjs'
import { traceOf } from '../lib/metrics/trace.mjs'
import { attachUsage } from '../lib/collector/settle/usage.mjs'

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

  it('cost metrics without the usage source are errors, never numbers', () => {
    results.filter((r) => r.metricId.includes(':')).forEach((r) => {
      expect(r.state).toBe('error')
      expect(r.value).toBeNull()
    })
  })
})

// Stage 2 cost answer key (answer-key.md, Amendments 2026-11-16 "cost metrics"). The fixture holds
// rows BEFORE settle, so this checks the §4.3 attribution and the §5 cost metrics end to end.
const COST_FIXTURE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'answer-key-cost', 'ledger.json'), 'utf8'))
const S = (id) => `session-usage:${id}`

const COST_EXPECTED = {
  'cost.coverage:fixdirect': { state: 'ok', k: 3, n: 6, pending: 1, value: 0.5, notes: { beforeReceipts: 1 } },
  'cost.per-success:fixdirect': {
    state: 'partial', value: 4.5, spendUsd: 9, successes: 2, runs: 3, sessions: 2, coverage: 0.5, reasons: ['COST_COVERAGE:3/6'],
    notes: { sessionsLeftOut: { pending: 1, beforeReceipts: 0, incomplete: 0, notReported: 1 }, sharedCrossSkill: { sessions: 1, costUsd: 1.25, sessionIds: [S('claude:s4')] } },
  },
  'cost.per-run:fixdirect': { state: 'partial', value: 3, spendUsd: 9, runs: 3 },
  'tokens.per-success:fixdirect': { state: 'partial', value: 6000, tokens: 18000, successes: 3, runs: 4, sessions: 3, notes: { sessionsLeftOut: { notReported: 0 } } },
  'cost.coverage:author': { state: 'ok', k: 0, n: 1, value: 0, notes: { sharedCrossSkill: { sessions: 1, costUsd: 1.25 } } },
  'cost.per-success:author': { state: 'unavailable', reason: 'NO_ELIGIBLE_SESSIONS', value: null },
}

describe('answer key: Stage 2 cost metrics (hand-computed fixture)', () => {
  const rows = attachUsage(COST_FIXTURE.rows)
  const options = { receipts: COST_FIXTURE.receipts, asOf: COST_FIXTURE.asOf }

  it('attributes the sessions by §4.3: s1 shared-skill, s2 / s3 / c1 single, s4 shared-cross-skill', () => {
    const cls = Object.fromEntries(rows.filter((r) => r.lane === 'session-usage').map((r) => [r.facts.sessionId, r.facts.attribution.class]))
    expect(cls).toEqual({ s1: 'shared-skill', s2: 'single', s3: 'single', s4: 'shared-cross-skill', c1: 'single' })
  })

  it.each(Object.entries(COST_EXPECTED))('%s matches the worksheet', (id, expected) => {
    expect(computeOne(id, rows, options)).toMatchObject(expected)
  })

  it('cost.per-success:fixdirect by model: opus 6.50 (partial, 2 of 3 covered), sonnet 2.50; both too few runs', () => {
    const groups = breakdown('cost.per-success:fixdirect', rows, { ...options, dim: 'model' })
    expect(groups.map((g) => [g.key, g.result.state, g.result.value, g.result.runs, g.result.settled, g.tooFew])).toEqual([
      ['claude-opus-5-5', 'partial', 6.5, 2, 3, true], ['claude-sonnet-5', 'ok', 2.5, 1, 1, true],
    ])
  })

  it('fixdirect.success by model: rows with no model are their own group; every group has too few runs', () => {
    const groups = breakdown('fixdirect.success', rows, { ...options, dim: 'model' })
    expect(groups.map((g) => [g.key, g.result.k, g.result.n, g.result.pending, g.tooFew])).toEqual([
      ['claude-opus-5-5', 1, 3, 1, true], ['—', 2, 2, 0, true], ['claude-sonnet-5', 1, 1, 0, true], ['gpt-5.6-sol', 1, 1, 0, true],
    ])
  })

  it('the trace of cost.per-success:fixdirect names its two sessions (with cache files) and three run rows', () => {
    const trace = traceOf(computeOne('cost.per-success:fixdirect', rows, { ...options, includeUnits: true }))
    expect(trace.sessions.map((s) => [s.rowId, s.source.ref])).toEqual([
      [S('claude:s1'), 'harness-scorecard/cache/usage/claude-s1.json'], [S('claude:s2'), 'harness-scorecard/cache/usage/claude-s2.json'],
    ])
    expect([...trace.hits, ...trace.misses].map((t) => t.rowId).sort()).toEqual(['fix:direct:TC1:2026-11-16', 'fix:direct:TC2:2026-11-16', 'fix:direct:TC3:2026-11-17'])
  })
})
