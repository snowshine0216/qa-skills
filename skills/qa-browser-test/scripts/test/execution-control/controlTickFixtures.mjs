import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'

export async function enablePolicy(runDir, unitId, requires = []) {
  const manifest = { coverage_contract_version: 3, plan_sha256: 'plan', units: [{ unit_id: unitId }] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
  await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'r' }))
  await commitExecutionPolicy({ runDir,
    policy: { schema_version: 'qbt-execution-policy/v1', mode: 'enforce', plan_digest: 'plan', manifest_digest: manifestDigest },
    bindings: { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan', manifest_digest: manifestDigest,
      bindings: [{ unit_id: unitId, requires }] } })
  return manifestDigest
}

