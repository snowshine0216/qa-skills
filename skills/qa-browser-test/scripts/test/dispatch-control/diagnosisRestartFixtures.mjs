import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { recordCheckpoint } from '../../lib/execution-control/checkpoints.mjs'

export const json = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, canonicalLeanJson(value))
}
export const read = async (path) => JSON.parse(await readFile(path, 'utf8'))
export const scope = { environment_build: 'env@1', surface: 'library', fixture_id: 'F' }
export const observedAt = '2026-10-14T06:00:01.000Z'
export const attemptPath = (runDir, work) => join(runDir, 'auxiliary', work.aux_id,
  'attempts', String(work.generation), 'attempt.json')
export const ticks = async (runDir) => (await readFile(join(runDir, 'control', 'ticks.jsonl'),
  'utf8')).trim().split('\n').map(JSON.parse)

export async function diagnosisFixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-diagnosis-restart-'))
  const requirement = { prerequisite_id: 'fixture-F', scope, reset_epoch: 'epoch-1',
    cause_class: 'unresolved' }
  await json(join(runDir, 'run.json'), { run_id: 'diagnosis-restart' })
  const digest = await commitFixturePolicy(runDir, requirement)
  await writeFile(join(runDir, 'events.jsonl'), ['A', 'D'].map((id) => canonicalLeanJson({
    kind: 'scenario_start', stage: 'execution', id, scenario_id: id, attempt: 1,
    timestamp: '2026-10-14T06:00:00.000Z',
  })).join(''))
  await json(join(runDir, 'evidence', 'f.json'), { available: false })
  await recordCheckpoint(runDir, { schema_version: 'qbt-observation/v1',
    run_id: 'diagnosis-restart', unit_id: 'A', kind: 'scenario', generation: 1,
    sequence: 1, step_or_check_id: 'fixture', observation_kind: 'prerequisite_failure',
    observed_at: '2026-10-14T06:00:00.000Z', summary: 'Fixture unavailable',
    source_fingerprint: digest, evidence_refs: ['evidence/f.json'],
    blocker_candidate: requirement })
  return { runDir, digest, requirement }
}

export async function commitFixturePolicy(runDir, requirement) {
  const manifest = { coverage_contract_version: 3, plan_sha256: 'plan',
    units: [{ unit_id: 'A', requires: [requirement] }, { unit_id: 'D', requires: [] }] }
  const digest = sha256Bytes(canonicalLeanJson(manifest))
  await json(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await commitExecutionPolicy({ runDir,
    policy: { schema_version: 'qbt-execution-policy/v1', run_id: 'diagnosis-restart',
      mode: 'enforce', plan_digest: 'plan', manifest_digest: digest },
    bindings: { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan',
      manifest_digest: digest, bindings: manifest.units.map((unit) => ({
        unit_id: unit.unit_id, requires: unit.requires })) } })
  return digest
}

export function advanceInNewProcess(runDir, hook) {
  const source = `import { advanceExecutionControl } from ${JSON.stringify(
    new URL('../../lib/dispatch-control/executionControlAdvance.mjs', import.meta.url).href)};
    const [runDir, observedAt, hook] = process.argv.slice(1);
    const result = await advanceExecutionControl({ runDir, observedAt,
      ...(hook ? { [hook]: () => process.exit(73) } : {}) });
    console.log(JSON.stringify(result));`
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', source,
    runDir, observedAt, ...(hook ? [hook] : [])], { encoding: 'utf8', timeout: 10_000 })
  if (result.error) throw result.error
  return { status: result.status, result: result.status === 0
    ? JSON.parse(result.stdout.trim()) : null, stderr: result.stderr }
}
