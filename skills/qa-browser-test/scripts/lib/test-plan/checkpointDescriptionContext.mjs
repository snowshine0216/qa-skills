// Pure packet construction. Packet IDs bind source, manifest, rewrite and whole-unit ownership.
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { resolveCommonSetupRefs } from './commonSetup.mjs'
import { checkpointError } from './checkpointPresentation.mjs'
export const DESCRIPTION_PROMPT_CEILING = 64 * 1024
export const credentialBearing = (text) => /\b(?:password|passwd|pass_env|authorization|bearer|api[_ -]?key|secret|token)\b|https?:\/\/[^\s/]+:[^\s@]+@/i.test(text)

function unitContext(unit, manifest, parsedPlan) {
  const scenario = parsedPlan.scenarios?.find((s) => s.id === unit.source_scenario_id)
  const resolved = resolveCommonSetupRefs(scenario?.steps, parsedPlan.commonSetup)
  const steps = resolved.steps.map((step, step_index) => ({ step_index, action: step.action, expected: step.expected }))
    .filter((step) => !credentialBearing(JSON.stringify(step)))
  const checks = manifest.checks.filter((c) => c.unit_id === unit.id)
  if (resolved.warnings.length || !steps.some((s) => s.action?.trim() && s.expected?.trim())
    || checks.some((c) => credentialBearing(JSON.stringify(c)))) throw checkpointError('CHECKPOINT_DESCRIPTION_SOURCE_UNRESOLVED', { unitId: unit.id })
  return { unit, checks, source: { scenario_id: unit.source_scenario_id, steps },
    dependencies: (manifest.dependencies || []).filter((d) => d.from === unit.id || d.to === unit.id),
    dependency_endpoints: manifest.execution_units.filter((u) => u.id !== unit.id && (manifest.dependencies || []).some((d) =>
      (d.from === unit.id && d.to === u.id) || (d.to === unit.id && d.from === u.id)))
      .map(({ id, source_scenario_id, surface, mode, kind }) => ({ id, source_scenario_id, surface, mode, kind })) }
}
export function descriptionSourceContext(unitIds, manifest, parsedPlan) {
  return manifest.execution_units.filter((u) => unitIds.includes(u.id)).map((u) => unitContext(u, manifest, parsedPlan))
}
function packetOf(units, { coverageManifest, sourcePlanSha256, rewriteRequests = [] }) {
  const owned = new Set(units.flatMap((u) => u.checks.map((c) => c.check_id)))
  const checkIds = coverageManifest.checks.filter((c) => owned.has(c.check_id)).map((c) => c.check_id)
  const identity = { coverage_manifest_content_hash: coverageManifest.content_hash, source_plan_sha256: sourcePlanSha256,
    check_ids: checkIds, rewrite_requests: rewriteRequests }
  const id = sha256Bytes(canonicalLeanJson(identity))
  const prompt = `Author checkpoint action/result descriptions as JSON for exactly the owned checks below. Preserve each negative, prerequisite, fixture, exact value and conditional/secondary/parity scope. A null-dimension parity check needs its source parity action and observable oracle. Every description is one trimmed line, with no check hash or identity comment. Retain exact unit_id/check_id and source_refs using the original resolved step_index. Each entry needs an expected-bearing source reference; acceptance must reference its exact action/expected pair. Mechanical validity does not establish semantic fidelity. Write only the supplied output_file; canonical progress is repository-owned.\n\nReturn exactly {"schema":"qa-browser-checkpoint-description-draft/v1","coverage_manifest_content_hash":"${coverageManifest.content_hash}","source_plan_sha256":"${sourcePlanSha256}","entries":[{"unit_id":"...","check_id":"...","text":"action; observable result","source_refs":[{"scenario_id":"...","step_index":0}]}]}.\n\n${canonicalLeanJson({ packet_id: id, identity, units })}`
  return { id, checkIds, unitIds: units.map((u) => u.unit.id), prompt, identity }
}
export function buildDescriptionPackets(context) {
  const { coverageManifest, parsedPlan, maxPromptBytes = DESCRIPTION_PROMPT_CEILING, ownedCheckIds } = context
  const limit = Math.min(maxPromptBytes, DESCRIPTION_PROMPT_CEILING)
  const units = coverageManifest.execution_units.filter((u) => u.kind === 'browser'
    && (!ownedCheckIds || coverageManifest.checks.some((c) => c.unit_id === u.id && ownedCheckIds.includes(c.check_id))))
    .map((u) => unitContext(u, coverageManifest, parsedPlan))
    .map((u) => ({ ...u, checks: u.checks.filter((c) => !ownedCheckIds || ownedCheckIds.includes(c.check_id)) }))
  const groups = []
  let current = []
  for (const unit of units) {
    const atomicBytes = Buffer.byteLength(packetOf([unit], context).prompt)
    if (atomicBytes > limit) throw checkpointError('CHECKPOINT_DESCRIPTION_PACKET_TOO_LARGE', { unitId: unit.unit.id, bytes: atomicBytes, ceilingBytes: limit })
    if (current.length && Buffer.byteLength(packetOf([...current, unit], context).prompt) > limit) { groups.push(current); current = [] }
    current = [...current, unit]
  }
  if (current.length) groups.push(current)
  return groups.map((group) => packetOf(group, context))
}
