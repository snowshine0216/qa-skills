// verifiedDefects: the Jira settle of a pass from the defect's stored status (SPEC defect-verify-verdicts V1.4),
// and a not-testable label read as its own outcome. Pure.
import { describe, expect, it } from 'vitest'
import { verifiedDefects } from '../../lib/ui/defectLists.mjs'

const AS_OF = '2026-11-30'
const verify = (key, facts) => ({
  id: `verify:${key}`, lane: 'verify', date: '2026-11-20', project: 'BCIN',
  facts: { labelAt: '2026-11-20T00:00:00.000Z', labelDateBasis: 'changelog', reopened: false, featureKeys: [], ...facts },
})
const defect = (key, status, statusCategory) => ({ id: `defect:${key}`, lane: 'defect', date: '2026-11-01', project: 'BCIN', facts: { status, statusCategory } })
const outcomes = (rows) => Object.fromEntries(verifiedDefects(rows, { filter: {}, asOf: AS_OF }).map((d) => [d.key, d.outcome]))
const PASS = { label: 'pass', labelName: 'ai-verify-pass' }

describe('verifiedDefects: the settle of a pass', () => {
  it('a pass still Ready For Validation is awaiting its owner', () => {
    expect(outcomes([verify('BCIN-1', PASS), defect('BCIN-1', 'Ready For Validation', 'indeterminate')])).toEqual({ 'BCIN-1': 'awaiting-owner' })
  })

  it('a pass moved to a status that is not done and not Ready For Validation was rejected by the owner', () => {
    expect(outcomes([verify('BCIN-2', PASS), defect('BCIN-2', 'In Progress', 'indeterminate')])).toEqual({ 'BCIN-2': 'owner-rejected' })
  })

  it('a reopened pass is reopened, ahead of any owner settle', () => {
    expect(outcomes([verify('BCIN-5', { ...PASS, reopened: true }), defect('BCIN-5', 'Ready For Validation', 'indeterminate')])).toEqual({ 'BCIN-5': 'reopened' })
    expect(outcomes([verify('BCIN-6', { ...PASS, reopened: true }), defect('BCIN-6', 'In Progress', 'indeterminate')])).toEqual({ 'BCIN-6': 'reopened' })
  })

  it('a pass in a done status keeps the 30-day rules', () => {
    expect(outcomes([verify('BCIN-3', PASS), defect('BCIN-3', 'Done', 'done')])).toEqual({ 'BCIN-3': 'window-open' })
    expect(outcomes([verify('BCIN-4', { ...PASS, reopened: true }), defect('BCIN-4', 'Done', 'done')])).toEqual({ 'BCIN-4': 'reopened' })
  })

  it('a pass with no defect row, no stored status or no stored status category keeps the 30-day rules', () => {
    expect(outcomes([verify('BCIN-5', PASS)])).toEqual({ 'BCIN-5': 'window-open' })
    expect(outcomes([verify('BCIN-6', PASS), defect('BCIN-6', null, null)])).toEqual({ 'BCIN-6': 'window-open' })
    expect(outcomes([verify('BCIN-10', PASS), defect('BCIN-10', 'In Progress', undefined)])).toEqual({ 'BCIN-10': 'window-open' })
  })
})

describe('verifiedDefects: the other labels', () => {
  it('not-testable is its own outcome, not a fallback', () => {
    expect(outcomes([verify('BCIN-7', { label: 'not-testable', labelName: 'ai-verify-not-testable' }), defect('BCIN-7', 'Ready For Validation', 'indeterminate')]))
      .toEqual({ 'BCIN-7': 'not-testable' })
  })

  it('fail still reproduces and block fell back, whatever the status', () => {
    expect(outcomes([verify('BCIN-8', { label: 'fail' }), verify('BCIN-9', { label: 'block' }), defect('BCIN-8', 'Ready For Validation', 'indeterminate')]))
      .toEqual({ 'BCIN-8': 'still-reproduces', 'BCIN-9': 'fell-back' })
  })
})
