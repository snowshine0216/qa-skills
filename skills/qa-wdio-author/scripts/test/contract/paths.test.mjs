import { describe, it, expect } from 'vitest'
import {
  contractDraftPath,
  contractPath,
  automationPlanPath,
  headBranch,
} from '../../lib/contract/paths.mjs'

describe('contract paths', () => {
  it('resolves ledger and work paths under the run dir', () => {
    const runDir = '/tmp/runs/20260826T000000Z-abcd1234'
    expect(contractDraftPath(runDir)).toBe(`${runDir}/ledger/automation_contract.draft.json`)
    expect(contractPath(runDir)).toBe(`${runDir}/ledger/automation_contract.json`)
    expect(automationPlanPath(runDir)).toBe(`${runDir}/work/automation_plan.md`)
  })

  it('builds a head only when a suite slug is supplied', () => {
    expect(headBranch({ feature: 'FEAT-A', suiteSlug: 'sql-view' })).toBe('codex/feat-a-sql-view')
    expect(headBranch({ feature: 'FEAT-A' })).toBeNull()
    expect(headBranch({ feature: 'FEAT-A', suiteSlug: '' })).toBeNull()
  })
})
