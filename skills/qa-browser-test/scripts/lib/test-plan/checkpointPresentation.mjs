import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { resolveCommonSetupRefs } from './commonSetup.mjs'

export const PRESENTATION_SCHEMA = 'qa-browser-checkpoint-presentation/v1'
export const PRESENTATION_MARKER = '<!-- checkpoint_presentation_format: prose-v1 -->'
export const checkpointPresentationSha256 = (presentation) => sha256Bytes(canonicalLeanJson(presentation))
export function checkpointError(code, detail = {}) {
  return Object.assign(new Error(code), { code, ...detail })
}
const keysEqual = (value, keys) => value && typeof value === 'object'
  && !Array.isArray(value) && Object.keys(value).sort().join(',') === [...keys].sort().join(',')
const digest = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const violation = (kind, detail = {}) => ({ kind, detail })

function textValid(text, checks) {
  return typeof text === 'string' && text.length > 0 && text === text.trim()
    && !/[\r\n\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u.test(text)
    && !/<!--|-->|^#{1,6}\s|\[[ xX!~]\]|[a-f0-9]{64}/.test(text)
    && !checks.some((check) => text.includes(check.check_id))
}
function sourceViolations(entry, check, unit, parsedPlan) {
  const scenario = parsedPlan?.scenarios?.find((s) => s.id === unit?.source_scenario_id)
  const resolved = resolveCommonSetupRefs(scenario?.steps || [], parsedPlan?.commonSetup || [])
  const refs = entry.source_refs
  if (!Array.isArray(refs) || refs.length === 0 || resolved.warnings.length) return [violation('CHECKPOINT_SOURCE_REF_INVALID', { check_id: check?.check_id })]
  const steps = refs.map((ref) => keysEqual(ref, ['scenario_id', 'step_index'])
    && ref.scenario_id === unit?.source_scenario_id && Number.isInteger(ref.step_index) && ref.step_index >= 0
    ? resolved.steps[ref.step_index] : null)
  const valid = steps.every(Boolean) && steps.some((s) => typeof s.expected === 'string' && s.expected.trim())
    && (check?.check_kind !== 'acceptance' || steps.some((s) => s?.action === check.action && s?.expected === check.expected))
  return valid ? [] : [violation('CHECKPOINT_SOURCE_REF_INVALID', { check_id: check?.check_id })]
}
function entryViolations(entries, manifest, parsedPlan) {
  const browser = new Map((manifest?.execution_units || []).filter((u) => u.kind === 'browser').map((u) => [u.id, u]))
  const checks = (manifest?.checks || []).filter((c) => browser.has(c.unit_id))
  const seen = new Set()
  const texts = new Set()
  const violations = entries.length === checks.length ? [] : [violation('CHECKPOINT_PRESENTATION_MEMBERSHIP')]
  entries.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) { violations.push(violation('CHECKPOINT_PRESENTATION_MEMBERSHIP', { index })); return }
    const check = checks[index]
    if (!keysEqual(entry, ['unit_id', 'check_id', 'text', 'source_refs']) || !check
      || check.unit_id !== entry.unit_id || check.check_id !== entry.check_id || seen.has(entry.check_id)) {
      violations.push(violation('CHECKPOINT_PRESENTATION_MEMBERSHIP', { index }))
    }
    seen.add(entry.check_id)
    if (!textValid(entry.text, checks)) violations.push(violation('CHECKPOINT_DESCRIPTION_INVALID', { index }))
    const key = JSON.stringify([entry.unit_id, entry.text])
    if (texts.has(key)) violations.push(violation('CHECKPOINT_DESCRIPTION_AMBIGUOUS', { unit_id: entry.unit_id }))
    texts.add(key)
    violations.push(...sourceViolations(entry, check, browser.get(entry.unit_id), parsedPlan))
  })
  return violations
}
export function validateCheckpointPresentation(presentation, { manifest, parsedPlan, sourcePlanSha256 } = {}) {
  if (!keysEqual(presentation, ['schema', 'format', 'generator_contract_version', 'coverage_manifest_content_hash', 'source_plan_sha256', 'entries'])
    || presentation.schema !== PRESENTATION_SCHEMA || presentation.format !== 'prose-v1'
    || presentation.generator_contract_version !== 1 || !Array.isArray(presentation.entries)) {
    return { ok: false, violations: [violation('CHECKPOINT_PRESENTATION_UNSUPPORTED')] }
  }
  const violations = [
    ...(!digest(sourcePlanSha256) || presentation.source_plan_sha256 !== sourcePlanSha256 ? [violation('CHECKPOINT_PRESENTATION_SOURCE_MISMATCH')] : []),
    ...(!digest(manifest?.content_hash) || presentation.coverage_manifest_content_hash !== manifest.content_hash ? [violation('CHECKPOINT_PRESENTATION_MANIFEST_MISMATCH')] : []),
    ...entryViolations(presentation.entries, manifest, parsedPlan),
  ]
  return { ok: violations.length === 0, violations }
}
export function createCheckpointPresentation({ manifest, parsedPlan, sourcePlanSha256, entries }) {
  const document = { schema: PRESENTATION_SCHEMA, format: 'prose-v1', generator_contract_version: 1,
    coverage_manifest_content_hash: manifest?.content_hash, source_plan_sha256: sourcePlanSha256,
    entries: structuredClone(entries) }
  const result = validateCheckpointPresentation(document, { manifest, parsedPlan, sourcePlanSha256 })
  if (!result.ok) throw checkpointError(result.violations[0].kind, { violations: result.violations })
  return document
}
