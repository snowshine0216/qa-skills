import { describe, it, expect } from 'vitest'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { bindMapSkeleton } from '../../lib/bind/bindSkeleton.mjs'
import { deriveBindRequirements } from '../../lib/bind/bindRequirements.mjs'
import { bindHaltMarkdown, formatBindHalt } from '../../lib/halt/bindHalt.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

describe('formatBindHalt (halt domain)', () => {
  const requirements = deriveBindRequirements(loadContractFixture('prose-shape')).requirements
  const halt = formatBindHalt({
    feature: 'FEAT-SYN',
    runId: 'run-1',
    errors: ['--bind-map is required (no default)'],
  })
  const markdown = bindHaltMarkdown(halt, { requirements })

  it('packs missing and invalid under bind-unconfirmed', () => {
    expect(halt).toContain('HALT_REASON: bind-unconfirmed')
    expect(halt).toContain('PHASE: bind')
    expect(isOperatorAskHalt(halt)).toBe(true)
    expect(markdown).toContain(JSON.stringify(bindMapSkeleton(requirements), null, 2))
    expect(markdown).toContain('targetFolder')
    expect(markdown).toContain('folderPath')
    expect(markdown).not.toMatch(/homeDashboard/)
    expect(markdown).not.toMatch(/[0-9A-Fa-f]{32}/)
    expect(markdown).not.toMatch(/password/i)
  })
})
