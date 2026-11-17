import { describe, expect, it } from 'vitest'
import { correctionsForAnswer, reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { keysToLabel, labelKeys, writeRecord } from '../../lib/queue/labelWrite.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-14T00:00:00Z' }
const defect = (key, facts) => ({
  id: `defect:${key}`, lane: 'defect', date: '2026-10-10', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { labels: [], escapeFeature: 'BCIN-100', escapeLabelInJira: false, ...facts }, corrections: [], verdictOverride: null,
})
const toCorrections = (item, answerId) => correctionsForAnswer(item, answerId).map((c, i) => ({ id: `c${i}`, rowId: item.rowId, from: null, reason: 'r', actor: 'owner', at: 'x', ...c }))
const itemFor = (rows, kind) => reviewQueue(rows).find((i) => i.kind === kind)

describe('keysToLabel: which new corrections need the ai-missed label in Jira (pure)', () => {
  const rows = [defect('BCIN-7', { escapeState: 'candidate' })]
  const candidate = itemFor(rows, 'escape-candidate')

  it('a step answer on a candidate (escapeState → confirmed) needs a write for that key', () => {
    expect(keysToLabel({ rows, corrections: toCorrections(candidate, 'missed-run') })).toEqual(['BCIN-7'])
  })

  it('not-escape needs no write', () => {
    expect(keysToLabel({ rows, corrections: toCorrections(candidate, 'not-escape') })).toEqual([])
  })

  it('a step answer on an escape-reason card (missedAt only) needs no write', () => {
    const selfLabelled = [defect('BCIN-20', { escapeState: 'confirmed', escapeLabelInJira: true })]
    expect(keysToLabel({ rows: selfLabelled, corrections: toCorrections(itemFor(selfLabelled, 'escape-reason'), 'missed-plan') })).toEqual([])
  })

  it('a row already labelled in Jira needs no write', () => {
    const labelled = [defect('BCIN-8', { escapeState: 'candidate', escapeLabelInJira: true })]
    expect(keysToLabel({ rows: labelled, corrections: toCorrections(itemFor(labelled, 'escape-candidate'), 'missed-plan') })).toEqual([])
  })

  it('ignores a correction on a row the ledger does not hold, or on a non-defect row', () => {
    const stray = [{ id: 'x', rowId: 'defect:BCIN-404', field: 'facts.escapeState', to: 'confirmed' }, { id: 'y', rowId: 'fix:1', field: 'facts.escapeState', to: 'confirmed' }]
    expect(keysToLabel({ rows, corrections: stray })).toEqual([])
  })

  it('ignores a confirmation on a defect settle no longer marks (no escapeFeature)', () => {
    const unmarked = [defect('BCIN-9', { escapeFeature: undefined, resolution: 'Duplicate' })]
    expect(keysToLabel({ rows: unmarked, corrections: [{ id: 'x', rowId: 'defect:BCIN-9', field: 'facts.escapeState', to: 'confirmed' }] })).toEqual([])
  })
})

describe('labelKeys: confirmations plus retry answers, each key once (pure)', () => {
  it('a retry answer adds the queue item key, never anything else', () => {
    const items = [{ kind: 'escape-label-retry', rowId: 'defect:BCIN-9' }]
    expect(labelKeys({ rows: [], corrections: [], items, answer: 'retry' })).toEqual(['BCIN-9'])
    expect(labelKeys({ rows: [], corrections: [], items: [{ kind: 'escape-candidate', rowId: 'defect:BCIN-9' }], answer: 'retry' })).toEqual([])
  })

  it('deduplicates keys', () => {
    const rows = [defect('BCIN-7', { escapeState: 'candidate' })]
    const corrections = [{ rowId: 'defect:BCIN-7', field: 'facts.escapeState', to: 'confirmed' }, { rowId: 'defect:BCIN-7', field: 'facts.escapeState', to: 'confirmed' }]
    expect(labelKeys({ rows, corrections, items: [], answer: 'missed-run' })).toEqual(['BCIN-7'])
  })
})

describe('writeRecord: one jira-writes.jsonl line (pure)', () => {
  it('success has code null; failure keeps its code', () => {
    expect(writeRecord({ key: 'BCIN-7', result: { ok: true }, at: '2026-11-17T00:00:00.000Z' }))
      .toEqual({ at: '2026-11-17T00:00:00.000Z', key: 'BCIN-7', label: 'ai-missed', ok: true, code: null })
    expect(writeRecord({ key: 'BCIN-7', result: { ok: false, code: 'AUTH' }, at: 't' }))
      .toEqual({ at: 't', key: 'BCIN-7', label: 'ai-missed', ok: false, code: 'AUTH' })
  })
})
