import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../../lib/canonical-json.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { commitExecutionPolicy } from '../../../lib/execution-control/policyRepository.mjs'

export const writeJson = (path, value) => writeFile(path, `${JSON.stringify(value)}\n`)
export const writePrepared = (path, value) => writeFile(path, canonicalLeanJson(value))
export const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
export const digestOf = (value) => sha256Bytes(canonicalLeanJson(value))
export const pointerPath = (runDir) => join(runDir, 'context', 'execution_policy_commit.json')
export const controlPath = (runDir) => join(runDir, 'exploration', 'admission_control.json')
const ENTRY = join(process.cwd(), 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')
export const cli = (runDir, verb, ...args) => spawnSync(process.execPath,
  [ENTRY, verb, runDir, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

export async function policyFixture({ exploration = 0, readiness = true, adopt = true } = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-policy-authority-'))
  await mkdir(join(runDir, 'context'), { recursive: true })
  const requires = readiness ? [{ prerequisite_id: 'fixture-F',
    scope: { environment_build: 'env@1', surface: 'library', fixture_id: 'F' },
    readiness_probe: { steps: ['Count columns'], oracle: { kind: 'column_count', expected: 10 } } }] : []
  const manifest = { coverage_contract_version: 3, plan_sha256: 'plan-1',
    units: [{ unit_id: 'S-1', requires }] }
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'authority-run',
    mode: 'enforce', plan_digest: 'plan-1', manifest_digest: digestOf(manifest),
    budgets: { exploration, observation: 10 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan-1',
    manifest_digest: digestOf(manifest), bindings: [{ unit_id: 'S-1', requires }] }
  await writeJson(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await writeJson(join(runDir, 'run.json'), { run_id: 'authority-run' })
  await writeJson(join(runDir, 'task.json'), { run_id: 'authority-run', scenarios: [] })
  await writeJson(join(runDir, 'policy.json'), policy)
  await writeJson(join(runDir, 'bindings.json'), bindings)
  const spawnPath = join(runDir, 'planned-spawn.json')
  await writeJson(spawnPath, { requests: [{ generation: 1, dispatch: {
    agentName: 'qa-scenario-executor', args: {}, env: { QA_BROWSER_UNIT_ID: 'S-1' } } }] })
  if (adopt) await commitExecutionPolicy({ runDir, policy, bindings, publicationSource: 'operator' })
  return { runDir, policy, bindings, spawnPath }
}

export const book = (files) => cli(files.runDir, 'mark-scenario-dispatched', 'S-1',
  '--attempt', '1', '--subagent', 'qa-scenario-executor', '--manifest-path', files.spawnPath)
export const adoptCli = (files) => cli(files.runDir, 'adopt-execution-policy',
  '--policy-file', join(files.runDir, 'policy.json'), '--bindings-file', join(files.runDir, 'bindings.json'))
