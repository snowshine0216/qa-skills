import { createHash } from 'node:crypto'
import { mergeAffectedCases, routingMetadata } from './unitIdentity.mjs'
import { contextIdentity, contextProof, recipeBase } from './context.mjs'
import { recipeReadiness } from './readiness.mjs'

export const CATEGORY_DIRS = Object.freeze({ issue: 'issues', blocker: 'blockers', excluded_case: 'excluded-cases' })
const textFields = ['title', 'expected', 'actual', 'current_state', 'next_action', 'reset', 'disposition', 'trials', 'controls', 'limitations']
const contextFields = ['run_id', 'unit_id', 'check_id', 'mode', 'attempt', 'source_revision', 'environment', 'project', 'build', 'url', 'username', 'role']
const listFields = ['object_names', 'prerequisites', 'steps', 'intended_steps', 'related_records']
const unavailable = 'Unavailable — not observed yet.'
export const present = (value) => typeof value === 'string' && value.trim().length > 0
export const recordId = (finding) => finding.record_id ?? createHash('sha256')
  .update(JSON.stringify([finding.category, finding.title, contextIdentity(finding)])).digest('hex').slice(0, 24)

export function findingReadiness(record) {
  return recipeReadiness(record, textFields)
}

export function mergeFinding(prior, finding, now) {
  const previous = recipeBase(prior, finding)
  const sourceShard = finding.context?.source_shard ?? previous?.context?.source_shard
  const objectState = finding.context?.object_state ?? previous?.context?.object_state
  const context = { ...Object.fromEntries(contextFields.map((field) => [field, finding.context?.[field] ?? previous?.context?.[field] ?? unavailable])),
    ...(sourceShard !== undefined ? { source_shard: sourceShard } : {}),
    ...(objectState !== undefined ? { object_state: objectState } : {}) }
  const fields = [...textFields, ...listFields, 'category', 'observation_id', 'observation', 'evidence', 'provenance', 'original_disposition', 'decision_reason', 'observation_fingerprint']
  const supplied = Object.fromEntries(fields.filter((field) => finding[field] !== undefined).map((field) => [field, finding[field]]))
  const record = { ...previous, ...supplied, original_disposition: prior?.original_disposition ?? finding.original_disposition,
    original_decision_reason: prior?.original_decision_reason ?? finding.decision_reason, schema_version: 'qbt-execution-finding/v1',
    record_id: recordId(finding), context_fingerprints: { ...contextProof(previous ?? {}), ...contextProof(finding) },
    unit_fingerprints: [...new Set([...(routingMetadata(prior ?? {}).unit_fingerprints ?? []), ...(finding.unit_fingerprints ?? [])])], context, evidence: finding.evidence ?? [], provenance: finding.provenance,

    state: finding.state ?? previous?.state ?? 'open', created_at: previous?.created_at ?? now, updated_at: now,
    affected_cases: mergeAffectedCases(previous?.affected_cases, finding.affected_cases),
    history: previous?.history ?? [] }
  const normalized = { ...record, evidence: record.evidence ?? [], context_id: contextIdentity(record),
    ...Object.fromEntries(textFields.map((field) => [field, record[field] ?? unavailable])),
    ...Object.fromEntries(listFields.map((field) => [field, record[field] ?? []])) }
  const { history, ...snapshot } = normalized
  const observation = { ...snapshot, observed_at: finding.observed_at ?? now, recorded_at: now, attempt: context.attempt }
  return { ...normalized, history: [...history, observation], readiness: findingReadiness(normalized) }
}
