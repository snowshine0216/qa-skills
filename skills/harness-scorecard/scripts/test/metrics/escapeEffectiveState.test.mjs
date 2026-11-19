// SPEC-nft-authentic §4.6 (F3): an AI claim label settle found in Jira beats an older 'rejected'
// answer. The answer and its reason stay in the row's history; 'confirmed' is never overridden.
import { describe, expect, it } from 'vitest'
import { ESCAPE_METRICS, effectiveEscapeState, escapeReason, labelConflicts } from '../../lib/metrics/escape.mjs'
import { markEscapes } from '../../lib/collector/settle/escapes.mjs'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { escapeTab } from '../../lib/ui/escapeData.mjs'
import { allSources, defect } from './fixtures.mjs'

const ctx = { sources: allSources('jira', 'qa-test-run'), asOf: '2026-11-17' }
const receipts = ['jira', 'qa-test-run'].map((sourceId) =>
  ({ sourceId, status: 'ok', startedAt: 'a', finishedAt: '2026-11-16T00:00:00Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
const settled = (key, state, facts = {}) => defect(key, {
  labels: [], regression: 'new-feature', resolution: 'Done', mergedPrs: 1,
  escapeState: state, escapeSettledState: state, escapeFeature: 'BCIN-100', escapeCustomer: false, escapeLabelInJira: false, ...facts,
}, { date: '2026-11-05' })
const answered = (key, to, reason) =>
  ({ id: `c-${key}-${to}`, rowId: `defect:${key}`, field: 'facts.escapeState', from: null, to, reason, actor: 'owner', at: '2026-11-16T00:00:00.000Z' })
const corrected = (row, to, reason = 'r') => applyCorrections([row], [answered(row.id.slice('defect:'.length), to, reason)])[0]

const REASON = 'ai discovered it, add the tag'
const labelled = settled('BCIN-1', 'ai-found', { labels: ['ai-discovered'] })

describe('effectiveEscapeState', () => {
  it('settled ai-found + latest answer rejected → ai-found', () => {
    expect(effectiveEscapeState(corrected(labelled, 'rejected', REASON))).toBe('ai-found')
  })
  it('a confirmed answer is never overridden, and the label conflict stays', () => {
    const conflict = settled('BCIN-2', 'ai-found', { labels: ['ai-discovered', 'ai-missed'], escapeConflict: true })
    const row = corrected(conflict, 'confirmed')
    expect(effectiveEscapeState(row)).toBe('confirmed')
    expect(labelConflicts([row])).toEqual(['BCIN-2'])
  })
  it('settled candidate + answer rejected stays rejected', () => {
    expect(effectiveEscapeState(corrected(settled('BCIN-3', 'candidate'), 'rejected'))).toBe('rejected')
  })
  it('settled ai-found with no correction → ai-found; no escape state → undefined', () => {
    expect(effectiveEscapeState(labelled)).toBe('ai-found')
    expect(effectiveEscapeState(defect('BCIN-4', { labels: [] }))).toBeUndefined()
  })
  it('the rejected answer and its reason stay in the history', () => {
    const row = corrected(labelled, 'rejected', REASON)
    expect(row.corrections.map((c) => [c.field, c.to])).toEqual([['facts.escapeState', 'rejected']])
    expect(escapeReason(row)).toBe(REASON)
  })
  it('settle keeps its own state beside the correctable one, so the rule works after a collect', () => {
    const tested = [{ feature: 'BCIN-100-web', run: 'r1', date: '2026-11-01' }]
    const raw = defect('BCIN-5', { labels: ['ai-discovered'], links: ['BCIN-100'], featureKeys: [], parent: null, regression: 'new-feature' })
    const [marked] = markEscapes([raw], tested)
    expect(marked.facts).toMatchObject({ escapeState: 'ai-found', escapeSettledState: 'ai-found' })
    expect(effectiveEscapeState(corrected(marked, 'rejected', REASON))).toBe('ai-found')
  })
})

describe('every consumer agrees: the labelled row counts as AI-found and is not asked again', () => {
  const rows = applyCorrections(
    [labelled, settled('BCIN-6', 'confirmed', { missedAt: 'plan' }), settled('BCIN-7', 'candidate')],
    [answered('BCIN-1', 'rejected', REASON), answered('BCIN-7', 'rejected', 'not new')],
  )
  it('escape.recall counts it as an AI-found real hit', () => {
    expect(ESCAPE_METRICS['escape.recall'](rows, ctx)).toMatchObject({ k: 1, n: 2, pending: 0 })
  })
  it('the escapes tab counts only the genuinely rejected candidate as rejected', () => {
    const tab = escapeTab(rows, { receipts, filter: {}, asOf: '2026-11-17' })
    expect(tab.counts).toMatchObject({ candidates: 0, confirmed: 1, rejected: 1 })
    expect(tab.weekly.map((w) => w.recall)).toEqual([{ k: 1, n: 2, pending: 0 }])
  })
  it('the review queue asks no escape question about it', () => {
    const asked = reviewQueue(rows, {}).filter((i) => i.kind.startsWith('escape-')).map((i) => i.rowId)
    expect(asked).not.toContain('defect:BCIN-1')
  })
})
