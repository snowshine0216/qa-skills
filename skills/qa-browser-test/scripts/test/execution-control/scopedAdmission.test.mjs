import { describe, expect, it } from 'vitest'
import { evaluateScopedAdmission } from '../../lib/execution-control/scopedAdmission.mjs'
import { assertUnitAdmission, filterUnitsByScopedAdmission } from '../../lib/execution-control/scopedAdmission.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { appendControllerEvent } from '../../lib/execution-control/controllerRepository.mjs'
import { markUnitDispatched } from '../../lib/unit-commit/runStageMarkDispatched.mjs'
import { mkdtemp, readFile, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'

const scopeC = { environment_build: 'env@1', surface: 'library', capability_id: 'C', access_scope: 'acct-1' }
const unit = (id, scope) => ({ id, requires: [{ prerequisite_id: id === 'D' ? 'D' : 'C', scope }] })

describe('scoped admission', () => {
  it('keeps admission held after a newer reprobe request despite an older success', () => {
    const units = [unit('A', scopeC), unit('B', scopeC), unit('D', { ...scopeC, capability_id: 'D' })]
    const failure = { run_id: 'run', observation_kind: 'prerequisite_failure', unit_id: 'A',
      blocker_candidate: { prerequisite_id: 'C', scope: scopeC, reset_epoch: 'r1' },
      evidence_refs: ['evidence/a.json'] }
    const id = evaluateScopedAdmission({ units, events: [failure] }).blockers[0].blocker_id
    const request = (requestId, scope = scopeC, resetEpoch = 'r1') => ({
      type: 'blocker_resolution_requested', blocker_id: id, request_id: requestId,
      scope, reset_epoch: resetEpoch,
    })
    const resolution = (requestId, scope = scopeC, resetEpoch = 'r1') => ({
      type: 'blocker_resolved', blocker_id: id, request_id: requestId,
      scope, reset_epoch: resetEpoch, successful: true,
    })
    const firstPass = [failure, request('A1'), resolution('A1')]
    const rerequested = evaluateScopedAdmission({ units,
      events: [...firstPass, request('A2')], policyMode: 'enforce' })

    expect(rerequested.held.map((entry) => entry.id)).toEqual(['A', 'B'])
    expect(rerequested.admitted.map((entry) => entry.id)).toEqual(['D'])
    expect(rerequested.blockers[0].state).toBe('reprobe_requested')
    expect(evaluateScopedAdmission({ units,
      events: [...firstPass, request('A2'), resolution('A2')], policyMode: 'enforce' })
      .held).toEqual([])

    const foreignScope = { ...scopeC, access_scope: 'acct-2' }
    const conflict = evaluateScopedAdmission({ units,
      events: [...firstPass, request('A2', foreignScope), resolution('A2', foreignScope)],
      policyMode: 'enforce' })
    expect(conflict.held.map((entry) => entry.id)).toEqual(['A', 'B'])
    expect(conflict.blockers[0].state).toBe('reprobe_requested')
    const epochConflict = evaluateScopedAdmission({ units,
      events: [...firstPass, request('A2', scopeC, 'r2'), resolution('A2', scopeC, 'r2')],
      policyMode: 'enforce' })
    expect(epochConflict.held.map((entry) => entry.id)).toEqual(['A', 'B'])

    expect(evaluateScopedAdmission({ units,
      events: [failure, resolution(undefined)], policyMode: 'enforce' }).held).toEqual([])
    expect(evaluateScopedAdmission({ units,
      events: [failure, resolution(undefined, foreignScope)], policyMode: 'enforce' })
      .held.map((entry) => entry.id)).toEqual(['A', 'B'])
  })

  it('holds shared prerequisites across dispatch paths and releases only after a successful scoped reprobe', () => {
    const units = [unit('A', scopeC), unit('B', scopeC), unit('D', { ...scopeC, capability_id: 'D' })]
    const failure = { observation_kind: 'prerequisite_failure', unit_id: 'A', sequence: 2,
      blocker_candidate: { prerequisite_id: 'C', scope: scopeC, reset_epoch: 'r1' },
      evidence_refs: ['evidence/a.json'] }
    const blocked = evaluateScopedAdmission({ units, events: [failure], policyMode: 'enforce' })
    expect(blocked.admitted.map((entry) => entry.id)).toEqual(['D'])
    expect(blocked.held.map((entry) => entry.id)).toEqual(['A', 'B'])
    expect(blocked.diagnostics).toHaveLength(1)

    const wrong = { type: 'blocker_resolved', blocker_id: blocked.blockers[0].blocker_id,
      scope: { ...scopeC, access_scope: 'acct-2' }, reset_epoch: 'r1', successful: true }
    expect(evaluateScopedAdmission({ units, events: [failure, wrong], policyMode: 'enforce' }).held).toHaveLength(2)
    const exact = { ...wrong, scope: scopeC }
    const released = evaluateScopedAdmission({ units, events: [failure, exact], policyMode: 'enforce' })
    expect(released.admitted.map((entry) => entry.id)).toEqual(['A', 'B', 'D'])
    expect(released.preserved_failures).toContain('A')
  })

  it('revalidates accepted blockers at the common booking boundary', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-admission-'))
    const manifest = { coverage_contract_version: 3, plan_sha256: 'p',
      units: [{ unit_id: 'B' }, { unit_id: 'D' }] }
    const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
    await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
    await commitExecutionPolicy({ runDir,
      policy: { schema_version: 'qbt-execution-policy/v1', mode: 'enforce', plan_digest: 'p', manifest_digest: manifestDigest },
      bindings: { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'p', manifest_digest: manifestDigest,
        bindings: [{ unit_id: 'B', requires: [{ prerequisite_id: 'C', scope: scopeC }] },
          { unit_id: 'D', requires: [] }] } })
    await appendControllerEvent(runDir, { observation_kind: 'prerequisite_failure', unit_id: 'A', sequence: 1,
      blocker_candidate: { prerequisite_id: 'C', scope: scopeC, reset_epoch: 'r1' },
      evidence_refs: ['evidence/a.json'] })
    await expect(assertUnitAdmission(runDir, 'B')).rejects.toThrow('PREREQUISITE_HELD')
    await expect(assertUnitAdmission(runDir, 'D')).resolves.toBeUndefined()
  })

  it('rejects an unbound unit before markUnitDispatched writes start or spawn', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-admission-unbound-'))
    const manifest = { coverage_contract_version: 3, plan_sha256: 'plan-1',
      units: [{ unit_id: 'A' }] }
    const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
    await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
    await commitExecutionPolicy({ runDir,
      policy: { schema_version: 'qbt-execution-policy/v1', mode: 'enforce',
        plan_digest: 'plan-1', manifest_digest: manifestDigest },
      bindings: { schema_version: 'qbt-prerequisite-bindings/v1',
        plan_digest: 'plan-1', manifest_digest: manifestDigest,
        bindings: [{ unit_id: 'A', requires: [] }] } })
    const dispatchManifestPath = join(runDir, 'spawn_manifest_D.json')
    await writeFile(dispatchManifestPath, JSON.stringify({ requests: [{ generation: 1,
      dispatch: { agentName: 'qa-scenario-executor', args: {},
        env: { QA_BROWSER_UNIT_ID: 'D' } } }] }))

    await expect(markUnitDispatched({ runDir, kind: 'scenario', unitId: 'D', attempt: 1,
      subagent: 'qa-scenario-executor', manifestPath: dispatchManifestPath }))
      .rejects.toMatchObject({ code: 'POLICY_BINDING_AUTHORITY_MISMATCH' })
    await expect(readFile(join(runDir, 'events.jsonl'), 'utf8'))
      .rejects.toMatchObject({ code: 'ENOENT' })
  })

  it.each(['automatic', 'operator'])(
    'rejects a changed manifest for %s policy before markUnitDispatched writes start or spawn',
    async (publicationSource) => {
      const runDir = await mkdtemp(join(tmpdir(), 'qbt-admission-authority-'))
      const initialManifest = { coverage_contract_version: 3, plan_sha256: 'plan-1',
        units: [{ unit_id: 'A' }] }
      const manifestDigest = sha256Bytes(canonicalLeanJson(initialManifest))
      await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(initialManifest))
      await commitExecutionPolicy({ runDir,
        policy: { schema_version: 'qbt-execution-policy/v1', mode: 'enforce',
          plan_digest: 'plan-1', manifest_digest: manifestDigest },
        bindings: { schema_version: 'qbt-prerequisite-bindings/v1',
          plan_digest: 'plan-1', manifest_digest: manifestDigest,
          bindings: [{ unit_id: 'A', requires: [] }] }, publicationSource })
      await expect(assertUnitAdmission(runDir, 'A')).resolves.toBeUndefined()

      const changedManifest = { ...initialManifest, units: [...initialManifest.units,
        { unit_id: 'B', requires: [{ prerequisite_id: 'C', scope: scopeC }] }] }
      await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(changedManifest))
      const dispatchManifestPath = join(runDir, 'spawn_manifest_B.json')
      await writeFile(dispatchManifestPath, JSON.stringify({ requests: [{ generation: 1,
        dispatch: { agentName: 'qa-scenario-executor', args: {},
          env: { QA_BROWSER_UNIT_ID: 'B' } } }] }))

      await expect(markUnitDispatched({ runDir, kind: 'scenario', unitId: 'B', attempt: 1,
        subagent: 'qa-scenario-executor', manifestPath: dispatchManifestPath }))
        .rejects.toMatchObject({ code: 'POLICY_AUTHORITY_MISMATCH' })
      await expect(readFile(join(runDir, 'events.jsonl'), 'utf8'))
        .rejects.toMatchObject({ code: 'ENOENT' })
    },
  )

  it.each(['drifted', 'missing'])(
    'does not advertise units from a %s manifest as admitted in observe mode',
    async (authorityState) => {
      const runDir = await mkdtemp(join(tmpdir(), 'qbt-admission-filter-'))
      const manifest = { coverage_contract_version: 3, plan_sha256: 'plan-1',
        units: [{ unit_id: 'A' }] }
      const manifestPath = join(runDir, 'coverage_execution_manifest.json')
      const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
      await writeFile(manifestPath, JSON.stringify(manifest))
      await commitExecutionPolicy({ runDir,
        policy: { schema_version: 'qbt-execution-policy/v1', mode: 'observe',
          plan_digest: 'plan-1', manifest_digest: manifestDigest },
        bindings: { schema_version: 'qbt-prerequisite-bindings/v1',
          plan_digest: 'plan-1', manifest_digest: manifestDigest,
          bindings: [{ unit_id: 'A', requires: [] }] } })
      if (authorityState === 'drifted') {
        await writeFile(manifestPath, JSON.stringify({ ...manifest, authority_revision: 2 }))
      } else await unlink(manifestPath)

      await expect(filterUnitsByScopedAdmission(runDir, [{ id: 'A' }]))
        .rejects.toMatchObject({ code: 'POLICY_AUTHORITY_MISMATCH' })
    },
  )
})
