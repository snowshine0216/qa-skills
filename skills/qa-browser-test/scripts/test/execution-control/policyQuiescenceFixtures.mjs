import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { fixture, json, mark, writeMeasuredResult, commit } from './recoveryRetirementFixtures.mjs'

export const writeJson = (path, value) => writeFile(path, JSON.stringify(value))
export async function settledRecovery(settle = true) {
  const f = await fixture()
  const manifest = { coverage_contract_version: 3, plan_sha256: 'plan-1',
    units: [{ unit_id: 'A', requires: [] }] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'r', mode: 'enforce',
    plan_digest: 'plan-1', manifest_digest: manifestDigest, budgets: { exploration: 1 } }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan-1',
    manifest_digest: manifestDigest, bindings: [{ unit_id: 'A', requires: [] }] }
  await writeJson(join(f.runDir, 'coverage_execution_manifest.json'), manifest)
  await commitExecutionPolicy({ runDir: f.runDir, policy, bindings, publicationSource: 'operator' })
  const first = f.request(), second = f.request()
  if (first.status !== 0 || second.status !== 0) throw new Error(first.stderr + second.stderr)
  const old = JSON.parse(first.stdout).auxiliary, current = JSON.parse(second.stdout).auxiliary
  if (!settle) return { ...f, old, current, policy, bindings }
  const booked = mark(f.runDir, current)
  if (booked.status !== 0) throw new Error(booked.stderr)
  await writeMeasuredResult(f.runDir, current)
  const settled = commit(f.runDir, current)
  if (settled.status !== 0) throw new Error(settled.stderr)
  return { ...f, old, current, policy, bindings }
}
export const manifestPath = (runDir, aux) => join(runDir, 'auxiliary', aux.aux_id, 'manifest.json')
export async function changeJson(path, patch) { await writeJson(path, { ...await json(path), ...patch }) }
