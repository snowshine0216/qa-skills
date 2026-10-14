import { mkdtemp, mkdir, readFile, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { assertUnitAdmission } from '../../lib/execution-control/scopedAdmission.mjs'
import { generateCoverageExecutionManifest } from '../../lib/coverage-contract/manifestGeneration.mjs'
import { replaceObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { buildClarificationClosure } from '../../../../qa-plan-orchestrator/scripts/lib/clarification/closure.mjs'
import { commitExecutionPolicy, freezePrerequisitesBeforeExecution } from '../../lib/execution-control/policyRepository.mjs'
import { collectLiveProgressInputs, readLiveProgress } from '../../lib/execution-control/liveProgressRepository.mjs'
import { readPolicyEvidenceDigest } from '../../lib/execution-control/rawCapabilitySource.mjs'
import { appendControllerEvent } from '../../lib/execution-control/controllerRepository.mjs'
import { markUnitDispatched } from '../../lib/unit-commit/runStageMarkDispatched.mjs'
import { dispatchAuxiliaryWork } from '../../lib/execution-control/auxiliaryLifecycle.mjs'
import { auxiliaryProposalDigest } from '../../lib/execution-control/auxiliaryIdentity.mjs'

const ENTRY = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')
const FIVE_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 5 + 5000
const TWELVE_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 12 + 5000
const TWENTY_EIGHT_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 28 + 5000
const THREE_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 3 + 5000
const writeJson = (path, value) => writeFile(path, `${JSON.stringify(value)}\n`)
const markManifest = async (runDir, unitId, agentName = 'qa-scenario-executor') => {
  const path = join(runDir, `spawn-${unitId}-${agentName}.json`)
  await writeJson(path, { requests: [{ generation: 1,
    dispatch: { agentName, args: {}, env: { QA_BROWSER_UNIT_ID: unitId } } }] })
  return path
}
async function commitPlannedA(runDir) {
  const manifest = { coverage_contract_version: 3, plan_sha256: 'plan', units: [{ unit_id: 'A' }] }
  const digest = sha256Bytes(canonicalLeanJson(manifest))
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await commitExecutionPolicy({ runDir,
    policy: { schema_version: 'qbt-execution-policy/v1', mode: 'enforce',
      plan_digest: 'plan', manifest_digest: digest },
    bindings: { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan',
      manifest_digest: digest, bindings: [{ unit_id: 'A', requires: [] }] } })
}
async function registerDiagnosisAuxiliary(runDir) {
  const proposed = { schema_version: 'qbt-auxiliary/v1', run_id: 'run', subtype: 'diagnosis',
    scope: { environment_build: 'env@1', surface: 'library', capability_id: 'C' },
    reset_epoch: 'initial', parent_planned_ids: ['A'], body: { oracle: { kind: 'inspect' } },
    budgets: { max_active_seconds: 300, max_attempts: 2 }, lease_requirements: {} }
  return dispatchAuxiliaryWork(runDir,
    { ...proposed, proposal_digest: auxiliaryProposalDigest(proposed) })
}
async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-policy-'))
  await mkdir(join(runDir, 'context'), { recursive: true })
  const policyFile = join(runDir, 'policy.json')
  const bindingsFile = join(runDir, 'bindings.json')
  const manifest = { coverage_contract_version: 3, plan_sha256: 'plan-1', units: [] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await writeJson(policyFile, {
    schema_version: 'qbt-execution-policy/v1', mode: 'enforce',
    plan_digest: 'plan-1', manifest_digest: manifestDigest,
    budgets: { readiness: 2, observation: 10, diagnosis: 2, exploration: 0 },
  })
  await writeJson(bindingsFile, {
    schema_version: 'qbt-prerequisite-bindings/v1',
    plan_digest: 'plan-1', manifest_digest: manifestDigest, bindings: [],
  })
  return { runDir, policyFile, bindingsFile }
}
const adopt = ({ runDir, policyFile, bindingsFile }) => spawnSync(process.execPath, [
  ENTRY, 'adopt-execution-policy', runDir,
  '--policy-file', policyFile, '--bindings-file', bindingsFile,
], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

const RAW_PLAN = `Raw policy adoption
- Functional
    - Axis coverage
        - Render declared data <P1>
            - Iterates: metric-data-type = Date
            - Applies to: Library-Dashboard / view; Library-Report / view
            - Requires fixture capabilities: column-axis
            - Open the dashboard
                - The column axis renders
        - Independent scenario <P1>
            - Applies to: Library-Dashboard / view
            - Open help
                - Help renders
`

async function rawFixture() {
  const files = await fixture()
  const runId = 'run-raw-adoption'
  await unlink(join(files.runDir, 'coverage_execution_manifest.json'))
  await writeFile(join(files.runDir, 'context', 'qa_plan_input.md'), RAW_PLAN)
  const planDigest = sha256Bytes(RAW_PLAN)
  await writeJson(join(files.runDir, 'context', 'execution_policy_preparation.json'), {
    schema_version: 'qbt-execution-policy-preparation/v2', run_id: runId,
    mode: 'enforce', status: 'preparing', source_plan_sha256: planDigest,
  })
  await writeJson(join(files.runDir, 'task.json'), { run_id: runId, scenarios: [
    { id: 'scenario-01', requires: [] }, { id: 'scenario-02', requires: [] },
  ] })
  await writeJson(join(files.runDir, 'context', 'qa_clarification_closure.json'),
    buildClarificationClosure({ featureId: runId, planSha256: planDigest, claims: [],
      now: '2026-09-23T00:00:00.000Z' }))
  await replaceObjectsManifest(files.runDir, { strategy_objects: [{ name: 'DASHBOARD_AXIS',
    covers_iterates: [{ dimension: 'metric-data-type', values: ['Date'] }] }],
  standalone_files: [], iteration_fixture_bindings: [{ source_scenario_id: 'scenario-01',
    dimension: 'metric-data-type', value: 'Date', fixture_name: 'DASHBOARD_AXIS' }] })
  const manifest = await generateCoverageExecutionManifest(files.runDir)
  const projectedTask = JSON.parse(await readFile(join(files.runDir, 'task.json'), 'utf8'))
  await writeJson(join(files.runDir, 'task.json'), { ...projectedTask, scenarios: [
    ...projectedTask.scenarios,
    { id: 'scenario-01', requires: [] }, { id: 'scenario-02', requires: [] },
  ] })
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const evidence = Buffer.from('{"axis":"ready"}\n')
  await mkdir(join(files.runDir, 'context', 'policy-evidence'), { recursive: true })
  await writeFile(join(files.runDir, 'context', 'policy-evidence', 'axis.json'), evidence)
  await writeJson(files.policyFile, { schema_version: 'qbt-execution-policy/v1', run_id: runId,
    mode: 'enforce', plan_digest: planDigest, manifest_digest: manifestDigest, budgets: {} })
  const affected = manifest.execution_units.filter((unit) => unit.source_scenario_id === 'scenario-01')
  const typed = (unit) => ({ prerequisite_id: 'fixture-column-axis',
    source_capability: { token: 'column-axis', op: '=' },
    scope: { environment_build: 'env@1', surface: unit.surface,
      fixture_id: 'DASHBOARD_AXIS', fixture_revision: 'revision-1', access_scope: 'team' },
    readiness_probe: { steps: ['Open the dashboard'],
      oracle: { kind: 'browser_assertion', target: 'column axis', expected: 'visible', fail_if: 'missing' },
      source_evidence_refs: [{ path: 'axis.json', sha256: sha256Bytes(evidence) }],
      required_evidence: ['axis screenshot'], reset_recipe: ['Reload the dashboard'] } })
  const affectedIds = new Set(affected.map((unit) => unit.id))
  await writeJson(files.bindingsFile, { schema_version: 'qbt-prerequisite-bindings/v1', run_id: runId,
    plan_digest: planDigest, manifest_digest: manifestDigest,
    bindings: manifest.execution_units.map((unit) => ({ unit_id: unit.id,
      ...(unit.domain_id === undefined ? {} : { domain_id: unit.domain_id }),
      requires: affectedIds.has(unit.id) ? [typed(unit)] : [] })) })
  return { ...files, runId, planDigest, manifestDigest, manifest, affected, typed }
}

async function mutateRawBinding(files, transform) {
  const bindings = JSON.parse(await readFile(files.bindingsFile, 'utf8'))
  const index = bindings.bindings.findIndex((row) => row.unit_id === files.affected[0].id)
  bindings.bindings[index] = transform(structuredClone(bindings.bindings[index]))
  await writeJson(files.bindingsFile, bindings)
}

async function mutateRawManifest(files, transform) {
  const manifest = transform(structuredClone(files.manifest))
  const digest = sha256Bytes(canonicalLeanJson(manifest))
  await writeJson(join(files.runDir, 'coverage_execution_manifest.json'), manifest)
  for (const path of [files.policyFile, files.bindingsFile]) {
    const payload = JSON.parse(await readFile(path, 'utf8'))
    await writeJson(path, { ...payload, manifest_digest: digest })
  }
}
describe('execution policy adoption', () => {
  it('rejects stale automatic bindings before admitting a newly required unit', async () => {
    const files = await fixture()
    const runId = 'run-automatic-policy'
    const initialManifest = { coverage_contract_version: 3, plan_sha256: 'plan-automatic',
      units: [{ id: 'A', requires: [] }] }
    await writeJson(join(files.runDir, 'coverage_execution_manifest.json'), initialManifest)
    await writeJson(join(files.runDir, 'context', 'execution_policy_preparation.json'), {
      schema_version: 'qbt-execution-policy-preparation/v1', mode: 'enforce', status: 'preparing',
    })
    const freezeThenAdmit = async (manifest, unitId) => {
      await freezePrerequisitesBeforeExecution({ runDir: files.runDir, runId,
        units: manifest.units, manifest })
      return assertUnitAdmission(files.runDir, unitId)
    }

    await expect(freezeThenAdmit(initialManifest, 'A')).resolves.toBeUndefined()
    await expect(freezeThenAdmit(initialManifest, 'A')).resolves.toBeUndefined()

    const changedManifest = { ...initialManifest, units: [...initialManifest.units, {
      id: 'B', requires: [{ prerequisite_id: 'fixture-B',
        scope: { environment_build: 'env@1', surface: 'library', fixture_id: 'B' },
        readiness_probe: { steps: ['verify B'] },
      }],
    }] }
    await writeJson(join(files.runDir, 'coverage_execution_manifest.json'), changedManifest)

    await expect(freezeThenAdmit(changedManifest, 'B'))
      .rejects.toMatchObject({ code: 'POLICY_AUTHORITY_MISMATCH' })
  })

  it('rejects stale operator bindings before admitting a newly required unit', async () => {
    const files = await fixture()
    const runId = 'run-operator-policy'
    const initialManifest = { coverage_contract_version: 3, plan_sha256: 'plan-operator',
      units: [{ id: 'A', requires: [] }] }
    const manifestDigest = sha256Bytes(canonicalLeanJson(initialManifest))
    await writeJson(join(files.runDir, 'coverage_execution_manifest.json'), initialManifest)
    await writeJson(files.policyFile, { schema_version: 'qbt-execution-policy/v1',
      mode: 'enforce', plan_digest: initialManifest.plan_sha256, manifest_digest: manifestDigest,
    })
    await writeJson(files.bindingsFile, { schema_version: 'qbt-prerequisite-bindings/v1',
      plan_digest: initialManifest.plan_sha256, manifest_digest: manifestDigest,
      bindings: [{ unit_id: 'A', requires: [] }],
    })
    expect(adopt(files).status).toBe(0)
    const freezeThenAdmit = async (manifest, unitId) => {
      await freezePrerequisitesBeforeExecution({ runDir: files.runDir, runId,
        units: manifest.units, manifest })
      return assertUnitAdmission(files.runDir, unitId)
    }
    await expect(freezeThenAdmit(initialManifest, 'A')).resolves.toBeUndefined()

    const changedManifest = { ...initialManifest, units: [...initialManifest.units, {
      id: 'B', requires: [{ prerequisite_id: 'fixture-B',
        scope: { environment_build: 'env@1', surface: 'library', fixture_id: 'B' },
        readiness_probe: { steps: ['verify B'] },
      }],
    }] }
    await writeJson(join(files.runDir, 'coverage_execution_manifest.json'), changedManifest)

    await expect(freezeThenAdmit(changedManifest, 'B'))
      .rejects.toMatchObject({ code: 'POLICY_AUTHORITY_MISMATCH' })
  })

  it('rejects changed v2 source requirements before direct dispatch writes start or spawn', async () => {
    const files = await fixture()
    const scope = { environment_build: 'env@1', surface: 'library', capability_id: 'C' }
    const manifest = { coverage_contract_version: 2, plan_sha256: 'plan-v2',
      source_scenarios: [{ id: 'S' }],
      execution_units: [{ id: 'A', source_scenario_id: 'S' }] }
    const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
    await writeJson(join(files.runDir, 'coverage_execution_manifest.json'), manifest)
    await writeJson(join(files.runDir, 'task.json'), { run_id: 'run-v2',
      scenarios: [{ id: 'S', requires: [] }] })
    await commitExecutionPolicy({ runDir: files.runDir,
      policy: { schema_version: 'qbt-execution-policy/v1', mode: 'enforce',
        plan_digest: 'plan-v2', manifest_digest: manifestDigest },
      bindings: { schema_version: 'qbt-prerequisite-bindings/v1',
        plan_digest: 'plan-v2', manifest_digest: manifestDigest,
        bindings: [{ unit_id: 'A', requires: [] }] } })
    await appendControllerEvent(files.runDir, { run_id: 'run-v2',
      observation_kind: 'prerequisite_failure', unit_id: 'source',
      blocker_candidate: { prerequisite_id: 'C', scope, reset_epoch: 'initial' },
      evidence_refs: ['evidence/c.json'] })
    await writeJson(join(files.runDir, 'task.json'), { run_id: 'run-v2',
      scenarios: [{ id: 'S', requires: [{ prerequisite_id: 'C', scope }] }] })
    const dispatchManifestPath = join(files.runDir, 'spawn_manifest_A.json')
    await writeJson(dispatchManifestPath, { requests: [{ generation: 1,
      dispatch: { agentName: 'qa-scenario-executor', args: {},
        env: { QA_BROWSER_UNIT_ID: 'A' } } }] })

    await expect(markUnitDispatched({ runDir: files.runDir, kind: 'scenario', unitId: 'A',
      attempt: 1, subagent: 'qa-scenario-executor', manifestPath: dispatchManifestPath }))
      .rejects.toMatchObject({ code: 'POLICY_BINDING_AUTHORITY_MISMATCH' })
    const events = await readFile(join(files.runDir, 'events.jsonl'), 'utf8').catch(() => '')
    expect(events).not.toMatch(/"kind":"(?:scenario_start|spawn)"/)
  })

  it('routes public dispatch marks through exact planned auxiliary and object authority', async () => {
    const controlled = await fixture()
    await commitPlannedA(controlled.runDir)
    const auxiliary = await registerDiagnosisAuxiliary(controlled.runDir)
    for (const [kind, subagent] of [['scenario', 'qa-scenario-executor'],
      ['object', 'qa-object-creator'], ['object', 'qa-standalone-file-creator']]) {
      await expect(markUnitDispatched({ runDir: controlled.runDir, kind,
        unitId: auxiliary.aux_id, subagent,
        manifestPath: await markManifest(controlled.runDir, auxiliary.aux_id, subagent), attempt: 1 }))
        .rejects.toMatchObject({ code: 'POLICY_UNIT_KIND_MISMATCH' })
    }
    for (const active of [false, true]) {
      const files = await fixture()
      if (active) await commitPlannedA(files.runDir)
      await expect(markUnitDispatched({ runDir: files.runDir, kind: 'auxiliary', unitId: 'A',
        subagent: 'qa-scenario-executor', manifestPath: await markManifest(files.runDir, 'A'), attempt: 1 }))
        .rejects.toMatchObject({ code: 'POLICY_UNIT_KIND_MISMATCH' })
    }
    const unknown = await fixture()
    await expect(markUnitDispatched({ runDir: unknown.runDir, kind: 'unknown', unitId: 'A',
      subagent: 'qa-scenario-executor', manifestPath: await markManifest(unknown.runDir, 'A'), attempt: 1 }))
      .rejects.toMatchObject({ code: 'POLICY_UNIT_KIND_MISMATCH' })
  })

  it('preserves frozen auxiliary and ordinary object dispatch authority', async () => {
    const legacy = await fixture()
    const auxiliary = await registerDiagnosisAuxiliary(legacy.runDir)
    await expect(markUnitDispatched({ runDir: legacy.runDir, kind: 'auxiliary',
      unitId: auxiliary.aux_id, subagent: 'qa-scenario-executor',
      manifestPath: auxiliary.manifest_path, attempt: 1 })).resolves.toBeUndefined()
    for (const subagent of ['qa-object-creator', 'qa-standalone-file-creator']) {
      const files = await fixture()
      await commitPlannedA(files.runDir)
      await expect(markUnitDispatched({ runDir: files.runDir, kind: 'object', unitId: 'QA-Foo',
        subagent, manifestPath: await markManifest(files.runDir, 'QA-Foo', subagent), attempt: 1 }))
      .resolves.toBeUndefined()
    }
  })

  it('rejects raw enforce preparation without a committed pointer before direct dispatch', async () => {
    const files = await rawFixture()
    const unitId = files.affected[0].id

    await expect(markUnitDispatched({ runDir: files.runDir, kind: 'scenario', unitId,
      subagent: 'qa-scenario-executor', manifestPath: await markManifest(files.runDir, unitId),
      attempt: 1 })).rejects.toMatchObject({ code: 'PREREQUISITE_BINDINGS_UNRESOLVED' })
    const events = await readFile(join(files.runDir, 'events.jsonl'), 'utf8').catch(() => '')
    expect(events).not.toMatch(/"kind":"(?:scenario_start|spawn)"/)
  })

  it('rejects malformed preparation before direct dispatch', async () => {
    const files = await rawFixture()
    const unitId = files.affected[0].id
    await writeFile(join(files.runDir, 'context', 'execution_policy_preparation.json'), '{')

    await expect(markUnitDispatched({ runDir: files.runDir, kind: 'scenario', unitId,
      subagent: 'qa-scenario-executor', manifestPath: await markManifest(files.runDir, unitId),
      attempt: 1 })).rejects.toMatchObject({ code: 'POLICY_PREPARATION_INVALID' })
    const events = await readFile(join(files.runDir, 'events.jsonl'), 'utf8').catch(() => '')
    expect(events).not.toMatch(/"kind":"(?:scenario_start|spawn)"/)
  })

  it.each([
    ['missing schema', { mode: 'off', status: 'preparing' }],
    ['invalid schema', { schema_version: 'qbt-execution-policy-preparation/v99',
      mode: 'off', status: 'preparing' }],
    ['committed status', { schema_version: 'qbt-execution-policy-preparation/v1',
      mode: 'off', status: 'committed' }],
  ])('rejects malformed off preparation with %s before direct dispatch', async (_name, preparation) => {
    const files = await fixture()
    await mkdir(join(files.runDir, 'context'), { recursive: true })
    await writeJson(join(files.runDir, 'context', 'execution_policy_preparation.json'), preparation)

    await expect(markUnitDispatched({ runDir: files.runDir, kind: 'scenario', unitId: 'A',
      subagent: 'qa-scenario-executor', manifestPath: await markManifest(files.runDir, 'A'),
      attempt: 1 })).rejects.toMatchObject({ code: 'POLICY_PREPARATION_INVALID' })
    const events = await readFile(join(files.runDir, 'events.jsonl'), 'utf8').catch(() => '')
    expect(events).not.toMatch(/"kind":"(?:scenario_start|spawn)"/)
  })

  it.each([
    ['no preparation', null],
    ['valid v1 off', { schema_version: 'qbt-execution-policy-preparation/v1',
      mode: 'off', status: 'preparing' }],
    ['valid v2 off with unverified source digest', {
      schema_version: 'qbt-execution-policy-preparation/v2', run_id: 'run-off',
      mode: 'off', status: 'preparing', source_plan_sha256: 'f'.repeat(64),
    }],
  ])('preserves legacy direct dispatch for %s', async (_name, preparation) => {
    const files = await fixture()
    if (preparation) {
      await mkdir(join(files.runDir, 'context'), { recursive: true })
      await writeJson(join(files.runDir, 'context', 'execution_policy_preparation.json'), preparation)
    }

    await expect(markUnitDispatched({ runDir: files.runDir, kind: 'scenario', unitId: 'A',
      subagent: 'qa-scenario-executor', manifestPath: await markManifest(files.runDir, 'A'),
      attempt: 1 })).resolves.toBeUndefined()
  })

  it('adopts exact typed coverage for raw fixture requirements and resumes without re-freeze',
    { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
      const files = await rawFixture()
      const orphanDir = join(files.runDir, 'context', 'execution-policy-prepared')
      await mkdir(orphanDir, { recursive: true })
      await writeJson(join(orphanDir, 'crash-before-pointer.json'), { incomplete: true })

      const adopted = adopt(files)

      expect(adopted.status, adopted.stderr).toBe(0)
      expect(JSON.parse(adopted.stdout)).toMatchObject({ status: 'committed',
        publication_source: 'operator' })
      const pointer = JSON.parse(await readFile(
        join(files.runDir, 'context', 'execution_policy_commit.json'), 'utf8'))
      expect(pointer).toMatchObject({ publication_source: 'operator' })
      expect(JSON.parse(adopt(files).stdout)).toMatchObject({ status: 'already_committed',
        publication_source: 'operator' })
      const resumed = await freezePrerequisitesBeforeExecution({ runDir: files.runDir,
        runId: files.runId, units: files.manifest.execution_units, manifest: files.manifest })
      expect(resumed.pointer).toEqual(pointer)
      const liveInputs = collectLiveProgressInputs(files.runDir)
      expect(liveInputs.policyMode).toBe('enforce')
      expect(liveInputs.inputErrors).not.toContainEqual(expect.objectContaining({
        source: 'context/execution_policy_commit.json', kind: 'invalid_policy_commit' }))
      expect(readLiveProgress(files.runDir).policy_admission).toBeNull()
      await expect(assertUnitAdmission(files.runDir, files.affected[0].id))
        .rejects.toMatchObject({ code: 'PREREQUISITE_HELD' })
      const independent = files.manifest.execution_units.find(
        (unit) => unit.source_scenario_id === 'scenario-02')
      await expect(assertUnitAdmission(files.runDir, independent.id)).resolves.toBeUndefined()
      await writeFile(join(files.runDir, 'context', 'policy-evidence', 'axis.json'), 'changed\n')
      expect(readLiveProgress(files.runDir).policy_admission).toMatchObject({ reason: 'binding_invalid' })
      await expect(freezePrerequisitesBeforeExecution({ runDir: files.runDir,
        runId: files.runId, units: files.manifest.execution_units, manifest: files.manifest }))
        .rejects.toMatchObject({ code: 'PREREQUISITE_BINDINGS_INVALID' })
      expect(JSON.parse(await readFile(
        join(files.runDir, 'context', 'execution_policy_commit.json'), 'utf8'))).toEqual(pointer)
    })
  it('rejects incomplete forged or stale raw operator authority without publishing a pointer',
    { timeout: TWENTY_EIGHT_SPAWN_BUDGET_MS }, async () => {
      const bindingMutations = [
        ['empty raw coverage', (row) => ({ ...row, requires: [] })],
        ['duplicate raw coverage', (row) => ({ ...row, requires: [row.requires[0], row.requires[0]] })],
        ['extra raw coverage', (row) => ({ ...row, requires: [...row.requires,
          { ...row.requires[0], source_capability: { token: 'extra', op: '=' } }] })],
        ['wrong token', (row) => ({ ...row, requires: [{ ...row.requires[0],
          source_capability: { token: 'wrong', op: '=' } }] })],
        ['wrong operator', (row) => ({ ...row, requires: [{ ...row.requires[0],
          source_capability: { token: 'column-axis', op: '>=' } }] })],
        ['wrong value', (row) => ({ ...row, requires: [{ ...row.requires[0],
          source_capability: { token: 'column-axis', op: '=', value: 'wrong' } }] })],
        ['forged domain', (row) => ({ ...row, domain_id: 'forged' })],
        ['opaque scope', (row) => ({ ...row, requires: [{ ...row.requires[0],
          scope: { ...row.requires[0].scope, access_scope: 'opaque:run' } }] })],
        ['not applicable scope', (row) => ({ ...row, requires: [{ ...row.requires[0],
          scope: { ...row.requires[0].scope, access_scope: 'not_applicable' } }] })],
        ['missing scope field', (row) => { const next = structuredClone(row)
          delete next.requires[0].scope.fixture_revision; return next }],
        ['outside evidence', (row) => ({ ...row, requires: [{ ...row.requires[0],
          readiness_probe: { ...row.requires[0].readiness_probe,
            source_evidence_refs: [{ path: '../axis.json', sha256: 'a'.repeat(64) }] } }] })],
        ['mismatched evidence', (row) => ({ ...row, requires: [{ ...row.requires[0],
          readiness_probe: { ...row.requires[0].readiness_probe,
            source_evidence_refs: [{ path: 'axis.json', sha256: 'a'.repeat(64) }] } }] })],
        ['missing evidence', (row) => ({ ...row, requires: [{ ...row.requires[0],
          readiness_probe: { ...row.requires[0].readiness_probe,
            source_evidence_refs: [{ path: 'missing.json', sha256: 'a'.repeat(64) }] } }] })],
        ['non-failing oracle', (row) => ({ ...row, requires: [{ ...row.requires[0],
          readiness_probe: { ...row.requires[0].readiness_probe,
            oracle: { kind: 'browser_assertion', target: 'axis', expected: 'same', fail_if: 'same' } } }] })],
        ['absent oracle', (row) => { const next = structuredClone(row)
          delete next.requires[0].readiness_probe.oracle; return next }],
      ]
      for (const [label, transform] of bindingMutations) {
        const files = await rawFixture()
        await mutateRawBinding(files, transform)
        const result = adopt(files)
        expect(result.status, `${label}: ${result.stderr}`).toBe(1)
        await expect(readFile(join(files.runDir, 'context', 'execution_policy_commit.json'), 'utf8'))
          .rejects.toMatchObject({ code: 'ENOENT' })
      }
      const wrongRun = await rawFixture()
      const bindings = JSON.parse(await readFile(wrongRun.bindingsFile, 'utf8'))
      await writeJson(wrongRun.bindingsFile, { ...bindings, run_id: 'wrong-run' })
      expect(adopt(wrongRun).status).toBe(1)
      const wrongUnit = await rawFixture()
      await mutateRawBinding(wrongUnit, (row) => ({ ...row, unit_id: 'wrong-unit' }))
      expect(adopt(wrongUnit).status).toBe(1)
      const changedSource = await rawFixture()
      await writeFile(join(changedSource.runDir, 'context', 'qa_plan_input.md'), `${RAW_PLAN}\nchanged\n`)
      expect(adopt(changedSource).status).toBe(1)
      const forgedManifest = await rawFixture()
      await mutateRawManifest(forgedManifest, (manifest) => ({ ...manifest,
        source_scenarios: manifest.source_scenarios.slice(0, 1),
        execution_units: manifest.execution_units.filter((unit) => unit.source_scenario_id === 'scenario-01') }))
      expect(adopt(forgedManifest).status).toBe(1)
      const staleManifest = await rawFixture()
      await writeJson(join(staleManifest.runDir, 'coverage_execution_manifest.json'),
        { ...staleManifest.manifest, warnings: ['changed'] })
      expect(adopt(staleManifest).status).toBe(1)
      const ambiguous = await rawFixture()
      await mutateRawManifest(ambiguous, (manifest) => ({ ...manifest,
        source_scenarios: [...manifest.source_scenarios, manifest.source_scenarios[0]] }))
      expect(adopt(ambiguous).status).toBe(1)
      const nullSurface = await rawFixture()
      await mutateRawManifest(nullSurface, (manifest) => ({ ...manifest,
        execution_units: manifest.execution_units.map((unit, index) => index === 0
          ? { ...unit, surface: null } : unit) }))
      expect(adopt(nullSurface).status).toBe(1)
      const unsupported = await rawFixture()
      await mutateRawManifest(unsupported, (manifest) => ({ ...manifest,
        execution_units: manifest.execution_units.map((unit, index) => index === 0
          ? { ...unit, surface: 'Workstation-Report', kind: 'unsupported' } : unit) }))
      expect(adopt(unsupported).status).toBe(1)
      const linked = await rawFixture()
      await symlink(join(linked.runDir, 'context', 'policy-evidence', 'axis.json'),
        join(linked.runDir, 'context', 'policy-evidence', 'linked.json'))
      await mutateRawBinding(linked, (row) => ({ ...row, requires: [{ ...row.requires[0],
        readiness_probe: { ...row.requires[0].readiness_probe,
          source_evidence_refs: [{ ...row.requires[0].readiness_probe.source_evidence_refs[0],
            path: 'linked.json' }] } }] }))
      expect(adopt(linked).status).toBe(1)
      const nonregular = await rawFixture()
      await mkdir(join(nonregular.runDir, 'context', 'policy-evidence', 'directory'))
      await mutateRawBinding(nonregular, (row) => ({ ...row, requires: [{ ...row.requires[0],
        readiness_probe: { ...row.requires[0].readiness_probe,
          source_evidence_refs: [{ path: 'directory', sha256: 'a'.repeat(64) }] } }] }))
      expect(adopt(nonregular).status).toBe(1)
      const oversized = await rawFixture()
      await writeFile(join(oversized.runDir, 'context', 'policy-evidence', 'oversized.bin'),
        Buffer.alloc(8 * 1024 * 1024 + 1, 1))
      await mutateRawBinding(oversized, (row) => ({ ...row, requires: [{ ...row.requires[0],
        readiness_probe: { ...row.requires[0].readiness_probe,
          source_evidence_refs: [{ path: 'oversized.bin', sha256: 'a'.repeat(64) }] } }] }))
      expect(adopt(oversized).status).toBe(1)
      const raced = await rawFixture()
      const reference = JSON.parse(await readFile(raced.bindingsFile, 'utf8'))
        .bindings.find((row) => row.unit_id === raced.affected[0].id)
        .requires[0].readiness_probe.source_evidence_refs[0]
      expect(() => readPolicyEvidenceDigest(raced.runDir, reference, {
        onBytesRead: (path) => appendFileSync(path, 'changed'),
      })).toThrow(expect.objectContaining({ code: 'POLICY_BINDING_EVIDENCE_INVALID' }))
      const busy = await rawFixture()
      await writeFile(join(busy.runDir, 'events.jsonl'), `${JSON.stringify({
        kind: 'scenario_start', stage: 'execution', attempt: 1, id: busy.affected[0].id })}\n`)
      expect(adopt(busy).stderr).toContain('POLICY_ADOPTION_NOT_QUIESCENT')
    })
  it.each(['missing preparation', 'missing source', 'unreadable source'])(
    'rejects unverifiable raw adoption with %s before pointer publication',
    { timeout: THREE_SPAWN_BUDGET_MS }, async (variant) => {
      const files = await rawFixture()
      const bindings = JSON.parse(await readFile(files.bindingsFile, 'utf8'))
      await writeJson(files.bindingsFile, { ...bindings,
        bindings: bindings.bindings.map((row) => ({ ...row, requires: [] })) })
      await writeJson(join(files.runDir, 'task.json'), { run_id: files.runId, scenarios: [
        { id: 'scenario-01', requires: [] }, { id: 'scenario-02', requires: [] },
      ] })
      if (variant === 'missing preparation') {
        await unlink(join(files.runDir, 'context', 'execution_policy_preparation.json'))
      } else {
        await unlink(join(files.runDir, 'context', 'qa_plan_input.md'))
        if (variant === 'unreadable source') {
          await mkdir(join(files.runDir, 'context', 'qa_plan_input.md'))
        }
      }

      const result = adopt(files)

      expect(result.status, result.stderr).toBe(1)
      await expect(readFile(join(files.runDir, 'context', 'execution_policy_commit.json'), 'utf8'))
        .rejects.toMatchObject({ code: 'ENOENT' })
    },
  )
  it('rejects duplicate source-scenario authority even when a unit override exists',
    { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
      const files = await rawFixture()
      const task = JSON.parse(await readFile(join(files.runDir, 'task.json'), 'utf8'))
      const unitId = files.affected[0].id
      await writeJson(join(files.runDir, 'task.json'), { ...task, scenarios: [
        ...task.scenarios.filter((row) => ![unitId, 'scenario-01'].includes(row.id)),
        { id: unitId, requires: [] },
        { id: 'scenario-01', domain_id: 'first', requires: [] },
        { id: 'scenario-01', domain_id: 'conflicting', requires: [] },
      ] })

      const result = adopt(files)

      expect(result.status, result.stderr).toBe(1)
      await expect(readFile(join(files.runDir, 'context', 'execution_policy_commit.json'), 'utf8'))
        .rejects.toMatchObject({ code: 'ENOENT' })
    })
  it('rejects a unit override that omits linked source typed requirements',
    { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
      const files = await rawFixture()
      const task = JSON.parse(await readFile(join(files.runDir, 'task.json'), 'utf8'))
      const unitId = files.affected[0].id
      const required = { prerequisite_id: 'fixture-F', scope: {
        environment_build: 'env@1', surface: 'Library-Dashboard', fixture_id: 'F' } }
      await writeJson(join(files.runDir, 'task.json'), { ...task,
        scenarios: [...task.scenarios.filter((row) => ![unitId, 'scenario-01'].includes(row.id)),
          { id: unitId, requires: [] }, { id: 'scenario-01', requires: [required] }] })

      const result = adopt(files)

      expect(result.status, result.stderr).toBe(1)
      await expect(readFile(join(files.runDir, 'context', 'execution_policy_commit.json'), 'utf8'))
        .rejects.toMatchObject({ code: 'ENOENT' })
    })
  it('rejects raw adoption when the current task run differs from preparation',
    { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
      const files = await rawFixture()
      const task = JSON.parse(await readFile(join(files.runDir, 'task.json'), 'utf8'))
      await writeJson(join(files.runDir, 'task.json'), { ...task, run_id: 'different-run' })

      const result = adopt(files)

      expect(result.status, result.stderr).toBe(1)
      await expect(readFile(join(files.runDir, 'context', 'execution_policy_commit.json'), 'utf8'))
        .rejects.toMatchObject({ code: 'ENOENT' })
    })
  it('rejects an adopted raw pointer when the current Stage 6 run differs',
    { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
      const files = await rawFixture()
      expect(adopt(files).status).toBe(0)
      const pointerPath = join(files.runDir, 'context', 'execution_policy_commit.json')
      const pointer = JSON.parse(await readFile(pointerPath, 'utf8'))

      await expect(freezePrerequisitesBeforeExecution({ runDir: files.runDir,
        runId: 'different-run', units: files.manifest.execution_units, manifest: files.manifest }))
        .rejects.toMatchObject({ code: 'PREREQUISITE_BINDINGS_INVALID' })
      expect(JSON.parse(await readFile(pointerPath, 'utf8'))).toEqual(pointer)
    })
  it('rejects an enforce pointer whose readable raw source lost preparation authority',
    { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
      const files = await rawFixture()
      expect(adopt(files).status).toBe(0)
      const pointerPath = join(files.runDir, 'context', 'execution_policy_commit.json')
      const pointer = JSON.parse(await readFile(pointerPath, 'utf8'))
      await unlink(join(files.runDir, 'context', 'execution_policy_preparation.json'))

      await expect(freezePrerequisitesBeforeExecution({ runDir: files.runDir,
        runId: files.runId, units: files.manifest.execution_units, manifest: files.manifest }))
        .rejects.toMatchObject({ code: 'PREREQUISITE_BINDINGS_AUTHORITY_UNSUPPORTED',
          policy_admission: { reason: 'source_unverifiable' } })
      expect(await readFile(join(files.runDir, 'events.jsonl'), 'utf8').catch(() => ''))
        .not.toContain('"kind":"scenario_start"')
      expect(JSON.parse(await readFile(pointerPath, 'utf8'))).toEqual(pointer)
    })
  it('rejects partial policy adoption and resumes committed adoption idempotently',
    { timeout: FIVE_SPAWN_BUDGET_MS }, async () => {
    const files = await fixture()
    const preparedDir = join(files.runDir, 'context', 'execution-policy-prepared')
    await mkdir(preparedDir, { recursive: true })
    await writeJson(join(preparedDir, 'orphan.json'), { incomplete: true })
    const first = adopt(files)
    expect(first.status, first.stderr).toBe(0)
    const second = adopt(files)
    expect(second.status, second.stderr).toBe(0)
    expect(JSON.parse(second.stdout).status).toBe('already_committed')
    const pointer = JSON.parse(await readFile(
      join(files.runDir, 'context', 'execution_policy_commit.json'), 'utf8',
    ))
    expect(pointer.policy_digest).toMatch(/^[a-f0-9]{64}$/)
    expect(pointer.bindings_digest).toMatch(/^[a-f0-9]{64}$/)
    await writeFile(join(files.runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', stage: 'execution', attempt: 1, id: 'S-1',
    })}\n`)
    const changed = { ...JSON.parse(await readFile(files.policyFile, 'utf8')), mode: 'observe' }
    await writeJson(files.policyFile, changed)
    const blocked = adopt(files)
    expect(blocked.status).toBe(1)
    expect(blocked.stderr).toContain('POLICY_ADOPTION_NOT_QUIESCENT')
    const disable = () => spawnSync(process.execPath, [ENTRY, 'disable-execution-policy', files.runDir],
      { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(JSON.parse(disable().stdout).status).toBe('disabling')
    await writeFile(join(files.runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', stage: 'execution', attempt: 1, id: 'S-1',
    })}\n${JSON.stringify({ kind: 'scenario_end', stage: 'execution', attempt: 1, id: 'S-1' })}\n`)
    expect(JSON.parse(disable().stdout).status).toBe('disabled')
    await expect(assertUnitAdmission(files.runDir, 'S-1')).rejects.toThrow('CONTROLLED_POLICY_DISABLED')
  })
  it('refuses disable or adoption while bookings leases or stalled runtime records remain',
    { timeout: TWELVE_SPAWN_BUDGET_MS }, async () => {
    for (const busy of ['booking', 'lease', 'runtime', 'stalled']) {
      const files = await fixture()
      expect(adopt(files).status).toBe(0)
      if (busy === 'booking') {
        await mkdir(join(files.runDir, 'batches'), { recursive: true })
        await writeJson(join(files.runDir, 'batches', 'booked_attempts.json'), {
          layout_version: 1, entries: [{ unit_id: 'S-1', generation: 1 }],
        })
      }
      if (busy === 'lease') {
        await mkdir(join(files.runDir, 'auxiliary', 'aux-busy', 'attempts', '1'), { recursive: true })
        await writeJson(join(files.runDir, 'auxiliary', 'aux-busy', 'attempts', '1', 'attempt.json'), {
          aux_id: 'aux-busy', generation: 1, status: 'reserved', lease_requirements: { lane: 1 },
        })
      }
      if (busy === 'runtime') {
        await mkdir(join(files.runDir, 'dispatch', 'runtime-bindings', 'scenario', 'S-1'), { recursive: true })
        await writeJson(join(files.runDir, 'dispatch', 'runtime-bindings', 'scenario', 'S-1', 'attempt-1.json'), {
          kind: 'scenario', unit_id: 'S-1', generation: 1, runtime: 'codex', task_handle: 'task-1',
        })
      }
      if (busy === 'stalled') {
        await writeFile(join(files.runDir, 'events.jsonl'), [
          { kind: 'scenario_start', stage: 'execution', attempt: 1, id: 'S-1' },
          { kind: 'scenario_attempt_stalled', stage: 'execution', attempt: 1, id: 'S-1' },
        ].map((event) => JSON.stringify(event)).join('\n') + '\n')
      }
      const changed = { ...JSON.parse(await readFile(files.policyFile, 'utf8')), mode: 'observe' }
      await writeJson(files.policyFile, changed)
      const replacement = adopt(files)
      expect(replacement.status, `${busy}: ${replacement.stderr}`).toBe(1)
      expect(replacement.stderr).toContain('POLICY_ADOPTION_NOT_QUIESCENT')
      const disabled = spawnSync(process.execPath, [ENTRY, 'disable-execution-policy', files.runDir],
        { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
      expect(disabled.status, `${busy}: ${disabled.stderr}`).toBe(0)
      expect(JSON.parse(disabled.stdout).status).toBe('disabling')
    }
  })
  it('validates adopted bindings and gives explicit v2 unit fields precedence over source authority',
    { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
    const files = await fixture()
    const scope = { environment_build: 'env@1', surface: 'library', fixture_id: 'F' }
    const requires = [{ prerequisite_id: 'fixture-F', scope }]
    const sourceSha = 'b'.repeat(64)
    const manifest = { coverage_contract_version: 2, source_sha256: sourceSha,
      source_scenarios: [{ id: 'source-A' }], execution_units: [{ id: 'A',
        source_scenario_id: 'source-A', domain_id: 'manifest-domain', requires }] }
    const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
    await writeJson(join(files.runDir, 'coverage_execution_manifest.json'), manifest)
    await writeJson(join(files.runDir, 'task.json'), { scenarios: [{ id: 'source-A',
      domain_id: 'source-domain', requires: [{ prerequisite_id: 'source-only', scope }] }] })
    await writeJson(files.policyFile, { schema_version: 'qbt-execution-policy/v1', mode: 'enforce',
      plan_digest: sourceSha, manifest_digest: manifestDigest, budgets: {} })
    const binding = (unitId, unitRequires = requires) => ({
      schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: sourceSha,
      manifest_digest: manifestDigest,
      bindings: [{ unit_id: unitId, domain_id: 'manifest-domain', requires: unitRequires }],
    })
    await writeJson(files.bindingsFile, binding('B'))
    expect(adopt(files).stderr).toContain('POLICY_BINDING_AUTHORITY_MISMATCH')
    await writeJson(files.bindingsFile, binding('A', [{ ...requires[0],
      scope: { ...scope, fixture_id: 'forged' } }]))
    expect(adopt(files).stderr).toContain('POLICY_BINDING_AUTHORITY_MISMATCH')
    await writeJson(files.bindingsFile, binding('A'))
    expect(adopt(files).status).toBe(0)
  })
  it('rejects forged v2 bindings against exact source-scenario authority',
    { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
    const files = await fixture()
    const scope = { environment_build: 'env@1', surface: 'library', fixture_id: 'F' }
    const requires = [{ prerequisite_id: 'fixture-F', scope }]
    const sourceSha = 'd'.repeat(64)
    const manifest = { coverage_contract_version: 2, source_sha256: sourceSha,
      source_scenarios: [{ id: 'A' }],
      execution_units: [{ id: 'U-A', source_scenario_id: 'A' }] }
    const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
    await writeJson(join(files.runDir, 'coverage_execution_manifest.json'), manifest)
    await writeJson(join(files.runDir, 'task.json'), { scenarios: [
      { id: 'A', domain_id: 'source-domain', requires },
    ] })
    await writeJson(files.policyFile, { schema_version: 'qbt-execution-policy/v1', mode: 'enforce',
      plan_digest: sourceSha, manifest_digest: manifestDigest, budgets: {} })
    const binding = (domainId, unitRequires) => ({ schema_version: 'qbt-prerequisite-bindings/v1',
      plan_digest: sourceSha, manifest_digest: manifestDigest,
      bindings: [{ unit_id: 'U-A', domain_id: domainId, requires: unitRequires }] })
    await writeJson(files.bindingsFile, binding('forged-domain', [{ ...requires[0],
      scope: { ...scope, fixture_id: 'forged' } }]))
    const forged = adopt(files)
    expect(forged.status).toBe(1)
    expect(forged.stderr).toContain('POLICY_BINDING_AUTHORITY_MISMATCH')
    await writeJson(files.bindingsFile, binding('source-domain', requires))
    expect(adopt(files).status).toBe(0)
  })
  it('fails closed when a v2 execution unit source link is missing or ambiguous',
    { timeout: THREE_SPAWN_BUDGET_MS }, async () => {
    for (const sourceShape of ['missing-link', 'duplicate-source']) {
      const files = await fixture()
      const sourceSha = 'e'.repeat(64)
      const unit = sourceShape === 'missing-link'
        ? { id: 'U-A' } : { id: 'U-A', source_scenario_id: 'A' }
      const manifest = { coverage_contract_version: 2, source_sha256: sourceSha,
        source_scenarios: [{ id: 'A' }], execution_units: [unit] }
      const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
      await writeJson(join(files.runDir, 'coverage_execution_manifest.json'), manifest)
      await writeJson(join(files.runDir, 'task.json'), { scenarios: sourceShape === 'missing-link'
        ? [{ id: 'A' }] : [{ id: 'A' }, { id: 'A' }] })
      await writeJson(files.policyFile, { schema_version: 'qbt-execution-policy/v1', mode: 'enforce',
        plan_digest: sourceSha, manifest_digest: manifestDigest, budgets: {} })
      await writeJson(files.bindingsFile, { schema_version: 'qbt-prerequisite-bindings/v1',
        plan_digest: sourceSha, manifest_digest: manifestDigest,
        bindings: [{ unit_id: 'U-A', requires: [] }] })
      const result = adopt(files)
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('POLICY_BINDING_AUTHORITY_MISMATCH')
    }
  })
  it('rejects incomplete extra or mismatched adopted bindings for v1 v2 and v3 authority',
    { timeout: TWELVE_SPAWN_BUDGET_MS }, async () => {
    for (const version of [1, 2, 3]) {
      const files = await fixture()
      const scope = { environment_build: 'env@1', surface: 'library', fixture_id: 'F' }
      const requires = [{ prerequisite_id: 'fixture-F', scope }]
      const sourceSha = 'c'.repeat(64)
      const units = [{ id: 'B', unit_id: 'B', requires }]
      const manifest = version === 2
        ? { coverage_contract_version: 2, source_sha256: sourceSha,
          source_scenarios: [{ id: 'source-B' }], execution_units: units.map((unit) => ({
            ...unit, source_scenario_id: 'source-B',
          })) }
        : { coverage_contract_version: version, plan_sha256: sourceSha, units }
      const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
      await writeJson(join(files.runDir, 'coverage_execution_manifest.json'), manifest)
      if (version === 2) {
        await writeJson(join(files.runDir, 'task.json'), { scenarios: [{ id: 'source-B' }] })
      }
      await writeJson(files.policyFile, { schema_version: 'qbt-execution-policy/v1', mode: 'enforce',
        plan_digest: sourceSha, manifest_digest: manifestDigest, budgets: {} })
      const bindings = (rows) => ({ schema_version: 'qbt-prerequisite-bindings/v1',
        plan_digest: sourceSha, manifest_digest: manifestDigest, bindings: rows })
      await writeJson(files.bindingsFile, bindings([]))
      expect(adopt(files).stderr).toContain('POLICY_BINDING_AUTHORITY_MISMATCH')
      await writeJson(files.bindingsFile, bindings([{ unit_id: 'B', requires: [{ ...requires[0],
        scope: { ...scope, fixture_id: 'forged' } }] }]))
      expect(adopt(files).stderr).toContain('POLICY_BINDING_AUTHORITY_MISMATCH')
      await writeJson(files.bindingsFile, bindings([{ unit_id: 'EXTRA', requires }]))
      expect(adopt(files).stderr).toContain('POLICY_BINDING_AUTHORITY_MISMATCH')
      await writeJson(files.bindingsFile, bindings([{ unit_id: 'B', requires }]))
      expect(adopt(files).status).toBe(0)
    }
  })
})
