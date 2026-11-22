// Run keys for run-cost rows (SPEC-verify-areview-cost §4.8). Pure.
import { describe, expect, it } from 'vitest'
import { RUN_COST_CONFIG } from '../../../lib/readers/usage/runCostConfig.mjs'
import { configuredRuns, runKeyOf } from '../../../lib/readers/usage/runKeys.mjs'

const RUN = 'automation-review/afternoon/2026-11-19'
const FIX = `${RUN}/handoff/fix/afternoon_2026-11-19_j_s_TC1`

describe('runKeyOf', () => {
  it('a stage sharing its run folder takes its suffix; the review run is the bare folder', () => {
    expect(runKeyOf('automation-review', RUN, RUN_COST_CONFIG)).toBe(RUN)
    expect(runKeyOf('automation-review-hand', RUN, RUN_COST_CONFIG)).toBe(`${RUN}#hand`)
    expect(runKeyOf('automation-review-file', RUN, RUN_COST_CONFIG)).toBe(`${RUN}#file`)
  })

  it('a fix in its fix folder is that folder', () => {
    expect(runKeyOf('automation-review-fix', FIX, RUN_COST_CONFIG)).toBe(FIX)
    expect(runKeyOf('qa-wdio-fix-jobs', 'qa-wdio-fix-jobs/2026-11-19T01-00-00', RUN_COST_CONFIG)).toBe('qa-wdio-fix-jobs/2026-11-19T01-00-00')
  })

  // A scheduled session D whose case is unknown is placed on the review run folder
  // (readers/areview/sessionLogs.mjs): its key must not be the analyze run's.
  it('a fix placed on its review run folder is `<runDir>#fix`, never the analyze run\'s key', () => {
    expect(runKeyOf('automation-review-fix', RUN, RUN_COST_CONFIG)).toBe(`${RUN}#fix`)
  })

  it('configuredRuns keys a qa-wdio-fix-jobs --case stamp in a fix folder as that fix', () => {
    const [run] = configuredRuns([{ skill: 'qa-wdio-fix-jobs', runDir: FIX }], RUN_COST_CONFIG)
    expect(run).toMatchObject({ skill: 'automation-review-fix', key: FIX })
  })
})
