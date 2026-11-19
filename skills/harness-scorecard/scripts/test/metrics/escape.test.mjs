// Escape metrics for New feature test (SPEC-stage-3 §2). Pure, hand-counted fixtures
// (answer-key.md, Amendments 2026-11-17 "Stage 3 escape recall").
import { describe, expect, it } from 'vitest'
import { ESCAPE_METRICS, NOT_GIVEN, ZERO_STEPS, escapeReason, escapesByStep, escapesByStepWeekly, inEscapePopulation } from '../../lib/metrics/escape.mjs'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { keysToLabel } from '../../lib/queue/labelWrite.mjs'
import { escapeTab } from '../../lib/ui/escapeData.mjs'
import { confirmedEscapes } from '../../lib/cli/escapeCodesManifest.mjs'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { codebookOrNull } from '../../lib/metrics/codebook.mjs'
import { allSources, defect } from './fixtures.mjs'

const ctx = { sources: allSources('jira', 'qa-test-run'), asOf: '2026-11-17' }
const recall = (rows, c = ctx) => ESCAPE_METRICS['escape.recall'](rows, c)
const byStep = (rows, c = ctx) => ESCAPE_METRICS['escape.by-step'](rows, c)
const byCode = (rows, c = ctx) => ESCAPE_METRICS['escape.by-code'](rows, c)

const esc = (key, escapeState, facts = {}, date = '2026-11-05') =>
  defect(key, { labels: [], escapeState, escapeFeature: 'BCIN-100', escapeCustomer: false, escapeLabelInJira: false, ...facts }, { date })
const aiFound = (key, facts = {}, date) => esc(key, 'ai-found', { labels: ['ai-discovered'], ...facts }, date)

// The pinned fixture: 4 ai-found real (Not Reproducible and Done without evidence are real since
// SPEC-nft-authentic §4.5), 2 confirmed, 1 candidate, 1 rejected, plus a defect with no escape state.
const FIXTURE = [
  aiFound('BCIN-1', { resolution: 'Done', mergedPrs: 1 }),
  aiFound('BCIN-2', { resolution: 'Fixed', labels: ['ai-filed', 'ai-verify-pass'] }),
  aiFound('BCIN-3', { resolution: 'Not Reproducible' }),
  aiFound('BCIN-4', { resolution: 'Done' }),
  esc('BCIN-5', 'confirmed', { missedAt: 'plan', escapeLabelInJira: true }),
  esc('BCIN-6', 'confirmed'),
  esc('BCIN-7', 'candidate'),
  esc('BCIN-8', 'rejected'),
  defect('BCIN-9', { labels: [], resolution: 'Done', mergedPrs: 1 }),
]

