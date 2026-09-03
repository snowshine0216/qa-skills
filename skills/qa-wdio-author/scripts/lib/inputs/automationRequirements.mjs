import {
  AUTOMATION_REQUIREMENTS_VERSION,
  REQUIREMENT_ID_RE,
  REQUIREMENT_KEYS,
  TOP_LEVEL_KEYS,
  exactKeyFailures,
  planSha256,
} from '../../../../qa-plan-orchestrator/scripts/lib/automationRequirements/schema.mjs'
import { adaptE2eExtractToRequirements } from './e2eSuggestions.mjs'

export const SOURCE_REQUIREMENTS_MISSING = 'source automation requirements are missing'
export const SIDECAR_UNPARSEABLE = 'qa_automation_requirements.json is unparseable'
export const SIDECAR_MISSING = 'qa_automation_requirements.json is missing'
export const SIDECAR_PLAN_DIGEST_MISMATCH =
  'qa_automation_requirements.json plan_sha256 digest does not match the plan bytes'

const trimmed = (value) => String(value ?? '').trim()

function copyTargets(targets) {
  if (!Array.isArray(targets)) return []
  return targets.map((row) => ({
    surface: trimmed(row?.surface),
    mode: trimmed(row?.mode),
  }))
}

function copySteps(steps) {
  if (!Array.isArray(steps)) return []
  return steps.map((step) => {
    const copied = {
      action: trimmed(step?.action),
      expected: trimmed(step?.expected),
    }
    if (Array.isArray(step?.claim_keys)) return { ...copied, claim_keys: [...step.claim_keys] }
    return copied
  })
}

function qpoRowToWdio(row) {
  return {
    id: trimmed(row.id),
    source_kind: 'qpo_sidecar',
    title: trimmed(row?.source?.title),
    priority: trimmed(row?.priority) || 'P2',
    targets: copyTargets(row?.targets),
    steps: copySteps(row?.steps),
  }
}

function sidecarStructuralErrors(sidecar) {
  if (sidecar == null || typeof sidecar !== 'object' || Array.isArray(sidecar)) {
    return ['sidecar must be an object']
  }
  const errors = exactKeyFailures(sidecar, TOP_LEVEL_KEYS, 'sidecar')
  if (sidecar.version !== AUTOMATION_REQUIREMENTS_VERSION) {
    errors.push(`sidecar version must be ${AUTOMATION_REQUIREMENTS_VERSION}`)
  }
  if (trimmed(sidecar.feature_id) === '') errors.push('sidecar.feature_id must be a non-empty string')
  if (!Array.isArray(sidecar.requirements)) {
    errors.push('sidecar.requirements must be an array')
    return errors
  }
  sidecar.requirements.forEach((row, index) => {
    const label = `sidecar.requirements[${index}]`
    exactKeyFailures(row, REQUIREMENT_KEYS, label).forEach((error) => errors.push(error))
    if (!REQUIREMENT_ID_RE.test(trimmed(row?.id))) {
      errors.push(`${label} id is not a canonical req_<8-hex> semantic id`)
    }
  })
  return errors
}

function sidecarPlanDigestErrors(sidecar, planText) {
  const missingPlan = planText == null || String(planText) === ''
  if (missingPlan || sidecar.plan_sha256 !== planSha256(planText)) {
    return [SIDECAR_PLAN_DIGEST_MISMATCH]
  }
  return []
}

export function requirementsFromQpoSidecar(sidecar, { planText } = {}) {
  const errors = sidecarStructuralErrors(sidecar)
  if (errors.length > 0) return { ok: false, errors, requirements: [] }
  const digestErrors = sidecarPlanDigestErrors(sidecar, planText)
  if (digestErrors.length > 0) return { ok: false, errors: digestErrors, requirements: [] }
  const requirements = sidecar.requirements
    .filter((row) => row?.disposition?.kind === 'e2e_candidate')
    .map(qpoRowToWdio)
  return { ok: true, errors: [], requirements }
}

export function requirementsFromE2eExtract(extract) {
  return adaptE2eExtractToRequirements(extract)
}

export function selectSourceRequirements({ sidecar, extract, planText } = {}) {
  if (sidecar != null) return requirementsFromQpoSidecar(sidecar, { planText })
  return requirementsFromE2eExtract(extract)
}

export function retainedSourceRequirements(source, contractRequirements) {
  if (!Array.isArray(source?.requirements)) {
    return { ok: false, errors: [SOURCE_REQUIREMENTS_MISSING] }
  }
  const contractIds = new Set(
    (Array.isArray(contractRequirements) ? contractRequirements : [])
      .map((row) => row?.id)
      .filter((id) => typeof id === 'string' && id !== ''),
  )
  const errors = source.requirements.flatMap((row, index) => {
    const id = row?.id
    if (typeof id !== 'string' || id.trim() === '') {
      return [`source requirements[${index}].id must be a non-empty string`]
    }
    if (contractIds.has(id)) return []
    return [`source requirement ${id} is missing from contract.requirements`]
  })
  return errors.length === 0 ? { ok: true, errors: [] } : { ok: false, errors }
}
