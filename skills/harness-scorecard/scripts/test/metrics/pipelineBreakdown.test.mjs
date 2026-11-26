// Breakdowns by pipeline and platform version (SPEC D6, success criteria 6-7). Synthetic ledger with legacy rows.
import { describe, expect, it } from 'vitest'
import { breakdown, computeOne } from '../../lib/metrics/compute.mjs'
import { legacyTc, receipt } from './taskMetricFixtures.mjs'

const receipts = ['areview-summary', 'areview-hand', 'areview-outcomes', 'areview-fix', 'github', 'qa-wdio-fix-jobs'].map((id) => receipt(id))
const opts = { receipts, asOf: '2026-11-30' }

// Legacy afternoon rows land by view; J2 TC9 ran in two pipeline views (same job, TC and build 77).
const rows = [
  legacyTc('TC1_01', { view: 'CustomAppWebTest', job: 'J1', build: 5 }),
  legacyTc('TC2_01', { view: 'LibraryHome', job: 'J3', build: 6 }),
  legacyTc('TC3_01', { view: 'ReportEditor', job: 'J4', build: 7, profile: 'reporteditor', platformVersion: '11.6.2' }),
  legacyTc('TC9_01', { view: 'CustomAppWebTest', job: 'J2', build: 77 }),
  legacyTc('TC9_01', { view: 'LibraryHome', job: 'J2', build: 77, profile: 'libraryhome', date: '2026-11-21' }),
]

describe('areview.coverage by pipeline', () => {
  it('lists All plus one group per known pipeline, empty ones included; legacy afternoon rows land by view', () => {
    const groups = breakdown('areview.coverage', rows, { ...opts, dim: 'pipeline' })
    expect(groups.map((g) => g.key).sort()).toEqual(['customapp', 'grid', 'libraryhome', 'reporteditor', 'subscription'])
    const n = Object.fromEntries(groups.map((g) => [g.key, g.result.n]))
    expect(n).toEqual({ customapp: 2, libraryhome: 2, reporteditor: 1, grid: 0, subscription: 0 })
    expect(groups.find((g) => g.key === 'grid').result.state).toBe('unavailable')
  })

  it('All counts a case in two pipelines (same job, TC and build) once; each pipeline counts it', () => {
    expect(computeOne('areview.coverage', rows, opts).n).toBe(4)
    expect(computeOne('areview.coverage', rows, { ...opts, filter: { pipeline: 'customapp' } }).n).toBe(2)
    expect(computeOne('areview.coverage', rows, { ...opts, filter: { pipeline: 'libraryhome' } }).n).toBe(2)
  })

  it('the same case re-reviewed in one pipeline on another day is not merged (only a case in two pipelines is)', () => {
    const again = [legacyTc('TC9_01', { job: 'J2', build: 77 }), legacyTc('TC9_01', { job: 'J2', build: 77, date: '2026-11-21', run: '2026-11-21' })]
    expect(computeOne('areview.coverage', again, opts).n).toBe(2)
  })

  it('rows without a build are never merged', () => {
    const noBuild = [legacyTc('TC9_01', { job: 'J2', build: null }), legacyTc('TC9_01', { view: 'LibraryHome', profile: 'libraryhome', job: 'J2', build: null })]
    expect(computeOne('areview.coverage', noBuild, opts).n).toBe(2)
  })
})

describe('platform version', () => {
  it('breaks down by platform version and filters to one', () => {
    const groups = breakdown('areview.coverage', rows, { ...opts, dim: 'platform-version' })
    expect(Object.fromEntries(groups.map((g) => [g.key, g.result.n]))).toEqual({ '11.6.1': 3, '11.6.2': 1 })
    expect(computeOne('areview.coverage', rows, { ...opts, filter: { platformVersion: '11.6.2' } }).n).toBe(1)
  })
})
