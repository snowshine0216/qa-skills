import { describe, it, expect } from 'vitest'
import { applyResidualCheckpointNotice, isBlockingCheckpoint } from '../../lib/stall/phase5bResiduals.mjs'

const PLAN = ['- EndToEnd', '    - flow', '- Out of Scope / Assumptions', '    - Not applicable: none', ''].join('\n')

describe('phase 7 residual notice', () => {
  it('lists every leftover checkpoint under Out of Scope / Assumptions, idempotently', () => {
    const ids = ['Checkpoint 1', 'Checkpoint 2', 'Checkpoint 7', 'Checkpoint 10']
    const once = applyResidualCheckpointNotice(PLAN, ids)
    expect(once).toContain('- Out of Scope / Assumptions\n    - Residual review findings (phase 5b): Checkpoint 1, Checkpoint 2, Checkpoint 7, Checkpoint 10')
    expect(applyResidualCheckpointNotice(once, ids)).toBe(once)
    expect(applyResidualCheckpointNotice(PLAN, [])).toBe(PLAN)
  })

  it('treats coverage/layering checkpoints as blocking', () => {
    expect(isBlockingCheckpoint('Checkpoint 17')).toBe(true)
    expect(isBlockingCheckpoint('Checkpoint 16')).toBe(true)
    expect(isBlockingCheckpoint('Checkpoint 7')).toBe(false)
  })
})