describe('escape.recall = ai-found real ÷ (ai-found real + confirmed)', () => {
  it('the pinned fixture: 4 / 6, pending 1 (candidate)', () => {
    expect(recall(FIXTURE)).toMatchObject({ state: 'ok', k: 4, n: 6, pending: 1, value: 4 / 6 })
  })
  it('an ai-found defect proven not-real (Will Not Fix, no evidence) is outside n, not a miss', () => {
    expect(recall([aiFound('BCIN-3', { resolution: 'Will Not Fix' })])).toMatchObject({ state: 'unavailable', n: 0, pending: 0 })
  })
  it('an ai-found defect in the review queue (Will Not Fix with evidence) is pending', () => {
    const rows = [aiFound('BCIN-10', { resolution: 'Will Not Fix', mergedPrs: 1 }), aiFound('BCIN-11', { resolution: "Won't Fix", labels: ['ai-discovered', 'ai-verify-pass'] })]
    expect(recall(rows)).toMatchObject({ state: 'unavailable', n: 0, pending: 2, value: null })
  })
  it('an open ai-found defect is real, not pending', () => {
    expect(recall([aiFound('BCIN-12', { resolution: null })])).toMatchObject({ state: 'ok', k: 1, n: 1, pending: 0 })
  })
  it('a confirmed escape is a miss; a candidate is pending; a rejected one is outside n', () => {
    expect(recall([esc('A-1', 'confirmed')])).toMatchObject({ k: 0, n: 1, value: 0 })
    expect(recall([esc('A-2', 'candidate')])).toMatchObject({ state: 'unavailable', pending: 1 })
    expect(recall([esc('A-3', 'rejected')])).toMatchObject({ state: 'unavailable', pending: 0, unitCount: 0 })
  })
  it('an owner verdict override decides an ai-found defect', () => {
    expect(recall([aiFound('A-4', { resolution: 'Done' })].map((r) => ({ ...r, verdictOverride: 'real' })))).toMatchObject({ k: 1, n: 1 })
  })
  it('no escape facts (0 / 0) is unavailable, never 0%', () => {
    expect(recall([defect('A-5', { resolution: 'Done', mergedPrs: 1 })])).toMatchObject({ state: 'unavailable', value: null, reason: 'NOTHING_TO_MEASURE' })
    expect(recall([])).toMatchObject({ state: 'unavailable', value: null })
  })
  it('without the qa-test-run source it is an error', () => {
    expect(recall(FIXTURE, { ...ctx, sources: allSources('jira') })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:qa-test-run', value: null })
  })
  it('a unit is dated by the defect created day, so the time span filters on it', () => {
    const rows = [aiFound('D-1', { mergedPrs: 1, resolution: 'Done' }, '2026-10-20'), esc('D-2', 'confirmed', {}, '2026-11-10'), esc('D-3', 'confirmed', {}, '2026-11-12')]
    const receipts = ['jira', 'qa-test-run'].map((sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-17T00:00:00Z', finishedAt: '2026-11-17T00:00:01Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
    expect(computeOne('escape.recall', rows, { receipts, asOf: '2026-11-17' })).toMatchObject({ k: 1, n: 3 })
    expect(computeOne('escape.recall', rows, { receipts, asOf: '2026-11-17', filter: { from: '2026-11-01' } })).toMatchObject({ k: 0, n: 2 })
  })
})

describe('escape.by-step (confirmed escapes by missed-at step)', () => {
  const STEPS = [
    esc('S-1', 'confirmed', { missedAt: 'plan' }, '2026-11-03'),
    esc('S-2', 'confirmed', { missedAt: 'plan' }, '2026-11-10'),
    esc('S-3', 'confirmed', { missedAt: 'run' }, '2026-11-11'),
    esc('S-4', 'confirmed', { missedAt: 'out-of-reach' }, '2026-11-12'),
    esc('S-5', 'confirmed', {}, '2026-11-12'),
    esc('S-6', 'candidate', { missedAt: 'filing' }),
    esc('S-7', 'rejected'),
    aiFound('S-8', { mergedPrs: 1, resolution: 'Done' }),
  ]
  it('counts one unit per confirmed escape', () => {
    expect(byStep(STEPS)).toMatchObject({ state: 'ok', kind: 'count', count: 5 })
    expect(byStep([])).toMatchObject({ state: 'ok', count: 0 })
  })
  it('the result splits by missed at; absent is not-given', () => {
    expect(byStep(STEPS).byStep).toEqual({ plan: 2, run: 1, misclassified: 0, filing: 0, 'out-of-reach': 1, 'not-given': 1 })
  })
  it('the split follows the time span, as the count does', () => {
    expect(byStep(STEPS, { ...ctx, unitFilter: (row) => row.date >= '2026-11-10' }).byStep).toEqual({ plan: 1, run: 1, misclassified: 0, filing: 0, 'out-of-reach': 1, 'not-given': 1 })
  })
  it('escapesByStep counts confirmed escapes only', () => {
    expect(escapesByStep(STEPS)).toEqual({ plan: 2, run: 1, misclassified: 0, filing: 0, 'out-of-reach': 1, 'not-given': 1 })
  })
  it('escapesByStepWeekly keys the split by ISO week (Monday) of the created day, oldest first', () => {
    expect(escapesByStepWeekly(STEPS)).toEqual([
      { week: '2026-11-02', counts: { plan: 1, run: 0, misclassified: 0, filing: 0, 'out-of-reach': 0, 'not-given': 0 } },
      { week: '2026-11-09', counts: { plan: 1, run: 1, misclassified: 0, filing: 0, 'out-of-reach': 1, 'not-given': 1 } },
    ])
  })
  it('without jira it is an error', () => {
    expect(byStep(STEPS, { ...ctx, sources: allSources('qa-test-run') })).toMatchObject({ state: 'error', count: null })
  })
})

describe('escape.by-code', () => {
  it('is unavailable with NO_CODEBOOK while no signed codebook is given', () => {
    expect(byCode(FIXTURE)).toMatchObject({ state: 'unavailable', reason: 'NO_CODEBOOK', count: null, value: null })
  })
  const codebook = codebookOrNull('| code | label | definition |\n|---|---|---|\n| e1 | One | d |\n| e2 | Two | d |\nSigned: owner, 2026-11-20')
  it('with a codebook it counts confirmed escapes per code, plus not-coded', () => {
    const rows = [esc('C-1', 'confirmed', { escapeCode: 'e1' }), esc('C-2', 'confirmed', { escapeCode: 'e1' }), esc('C-3', 'confirmed'), esc('C-4', 'candidate', { escapeCode: 'e2' })]
    const result = byCode(rows, { ...ctx, codebook })
    expect(result).toMatchObject({ state: 'ok', count: 3, byCode: { e1: 2, 'not-coded': 1 } })
  })
  it('a code removed from the signed codebook counts under code-retired until recoded', () => {
    const rows = [esc('C-1', 'confirmed', { escapeCode: 'e1' }), esc('C-2', 'confirmed', { escapeCode: 'gone' }), esc('C-3', 'confirmed', { escapeCode: 'gone' })]
    expect(byCode(rows, { ...ctx, codebook }).byCode).toEqual({ e1: 1, 'code-retired': 2 })
  })
  it('computeOne passes the codebook option into the metric context', () => {
    const rows = [esc('C-1', 'confirmed', { escapeCode: 'e2' })]
    const receipts = ['jira', 'qa-test-run'].map((sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-17T00:00:00Z', finishedAt: '2026-11-17T00:00:01Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
    const options = { receipts, asOf: '2026-11-17' }
    expect(computeOne('escape.by-code', rows, options)).toMatchObject({ state: 'unavailable', reason: 'NO_CODEBOOK' })
    expect(computeOne('escape.by-code', rows, { ...options, codebook })).toMatchObject({ state: 'ok', byCode: { e2: 1 } })
  })
  it('a missing source is still an error first', () => {
    expect(byCode(FIXTURE, { ...ctx, sources: allSources('qa-test-run') })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:jira' })
  })
})

describe('inEscapePopulation: only rows settle marked (facts.escapeFeature) count', () => {
  const reason = (rowId, field, to, text, at) => ({ id: `c-${at}`, rowId, field, from: null, to, reason: text, actor: 'owner', at })
  const CONFIRM = [
    reason('defect:KEY-1', 'facts.escapeState', 'confirmed', 'first look: missed', '2026-11-17T00:00:01.000Z'),
    reason('defect:KEY-1', 'facts.missedAt', 'plan', 'the plan had no export scenario', '2026-11-17T00:00:02.000Z'),
  ]
  const marked = esc('KEY-1', 'candidate', { regression: 'new-feature', resolution: null })
  // Re-collected as a Duplicate: settle leaves the row unmarked, but the correction still says confirmed.
  const duplicate = defect('KEY-1', { labels: [], regression: 'new-feature', resolution: 'Duplicate' })
  const codebook = codebookOrNull('| code | label | definition |\n|---|---|---|\n| e1 | One | d |\nSigned: owner, 2026-11-20')
  const failed = [{ at: 't', key: 'KEY-1', label: 'ai-missed', ok: false, code: 'AUTH' }]
  const view = (row) => {
    const rows = applyCorrections([row], CONFIRM)
    const tab = escapeTab(rows, { receipts: [], filter: {}, asOf: '2026-11-17', codebook })
    return {
      n: recall(rows).n, byStep: escapesByStep(rows).plan,
      cards: reviewQueue(rows, { jiraWrites: failed, codebook }).map((i) => i.kind),
      list: tab.list.length, confirmed: tab.counts.confirmed, codebookCount: tab.codebook.confirmed,
      manifest: confirmedEscapes(rows).length, labels: keysToLabel({ rows: [row], corrections: CONFIRM }),
    }
  }

  it('the predicate: a defect row with facts.escapeFeature', () => {
    expect(inEscapePopulation(marked)).toBe(true)
    expect(inEscapePopulation(duplicate)).toBe(false)
    expect(inEscapePopulation({ ...marked, lane: 'fix' })).toBe(false)
  })
  it('while settle marks it, the confirmed escape counts everywhere', () => {
    expect(view(marked)).toEqual({ n: 1, byStep: 1, cards: ['escape-label-retry', 'escape-code'], list: 1, confirmed: 1, codebookCount: 1, manifest: 1, labels: ['KEY-1'] })
  })
  it('re-collected as a Duplicate, it leaves recall n, the split, cards, list, codebook count, manifest and label writes', () => {
    expect(view(duplicate)).toEqual({ n: 0, byStep: 0, cards: [], list: 0, confirmed: 0, codebookCount: 0, manifest: 0, labels: [] })
  })
})

describe('escapeReason: the latest reason on facts.escapeState or facts.missedAt', () => {
  const c = (field, to, reason, at) => ({ id: `c-${at}`, rowId: 'defect:R-1', field, from: null, to, reason, actor: 'owner', at })
  it('coding an escape does not replace its reason', () => {
    const [row] = applyCorrections([esc('R-1', 'candidate')], [
      c('facts.escapeState', 'confirmed', 'first look', '2026-11-17T00:00:01.000Z'),
      c('facts.missedAt', 'run', 'run skipped the dialog', '2026-11-17T00:00:02.000Z'),
      c('facts.escapeCode', 'e1', 'coded later', '2026-11-17T00:00:03.000Z'),
    ])
    expect(escapeReason(row)).toBe('run skipped the dialog')
  })
  it('null with no escape correction', () => {
    expect(escapeReason(esc('R-2', 'confirmed'))).toBeNull()
  })
})

describe('shared step constants', () => {
  it('NOT_GIVEN and ZERO_STEPS are exported once, frozen', () => {
    expect(NOT_GIVEN).toBe('not-given')
    expect(ZERO_STEPS).toEqual({ plan: 0, run: 0, misclassified: 0, filing: 0, 'out-of-reach': 0, 'not-given': 0 })
    expect(Object.isFrozen(ZERO_STEPS)).toBe(true)
  })
})
