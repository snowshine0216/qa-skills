import { describe, expect, it } from 'vitest'
import { answerToCorrections } from '../../lib/queue/answer.mjs'
import { codebookOrNull } from '../../lib/metrics/codebook.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-14T00:00:00Z' }
const call = (tc, date) => ({
  id: `pipeline-tc:${date}:JOB:${tc}`, lane: 'pipeline-tc', date, project: null, view: 'ReportEditor', job: 'JOB', model: null, source,
  facts: { origin: 'areview', tc, triage: 'possible-prod', hand: null, jiraKeys: [] }, corrections: [], verdictOverride: null,
})
const rows = [call('TC1', '2026-10-15'), call('TC1', '2026-10-20'), call('TC2', '2026-10-15')]
let n = 0
const deps = { rows, asOf: '2026-11-15', now: () => '2026-11-15T03:00:00.000Z', newId: () => `c-${(n += 1)}` }

describe('answerToCorrections (pure)', () => {
  it('a prod-call answer writes one correction per call of that TC', () => {
    const out = answerToCorrections({ ...deps, body: { itemId: 'prod-call:pipeline-tc:2026-10-20:JOB:TC1', answer: 'not-product', reason: 'locator drift' } })
    expect(out.ok).toBe(true)
    expect(out.corrections.map((c) => [c.rowId, c.field, c.to, c.reason])).toEqual([
      ['pipeline-tc:2026-10-15:JOB:TC1', 'verdict', 'not-real', 'locator drift'],
      ['pipeline-tc:2026-10-20:JOB:TC1', 'verdict', 'not-real', 'locator drift'],
    ])
  })

  it('a bulk answer (itemIds) applies one answer and reason to every listed item', () => {
    const out = answerToCorrections({ ...deps, body: { itemIds: ['prod-call:pipeline-tc:2026-10-20:JOB:TC1', 'prod-call:pipeline-tc:2026-10-15:JOB:TC2'], answer: 'product', reason: 'same product bug' } })
    expect(out.corrections.map((c) => c.rowId)).toEqual(['pipeline-tc:2026-10-15:JOB:TC1', 'pipeline-tc:2026-10-20:JOB:TC1', 'pipeline-tc:2026-10-15:JOB:TC2'])
    expect(new Set(out.corrections.map((c) => c.to))).toEqual(new Set(['real']))
  })

  it('a bulk answer is all or nothing: one unknown item refuses the whole batch', () => {
    const out = answerToCorrections({ ...deps, body: { itemIds: ['prod-call:pipeline-tc:2026-10-15:JOB:TC2', 'nope'], answer: 'product', reason: 'x' } })
    expect(out).toMatchObject({ ok: false, status: 404, error: 'QUEUE_ITEM_NOT_FOUND' })
    expect(answerToCorrections({ ...deps, body: { itemIds: [], answer: 'product', reason: 'x' } })).toMatchObject({ ok: false, status: 400 })
  })
})

describe('answerToCorrections: escape cards (SPEC-stage-3 §3)', () => {
  const defect = (key, escapeState) => ({
    id: `defect:${key}`, lane: 'defect', date: '2026-10-10', project: 'BCIN', view: null, job: null, model: null, source,
    facts: { labels: [], regression: 'new-feature', escapeState, escapeFeature: 'BCIN-100', escapeCustomer: false, escapeLabelInJira: escapeState === 'confirmed' },
    corrections: [], verdictOverride: null,
  })
  const escapes = [defect('BCIN-7', 'candidate'), defect('BCIN-8', 'candidate'), defect('BCIN-20', 'confirmed')]
  const ask = (body) => answerToCorrections({ ...deps, rows: [...rows, ...escapes], body })

  it('a step answer with a reason confirms the candidate and records the step', () => {
    const out = ask({ itemId: 'escape-candidate:defect:BCIN-7', answer: 'missed-filing', reason: 'saw it, never filed' })
    expect(out.ok).toBe(true)
    expect(out.corrections.map((c) => [c.rowId, c.field, c.to, c.reason])).toEqual([
      ['defect:BCIN-7', 'facts.escapeState', 'confirmed', 'saw it, never filed'],
      ['defect:BCIN-7', 'facts.missedAt', 'filing', 'saw it, never filed'],
    ])
  })

  it('a reason is required', () => {
    expect(ask({ itemId: 'escape-candidate:defect:BCIN-7', answer: 'missed-plan', reason: '  ' })).toMatchObject({ ok: false, status: 400, error: 'REASON_REQUIRED' })
  })

  it('not-escape is not offered on a self-labelled escape, nor a step on a non-escape item', () => {
    expect(ask({ itemId: 'escape-reason:defect:BCIN-20', answer: 'not-escape', reason: 'x' })).toMatchObject({ ok: false, status: 400, error: 'ANSWER_NOT_OFFERED' })
    expect(ask({ itemId: 'prod-call:pipeline-tc:2026-10-15:JOB:TC2', answer: 'missed-run', reason: 'x' })).toMatchObject({ ok: false, status: 400, error: 'ANSWER_NOT_OFFERED' })
    expect(ask({ itemId: 'escape-reason:defect:BCIN-20', answer: 'out-of-reach', reason: 'no env' }).corrections.map((c) => [c.field, c.to])).toEqual([['facts.missedAt', 'out-of-reach']])
  })

  it('a bulk answer over two candidates is all or nothing', () => {
    const both = ask({ itemIds: ['escape-candidate:defect:BCIN-7', 'escape-candidate:defect:BCIN-8'], answer: 'not-escape', reason: 'old bugs' })
    expect(both.corrections.map((c) => [c.rowId, c.field, c.to])).toEqual([
      ['defect:BCIN-7', 'facts.escapeState', 'rejected'],
      ['defect:BCIN-8', 'facts.escapeState', 'rejected'],
    ])
    const mixed = ask({ itemIds: ['escape-candidate:defect:BCIN-7', 'escape-reason:defect:BCIN-20'], answer: 'not-escape', reason: 'x' })
    expect(mixed).toMatchObject({ ok: false, status: 400, error: 'ANSWER_NOT_OFFERED' })
  })
})

