import { describe, it, expect } from 'vitest'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { BIND_MAP_SKELETON } from '../../lib/bind/validateBindMap.mjs'
import { bindHaltMarkdown, formatBindHalt } from '../../lib/halt/bindHalt.mjs'

describe('formatBindHalt (halt domain)', () => {
  const halt = formatBindHalt({
    feature: 'BCED-5250',
    runId: 'run-1',
    errors: ['--bind-map is required (no default)'],
  })

  it('packs missing and invalid under bind-unconfirmed', () => {
    expect(halt).toContain('HALT_REASON: bind-unconfirmed')
    expect(halt).toContain('PHASE: bind')
    expect(isOperatorAskHalt(halt)).toBe(true)
    expect(bindHaltMarkdown(halt)).toContain(JSON.stringify(BIND_MAP_SKELETON, null, 2))
  })
})
