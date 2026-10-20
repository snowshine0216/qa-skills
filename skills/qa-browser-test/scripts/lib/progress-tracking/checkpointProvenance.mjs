import { checkpointError } from '../test-plan/checkpointPresentation.mjs'
export function validatePresentationProvenance(value) {
  if (value === undefined || value === null) return
  const digestKeys = ['coverage_manifest_content_hash', 'source_plan_sha256', 'checkpoint_presentation_sha256', 'checkpoint_description_sha256', 'attempt_authority_sha256']
  if (value.schema !== 'qa-browser-checkpoint-execution-provenance/v1' || value.format !== 'prose-v1'
    || value.generator_contract_version !== 1 || Object.keys(value).sort().join(',') !== [...digestKeys, 'schema', 'format', 'generator_contract_version'].sort().join(',')
    || digestKeys.some((key) => typeof value[key] !== 'string' || !/^[a-f0-9]{64}$/.test(value[key]))) {
    throw checkpointError('CHECKPOINT_PROVENANCE_INVALID')
  }
}

export function checkpointEventAuthority(journal, event, generation) {
  const previous = [...journal].reverse().find((entry) => entry.check_id === event.check_id)
  const classification = ['flaky', 'invalidated'].includes(event.status)
    && previous?.generation === generation && previous?.attempt === (event.attempt ?? 1)
  const provenance = event.presentation_provenance ?? (classification ? previous.presentation_provenance : null)
  validatePresentationProvenance(provenance)
  return provenance ? { presentation_provenance: structuredClone(provenance) } : {}
}