describe('answerToCorrections: escape-label-retry', () => {
  const escape = (key, facts) => ({
    id: `defect:${key}`, lane: 'defect', date: '2026-10-10', project: 'BCIN', view: null, job: null, model: null, source,
    facts: { labels: [], escapeState: 'confirmed', missedAt: 'run', escapeFeature: 'BCIN-100', escapeLabelInJira: false, ...facts }, corrections: [], verdictOverride: null,
  })
  const jiraWrites = [{ at: 't', key: 'BCIN-30', label: 'ai-missed', ok: false, code: 'AUTH' }]
  const retry = (body, writes = jiraWrites) => answerToCorrections({ ...deps, rows: [escape('BCIN-30')], jiraWrites: writes, body })

  it('the retry card exists only through the jira-writes passed in', () => {
    expect(retry({ itemId: 'escape-label-retry:defect:BCIN-30', answer: 'retry' }, [])).toMatchObject({ ok: false, status: 404 })
  })

  it('Retry records no correction, so it needs no reason; the resolved items come back for the label write', () => {
    const out = retry({ itemId: 'escape-label-retry:defect:BCIN-30', answer: 'retry' })
    expect(out).toMatchObject({ ok: true, corrections: [] })
    expect(out.items.map((i) => [i.kind, i.rowId])).toEqual([['escape-label-retry', 'defect:BCIN-30']])
  })

  it('an answer that records corrections still needs a reason, and an unoffered answer still needs one first', () => {
    const rows = [escape('BCIN-7', { escapeState: 'candidate', missedAt: undefined })]
    expect(answerToCorrections({ ...deps, rows, body: { itemId: 'escape-candidate:defect:BCIN-7', answer: 'missed-run' } }))
      .toMatchObject({ ok: false, status: 400, error: 'REASON_REQUIRED' })
    expect(answerToCorrections({ ...deps, rows, body: { itemId: 'escape-candidate:defect:BCIN-7', answer: 'retry' } }))
      .toMatchObject({ ok: false, status: 400, error: 'REASON_REQUIRED' })
  })
})

describe('answerToCorrections: escape-code', () => {
  const codebook = codebookOrNull('| code | label | definition |\n|---|---|---|\n| env-gap | Environment gap | d |\n\nSigned: owner, 2026-11-20')
  const escape = {
    id: 'defect:BCIN-50', lane: 'defect', date: '2026-10-10', project: 'BCIN', view: null, job: null, model: null, source,
    facts: { labels: [], escapeState: 'confirmed', missedAt: 'run', escapeFeature: 'BCIN-100', escapeLabelInJira: true }, corrections: [], verdictOverride: null,
  }
  const body = { itemId: 'escape-code:defect:BCIN-50', answer: 'env-gap', reason: 'no env for the path' }

  it('the code card exists only through the codebook passed in', () => {
    expect(answerToCorrections({ ...deps, rows: [escape], body })).toMatchObject({ ok: false, status: 404 })
  })

  it('a code answer records facts.escapeCode with the reason', () => {
    const out = answerToCorrections({ ...deps, rows: [escape], codebook, body })
    expect(out.corrections.map((c) => [c.rowId, c.field, c.to, c.reason])).toEqual([['defect:BCIN-50', 'facts.escapeCode', 'env-gap', 'no env for the path']])
  })
})
