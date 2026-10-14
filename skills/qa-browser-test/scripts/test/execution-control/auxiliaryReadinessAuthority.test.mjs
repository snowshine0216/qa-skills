import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { fixture, prepare, proposal, approvedProbe, terminal, read, json, installPolicy, scope } from './auxiliaryAuthorityFixtures.mjs'
import { assertUnitAdmission } from '../../lib/execution-control/scopedAdmission.mjs'
import { markUnitDispatched } from '../../lib/unit-commit/runStageMarkDispatched.mjs'
import { commitAuxiliaryResult } from '../../lib/execution-control/auxiliaryCommit.mjs'

async function markPlanned(runDir) {
  const path = join(runDir, 'planned-spawn.json')
  await json(path, { requests: [{ generation: 1, dispatch: { agentName: 'qa-scenario-executor',
    args: {}, env: { QA_BROWSER_UNIT_ID: 'S-1' } } }] })
  return markUnitDispatched({ runDir, kind: 'scenario', unitId: 'S-1', attempt: 1,
    subagent: 'qa-scenario-executor', manifestPath: path })
}

describe('policy-bound readiness authority through public dispatch', () => {
  it('refuses a readiness proposal that substitutes existence for approved column count', async () => {
    const runDir = await fixture({ policy: true })
    const weak = proposal({ subtype: 'readiness',
      body: { ...approvedProbe, oracle: { kind: 'exists', expected: true } } })
    await expect(prepare(runDir, weak)).rejects.toThrow('AUXILIARY_READINESS_AUTHORITY_INVALID')
    await expect(assertUnitAdmission(runDir, 'S-1')).rejects.toThrow('PREREQUISITE_HELD')
  })

  it.each([{ steps: ['Only check existence'] }, { required_evidence: [] }, { reset_recipe: [] }])
  ('preserves the approved probe steps, evidence and reset recipe: %j', async (change) => {
    const runDir = await fixture({ policy: true })
    await expect(prepare(runDir, proposal({ subtype: 'readiness', body: { ...approvedProbe, ...change } })))
      .rejects.toThrow('AUXILIARY_READINESS_AUTHORITY_INVALID')
  })

  it('rejects a passed outcome substituting a weak oracle and leaves the planned launch held', async () => {
    const runDir = await fixture({ policy: true }), first = await prepare(runDir, proposal({ subtype: 'readiness' }))
    await expect(terminal(runDir, first, 1, { outcome: 'passed', oracle: { kind: 'exists', expected: true } }))
      .rejects.toThrow('AUXILIARY_READINESS_AUTHORITY_INVALID')
    await expect(assertUnitAdmission(runDir, 'S-1')).rejects.toThrow('PREREQUISITE_HELD')
    await expect(markPlanned(runDir)).rejects.toThrow('AUXILIARY_READINESS_AUTHORITY_INVALID')
  })

  it('keeps failed approved readiness held and releases planned launch after an exact approved retry', async () => {
    const runDir = await fixture({ policy: true }), input = proposal({ subtype: 'readiness' })
    const first = await prepare(runDir, input)
    await terminal(runDir, first, 1, { outcome: 'failed' })
    await expect(markPlanned(runDir)).rejects.toThrow('PREREQUISITE_HELD')
    const second = await prepare(runDir, input)
    await terminal(runDir, second, 1, { outcome: 'passed', oracle: approvedProbe.oracle })
    await expect(markPlanned(runDir)).resolves.toBeUndefined()
  })

  it('rejects ambiguous approved prerequisite oracles for the same parent and scope', async () => {
    const runDir = await fixture()
    await installPolicy(runDir, [
      { prerequisite_id: 'fixture-F', scope, reset_epoch: 'epoch-1', readiness_probe: approvedProbe },
      { prerequisite_id: 'fixture-F', scope, reset_epoch: 'epoch-1',
        readiness_probe: { ...approvedProbe, oracle: { kind: 'column_count', expected: 20 } } },
    ])
    await expect(prepare(runDir, proposal({ subtype: 'readiness' }))).rejects.toThrow('AUXILIARY_READINESS_AUTHORITY_INVALID')
  })

  it('revalidates a pre-repair weak frozen outcome against current committed policy before replaying effects', async () => {
    const runDir = await fixture(), weak = proposal({ subtype: 'readiness',
      body: { ...approvedProbe, oracle: { kind: 'exists', expected: true } } })
    const first = await prepare(runDir, weak)
    await terminal(runDir, first, 1, { outcome: 'passed', oracle: weak.body.oracle })
    // Restore the authoritative policy snapshot beside a previously accepted legacy outcome.
    const source = await fixture({ policy: true })
    await json(join(runDir, 'coverage_execution_manifest.json'), await read(join(source, 'coverage_execution_manifest.json')))
    await json(join(runDir, 'context', 'execution_policy_commit.json'), await read(join(source, 'context', 'execution_policy_commit.json')))
    await expect(commitAuxiliaryResult({ runDir, auxId: first.aux_id, generation: 1, resultFile: first.output_path }))
      .rejects.toThrow('AUXILIARY_READINESS_AUTHORITY_INVALID')
    await expect(markPlanned(runDir)).rejects.toThrow('PREREQUISITE_HELD')
  })
})
