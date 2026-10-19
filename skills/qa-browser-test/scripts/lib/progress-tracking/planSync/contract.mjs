import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson } from '../../../../../../lib/canonical-json.mjs'
import { readObjectsManifest } from '../../object-provisioning/objectsRepository.mjs'
import { parseQaPlan } from '../../test-plan/parseQaPlan.mjs'
import { validateFixtureCoverage } from '../../coverage-contract/fixtureCoverage.mjs'
import { buildManifest, buildManifestLegacy } from '../../coverage-contract/manifestBuilder.mjs'
import { freezeManifest } from '../../coverage-contract/manifestFreeze.mjs'
import { resolveManifestSchemaVersion } from '../../coverage-contract/manifestSchemaVersion.mjs'
import { parseJson, optionalBytes } from './inputs.mjs'
import { reject } from './diagnostics.mjs'
import { assertNoReadyFixtures } from './readiness.mjs'

export async function loadContract(runDir) {
  const manifest = parseJson(await optionalBytes(join(runDir, 'coverage_execution_manifest.json')))
  if (manifest?.coverage_contract_version !== 2 || ![1, 2].includes(resolveManifestSchemaVersion(manifest))) reject('SYNC_CONTRACT_UNSUPPORTED')
  if (freezeManifest(manifest).content_hash !== manifest.content_hash) reject('SYNC_MANIFEST_HASH_INVALID')
  const envInfo = parseJson(await readFile(join(runDir, 'context/environment.json')))
  const source = await readFile(join(runDir, 'context/qa_plan_input.md'))
  const objects = await readObjectsManifest(runDir).catch((error) => { if (error.code === 'OBJECTS_MISSING') return null; throw error })
  const policy = parseJson(await optionalBytes(join(runDir, 'coverage_policy.json'))) ?? {}
  return { manifest, envInfo, source, objects, policy }
}

export function rebuildContract(current, adoption, envInfo, policyUpgrade) {
  const source = adoption?.source.bytes ?? current.source
  const objects = adoption?.objects ? parseJson(adoption.objects.bytes) : current.objects
  if (adoption?.objects) assertNoReadyFixtures(current.objects, objects)
  const parsedPlan = parseQaPlan(source.toString('utf8'))
  const fixtures = validateFixtureCoverage(parsedPlan, objects)
  if (!fixtures.ok) reject('SYNC_FIXTURE_COVERAGE_INVALID')
  const builder = resolveManifestSchemaVersion(current.manifest) === 1 ? buildManifestLegacy : buildManifest
  const manifest = freezeManifest(builder({ parsedPlan, objectsToCreate: objects, envBuildIdentity: envInfo, policy: current.policy, contractVersion: 2 }))
  if (!adoption) {
    const original = policyUpgrade ? withoutIdentity(current.manifest) : current.manifest
    const rebuilt = policyUpgrade ? withoutIdentity(manifest) : manifest
    if (canonicalLeanJson(original) !== canonicalLeanJson(rebuilt)) reject(policyUpgrade ? 'SYNC_POLICY_CONTRACT_DRIFT' : 'SYNC_CONTRACT_DRIFT')
  }
  return { ...current, manifest, source, parsedPlan, objects, envInfo, objectsChanged: !!adoption?.objects }
}

function withoutIdentity(manifest) {
  const { env_build_identity: _env, content_hash: _hash, ...rest } = manifest
  return rest
}
