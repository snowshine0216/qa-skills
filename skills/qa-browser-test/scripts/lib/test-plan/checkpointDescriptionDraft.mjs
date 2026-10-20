// Pure structural draft gate; semantic fidelity remains the reviewer's responsibility.
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { PRESENTATION_SCHEMA, validateCheckpointPresentation } from './checkpointPresentation.mjs'
import { credentialBearing } from './checkpointDescriptionContext.mjs'
export const DESCRIPTION_DRAFT_CEILING = 64 * 1024
export function validateDescriptionDraft(draft, packet, context) {
  const expectedKeys = 'coverage_manifest_content_hash,entries,schema,source_plan_sha256'
  if (!draft || Object.keys(draft).sort().join(',') !== expectedKeys
    || draft.schema !== 'qa-browser-checkpoint-description-draft/v1'
    || draft.coverage_manifest_content_hash !== context.coverageManifest.content_hash
    || draft.source_plan_sha256 !== context.sourcePlanSha256 || !Array.isArray(draft.entries)
    || draft.entries.length !== packet.checkIds.length
    || draft.entries.some((e, i) => e?.check_id !== packet.checkIds[i] || credentialBearing(e?.text ?? ''))) return { ok: false }
  if (context.baseEntries && draft.entries.every((e) => canonicalLeanJson(e) === canonicalLeanJson(context.baseEntries.find((b) => b.check_id === e.check_id)))) return { ok: false }
  const candidate = { schema: PRESENTATION_SCHEMA, format: 'prose-v1', generator_contract_version: 1,
    coverage_manifest_content_hash: draft.coverage_manifest_content_hash,
    source_plan_sha256: draft.source_plan_sha256, entries: draft.entries }
  const valid = validateCheckpointPresentation(candidate, { manifest: { ...context.coverageManifest,
    checks: context.coverageManifest.checks.filter((c) => packet.checkIds.includes(c.check_id)) },
  parsedPlan: context.parsedPlan, sourcePlanSha256: context.sourcePlanSha256 })
  return valid.ok ? { ok: true, entries: structuredClone(draft.entries) }
    : { ok: false, code: valid.violations[0].kind }
}
