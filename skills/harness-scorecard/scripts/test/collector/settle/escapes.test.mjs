import { describe, expect, it } from 'vitest'
import { markEscapes } from '../../../lib/collector/settle/escapes.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-14T00:00:00Z' }
const defect = (key, facts = {}) => ({
  id: `defect:${key}`, lane: 'defect', date: '2026-10-10', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { labels: [], links: [], featureKeys: [], parent: null, regression: null, resolution: null, affectedCustomersSet: false, ...facts },
})
const finding = (feature, run, jiraKey) => ({
  id: `run-finding:${feature}:${run}:I-01`, lane: 'run-finding', date: '2026-10-01', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { kind: 'finding', jiraKey, verdict: 'real' },
})
const runs = [{ feature: 'BCIN-1140-web', run: 'r1', date: '2026-10-01' }]
const marked = (facts, runList = runs) => markEscapes([defect('BCIN-5', { links: ['BCIN-1140'], ...facts })], runList)[0].facts

describe('markEscapes: states', () => {
  it('an AI-claimed defect found by new feature testing is ai-found', () => {
    expect(marked({ labels: ['ai-discovered'], regression: 'new-feature' })).toMatchObject({ escapeState: 'ai-found', escapeFeature: 'BCIN-1140', escapeCustomer: false, escapeLabelInJira: false })
    expect(marked({ labels: ['ai-filed'], regression: 'new-feature' }).escapeState).toBe('ai-found')
  })

  it('an AI-claimed defect with another Regression value is not in the population', () => {
    expect(marked({ labels: ['ai-filed'], regression: 'yes' }).escapeState).toBeUndefined()
    expect(marked({ labels: ['ai-filed', 'ai-escaped'], regression: 'no' }).escapeState).toBeUndefined()
  })

  it('an unlabelled defect found by new feature testing is a candidate', () => {
    expect(marked({ regression: 'new-feature' })).toMatchObject({ escapeState: 'candidate', escapeCustomer: false, escapeLabelInJira: false })
  })

  it('a customer escape (Affected Customers set) with Regression No is a candidate marked customer', () => {
    expect(marked({ regression: 'no', affectedCustomersSet: true })).toMatchObject({ escapeState: 'candidate', escapeCustomer: true })
  })

  it('the ai-escaped label makes a customer escape', () => {
    expect(marked({ labels: ['ai-escaped'], regression: null })).toMatchObject({ escapeState: 'candidate', escapeCustomer: true })
  })

  it('a self-labelled ai-missed defect is confirmed, with the label in Jira, at any Regression value', () => {
    expect(marked({ labels: ['ai-missed'], regression: 'yes' })).toMatchObject({ escapeState: 'confirmed', escapeLabelInJira: true })
  })

  it('a claim label plus ai-missed stays ai-found and is flagged as a conflict', () => {
    expect(marked({ labels: ['ai-discovered', 'ai-missed'], regression: 'new-feature' })).toMatchObject({ escapeState: 'ai-found', escapeConflict: true, escapeLabelInJira: true })
  })

  it('ai-assisted plays no part', () => {
    expect(marked({ labels: ['ai-assisted'], regression: 'new-feature' }).escapeState).toBe('candidate')
    expect(marked({ labels: ['ai-assisted'], regression: 'other' }).escapeState).toBeUndefined()
  })

  it('a defect on a qa-test-run feature with no escape signal is unchanged', () => {
    const row = defect('BCIN-5', { links: ['BCIN-1140'], regression: 'other' })
    expect(markEscapes([row], runs)[0]).toEqual(row)
  })
})

describe('markEscapes: population', () => {
  it('a Duplicate defect is unchanged', () => {
    const row = defect('BCIN-5', { links: ['BCIN-1140'], regression: 'new-feature', resolution: 'Duplicate' })
    expect(markEscapes([row], runs)[0]).toEqual(row)
  })

  it('a defect not on a qa-test-run feature is unchanged', () => {
    const row = defect('BCIN-5', { links: ['BCIN-77'], featureKeys: ['BCIN-78'], parent: 'BCIN-79', regression: 'new-feature' })
    expect(markEscapes([row], runs)[0]).toEqual(row)
  })

  it('several qa-test-run features → the lowest key', () => {
    const many = [{ feature: 'BCIN-1140-web', run: 'r1', date: '2026-10-01' }, { feature: 'BCIN-999', run: 'r2', date: '2026-10-01' }]
    expect(marked({ links: ['BCIN-1140', 'BCIN-999'], regression: 'new-feature' }, many).escapeFeature).toBe('BCIN-999')
  })

  it('a parent-only link counts, and so do the owned feature keys', () => {
    expect(marked({ links: [], parent: 'BCIN-1140', regression: 'new-feature' }).escapeFeature).toBe('BCIN-1140')
    expect(marked({ links: [], featureKeys: ['BCIN-1140'], regression: 'new-feature' }).escapeFeature).toBe('BCIN-1140')
  })

  it('runs = null falls back to the runs seen in finding rows', () => {
    const rows = [defect('BCIN-5', { links: ['BCIN-1140'], regression: 'new-feature' }), finding('BCIN-1140-web', 'r1', 'BCIN-6')]
    expect(markEscapes(rows, null)[0].facts.escapeState).toBe('candidate')
    expect(markEscapes([rows[0]], null)[0].facts.escapeState).toBeUndefined()
  })

  it('a run in the run list with no findings counts', () => {
    expect(markEscapes([defect('BCIN-5', { links: ['BCIN-1140'], regression: 'new-feature' })], runs)[0].facts.escapeState).toBe('candidate')
  })
})

describe('markEscapes: purity and shape', () => {
  it('rows of other lanes pass through untouched and the input is not mutated', () => {
    const rows = [defect('BCIN-5', { links: ['BCIN-1140'], regression: 'new-feature' }), finding('BCIN-1140-web', 'r1', 'BCIN-6')]
    const before = structuredClone(rows)
    const out = markEscapes(rows, runs)
    expect(rows).toEqual(before)
    expect(out[1]).toBe(rows[1])
  })

  it('marked rows are valid ledger rows', () => {
    const rows = [defect('BCIN-5', { links: ['BCIN-1140'], regression: 'new-feature' }), defect('BCIN-6', { links: ['BCIN-1140'], labels: ['ai-filed', 'ai-missed'], regression: 'new-feature' })]
    markEscapes(rows, runs).forEach((r) => expect(validateRow(r)).toEqual({ ok: true, errors: [] }))
  })
})
