import { join } from 'node:path'
import {
  missingRequiredFields,
  detectConflicts,
  resolveDefaultProfile,
} from './profileRegistry.mjs'
import { redactCredentialFields } from '../../../../../lib/credentialExposure.mjs'

const SYNTHETIC_DEFAULT_NAME = 'default'

export function extractProfilesNeeded(objectsToCreate, runDefault) {
  const objs = Array.isArray(objectsToCreate?.strategy_objects)
    ? objectsToCreate.strategy_objects
    : []
  if (objs.length === 0) return { names: [], synthetic: false, used_by: {} }

  const usedBy = {}
  let synthetic = false
  for (const obj of objs) {
    let name = obj.creation_profile
    if (!name) {
      name = runDefault || SYNTHETIC_DEFAULT_NAME
      if (!runDefault) synthetic = true
    }
    if (!usedBy[name]) usedBy[name] = []
    usedBy[name].push({ object: obj.name, scenarios: obj.scenarios || [] })
  }
  const names = Object.keys(usedBy)
  return { names, synthetic, used_by: usedBy }
}

function mergeLayered(registry, runtime, flagOverrides) {
  const out = { ...(registry || {}) }
  for (const [k, v] of Object.entries(runtime || {})) {
    if (typeof v === 'string' && v.length > 0) out[k] = v
  }
  for (const [k, v] of Object.entries(flagOverrides || {})) {
    if (typeof v === 'string' && v.length > 0) out[k] = v
  }
  return out
}

export function computeMissingFields(name, registryProfile, runtimeProfile, flagOverrides) {
  const known = mergeLayered(registryProfile, runtimeProfile, flagOverrides)
  const missing = missingRequiredFields(known)
  const conflicts = detectConflicts(registryProfile, runtimeProfile).map((conflict) => (
    /^(password|pass|passwd)$/i.test(conflict.field)
      ? { ...conflict, registry_value: '[runtime-only]', runtime_value: '[runtime-only]' }
      : conflict
  ))
  return { name, known: redactCredentialFields(known), missing, conflicts }
}

export function buildProfilesManifest({
  runId,
  runDir,
  registryPath,
  objectsToCreate,
  registry,
  runtimeProfiles,
  flagOverrides,
  cliDefault,
  supportingOverrides,
}) {
  const runDefault = resolveDefaultProfile(registry, cliDefault)
  const needed = extractProfilesNeeded(objectsToCreate, runDefault)

  const profiles = needed.names.map((name) => {
    const regProfile = registry.profiles[name] || {}
    const runProfile = runtimeProfiles[name] || {}
    const flagProfile = flagOverrides[name] || {}
    const base = computeMissingFields(name, regProfile, runProfile, flagProfile)
    const supportingList = (supportingOverrides || {})[name]
    const known = supportingList
      ? { ...base.known, supporting_objects: supportingList }
      : base.known
    return { ...base, known, used_by: needed.used_by[name] || [] }
  })

  return {
    type: 'profile_collection',
    run_id: runId,
    snapshot_path: join(runDir, 'profiles_snapshot.json'),
    registry_path: registryPath,
    synthetic_default: needed.synthetic,
    supporting_objects_prompt: true,
    profiles,
  }
}
