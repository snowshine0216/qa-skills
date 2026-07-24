import { freezeManifest } from './manifestFreeze.mjs'

const countMatches = (manifest, key, rows) => (
  manifest?.expected_counts?.[key] == null
  || manifest.expected_counts[key] === rows.length
)

function structuralFailures(manifest) {
  const campaigns = Array.isArray(manifest?.campaigns) ? manifest.campaigns : []
  const units = Array.isArray(manifest?.execution_units) ? manifest.execution_units : []
  const checks = Array.isArray(manifest?.checks) ? manifest.checks : []
  const campaignIds = new Set(campaigns.map((campaign) => campaign.id))
  const checkIds = new Set(checks.map((check) => check.check_id))
  return [
    ...(manifest?.coverage_contract_version === 3 ? [] : ['coverage_contract_version must be 3']),
    ...(countMatches(manifest, 'campaigns', campaigns) ? [] : ['expected campaign count does not match']),
    ...(countMatches(manifest, 'units', units) ? [] : ['expected unit count does not match']),
    ...(countMatches(manifest, 'checks', checks) ? [] : ['expected check count does not match']),
    ...units.flatMap((unit) => [
      ...(campaignIds.has(unit.campaign_id) ? [] : [`unit ${unit.unit_id} references missing campaign ${unit.campaign_id}`]),
      ...(unit.check_ids ?? [])
        .filter((id) => !checkIds.has(id))
        .map((id) => `unit ${unit.unit_id} references missing check ${id}`),
    ]),
  ]
}

export function assertV3ManifestIntegrity(manifest) {
  const actualHash = freezeManifest(manifest ?? {}).content_hash
  const failures = [
    ...(actualHash === manifest?.content_hash
      ? []
      : [`content_hash mismatch (${manifest?.content_hash ?? 'missing'} != ${actualHash})`]),
    ...structuralFailures(manifest),
  ]
  if (failures.length > 0) {
    const error = new Error(`coverage-contract v3 manifest integrity failed: ${failures.slice(0, 5).join('; ')}`)
    error.code = 'V3_MANIFEST_INTEGRITY_MISMATCH'
    throw error
  }
  return manifest
}
