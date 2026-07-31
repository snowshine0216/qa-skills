// The backtest cutoff ledger is phase 1's proof that the run was a clean
// backtest. Undeclared, it never renders on the run-trace dashboard — so the
// one artifact distinguishing a leaky run from a clean one would be invisible
// on exactly the page an operator uses to judge the run.
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { declaredPhaseIo } from '../../lib/cli/phaseDeclaredIo.mjs'

const FEATURE = 'BCIN-8194'
const RUN_DIR = '/runs/BCIN-8194/r1'

const outs = (task) => declaredPhaseIo('phase1', FEATURE, RUN_DIR, task)
  .filter((row) => row.direction === 'out')
  .map((row) => row.path)
const ctx = (name) => join(RUN_DIR, 'context', name)

const LEDGER_JSON = ctx(`backtest_cutoff_${FEATURE}.json`)
const LEDGER_MD = ctx(`backtest_cutoff_${FEATURE}.md`)
const BASE = { requested_source_families: ['jira', 'github'] }

describe('a NORMAL run declares no cutoff ledger', () => {
  // A declared output the run was never going to write becomes a permanent
  // missing_declared_artifact violation — the trap phase1EvidenceOutputs' own
  // header opens with. The ledger is written only under a backtest, so it is
  // declared only under one.
  it('omits both files when the run carries no backtest stamp', () => {
    expect(outs(BASE)).not.toContain(LEDGER_JSON)
    expect(outs(BASE)).not.toContain(LEDGER_MD)
  })

  it('omits them for an explicit OFF stamp too', () => {
    const off = { ...BASE, backtest: { as_of: null, exclude_defects: false } }
    expect(outs(off)).not.toContain(LEDGER_JSON)
  })
})

describe('a BACKTEST run declares both forms of the ledger', () => {
  it('declares them under an --as-of stamp', () => {
    const task = { ...BASE, backtest: { as_of: '2026-07-19', exclude_defects: false } }
    expect(outs(task)).toEqual(expect.arrayContaining([LEDGER_JSON, LEDGER_MD]))
  })

  it('declares them under the --exclude-defects fallback too', () => {
    const task = { ...BASE, backtest: { as_of: null, exclude_defects: true } }
    expect(outs(task)).toEqual(expect.arrayContaining([LEDGER_JSON, LEDGER_MD]))
  })

  it('leaves every other phase-1 declaration untouched', () => {
    const task = { ...BASE, backtest: { as_of: '2026-07-19', exclude_defects: false } }
    const added = outs(task).filter((path) => !outs(BASE).includes(path))
    expect(added).toEqual([LEDGER_JSON, LEDGER_MD])
  })
})
