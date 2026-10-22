import { formatExecutionFindings } from '../execution-findings/status.mjs'
import { readVersionedExecutionState } from './versionAdapters.mjs'
const OPEN_STATES = new Set(['confirmed', 'diagnosing', 'reprobe_requested']), BEHAVIORAL_STATES = Object.freeze(['candidate', 'confirmed', 'inconclusive', 'disproved'])
const BEHAVIORAL_SCHEMA = 'qbt-behavioral-finding/v1', RISK_STATES = Object.freeze(['proposed', 'running', 'blocked', 'inconclusive', 'budget_exhausted', 'cancelled', 'passed', 'finding', 'not_explored'])
const present = (value) => typeof value === 'string' && value.trim() !== ''
const sha256 = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value)
const stringList = (value, { allowEmpty = false } = {}) => Array.isArray(value)
  && (allowEmpty || value.length > 0) && value.every(present)
const ageStatus = (now, timestamp) => !timestamp ? 'unavailable' : Date.parse(now) - Date.parse(timestamp) > 5 * 60 * 1000 ? 'stale' : 'fresh'
const newest = (rows, field) => [...(rows ?? [])].filter((row) => row?.[field]).sort((left, right) => String(right[field]).localeCompare(String(left[field])))[0] ?? null
const sortedBlockers = (rows) => [...(rows ?? [])].sort((left, right) => {
  const open = Number(OPEN_STATES.has(right.state)) - Number(OPEN_STATES.has(left.state))
  return open || String(left.blocker_id).localeCompare(String(right.blocker_id))
})
const heldSummary = (rows, heldIds) => {
  if (!rows) return { total: null, status_counts: null, held_attempted: null, held_unattempted: null }
  const held = rows.filter((row) => heldIds.has(row.id) || heldIds.has(row.unit_id)
    || row.member_ids?.some((id) => heldIds.has(id)))
  return { total: rows.length, status_counts: rows.reduce((out, row) => ({ ...out, [row.status]: (out[row.status] ?? 0) + 1 }), {}), held_attempted: held.filter((row) => row.attempted).length,
    held_unattempted: held.filter((row) => !row.attempted).length }
}
const auxiliarySummary = (rows, heldIds) => heldSummary((rows ?? []).map((row) => typeof row === 'string'
  ? { id: row, status: 'pending', attempted: false }
  : { id: row.aux_id ?? row.id, status: row.status ?? row.outcome ?? 'pending', attempted: row.attempted === true }), heldIds)
const terminal = (units) => units?.length > 0
  && units.every((unit) => !['pending', 'running', 'manual_required'].includes(unit.status))
const controlState = ({ errors, blockers, units, policyMode, persistedState, auxiliary, policyAdmission }) => {
  if (errors.length > 0) return 'needs_attention'
  if (policyAdmission) return 'needs_attention'
  if (policyMode === 'enforce' && blockers.some((blocker) => OPEN_STATES.has(blocker.state))) return 'paused_blocker'
  if (persistedState === 'paused_budget' || auxiliary?.some((row) => row.status === 'budget_exhausted')) return 'paused_budget'
  if (persistedState === 'needs_attention') return 'needs_attention'
  if (!terminal(units)) return 'running'
  return units.some((unit) => ['fail', 'blocked', 'unsupported', 'cancelled'].includes(unit.status)) ? 'completed_partial' : 'completed'
}
const canonicalUsage = (usage) => usage?.canonical ?? usage
const measured = (source, value) => Number.isFinite(value) && source?.coverage_status !== 'not_reported'
const provenanceOf = (source, value) => !measured(source, value) ? 'unavailable'
  : source?.coverage_status === 'complete' ? 'known' : 'partial'
const timeProjection = (usage) => { const source = canonicalUsage(usage), duration = source?.totals?.duration_ms
  return { wall_seconds: null, active_seconds: measured(source, duration) ? duration / 1000 : null, idle_seconds: null,
    provenance: provenanceOf(source, duration) }
}
const costProjection = (usage) => { const source = canonicalUsage(usage), amount = source?.totals?.usd_estimate
  return { amount: measured(source, amount) ? amount : null, currency: 'USD',
    provenance: provenanceOf(source, amount) }
}
const findingProjection = (findings) => { const summary = Array.isArray(findings) ? null : findings?.summary ?? null,
  rows = Array.isArray(findings) ? findings : findings?.records ?? [], candidates = rows.filter((finding) => finding.state === 'candidate' || finding.candidate === true)
  const candidateIds = new Set(candidates)
  return { summary, confirmed: rows.filter((finding) => !candidateIds.has(finding)), candidates }
}
const validBehavioralSource = (source) => {
  const execution = source?.execution
  return ['invariant', 'exploration', 'assertion'].includes(source?.candidate_source) && present(source?.result_path)
    && stringList(source?.evidence_refs) && present(execution?.run_id) && ['scenario', 'auxiliary'].includes(execution?.unit_kind)
    && present(execution?.unit_id) && Number.isInteger(execution?.generation) && execution.generation > 0 && sha256(execution?.source_fingerprint)
}
const sameScope = (left, right) => left?.environment_build === right?.environment_build
  && left?.account === right?.account
  && JSON.stringify(left?.prerequisite_ids) === JSON.stringify(right?.prerequisite_ids)
const validScope = (scope) => present(scope?.environment_build) && present(scope?.account)
  && stringList(scope?.prerequisite_ids, { allowEmpty: true })
const dispositionFailure = (record) => {
  if (!['confirmed', 'disproved'].includes(record.confirmation)) return null
  const confirmed = record.confirmation === 'confirmed'
  const evidence = confirmed ? record.confirmation_evidence : record.disposition_evidence
  const common = evidence?.authored_by === 'parent' && present(evidence?.source_ref) && stringList(evidence?.evidence_refs) && sameScope(record.scope, record.claimed_scope)
  if (!common || (confirmed ? evidence.reproduced !== true : !present(evidence.reason))) {
    return `${record.confirmation} requires exact parent disposition evidence`
  }
  if (!confirmed && record.disposition_reason !== evidence.reason) return 'disproof reason does not match its evidence'
  return null
}
const behavioralRecordFailure = (record) => {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return 'record must be an object'
  if (record.schema_version !== BEHAVIORAL_SCHEMA) return `schema_version must be ${BEHAVIORAL_SCHEMA}`
  if (!sha256(record.fingerprint)) return 'fingerprint must be a SHA-256 digest'
  if (!BEHAVIORAL_STATES.includes(record.confirmation)) return 'confirmation state is unsupported'
  if (!['invariant', 'exploration', 'assertion'].includes(record.source)) return 'source is unsupported'
  if (!present(record.oracle?.description) || !present(record.oracle?.source_ref)) return 'oracle must be sourced'
  if (!present(record.expected_behavior) || !present(record.observed_behavior)) return 'expected and observed behavior are required'
  if (!stringList(record.reproduction_steps)) return 'reproduction_steps must be a non-empty string array'
  if (!Number.isInteger(record.occurrences) || record.occurrences < 1) return 'occurrences must be a positive integer'
  const unavailableScope = record.confirmation === 'inconclusive' && record.scope === null
    && record.disposition_reason === 'scope_authority_missing'
  if (!validScope(record.claimed_scope) || (!validScope(record.scope) && !unavailableScope)) return 'scope is malformed'
  if (!Array.isArray(record.sources) || record.sources.length === 0
      || record.sources.some((source) => !validBehavioralSource(source))) return 'sources must carry typed execution evidence'
  return dispositionFailure(record)
}
export function parseBehavioralFindings(raw) {
  const inspected = raw.split('\n').flatMap((line, index) => {
    if (!line.trim()) return []
    try {
      const record = JSON.parse(line)
      const detail = behavioralRecordFailure(record)
      return [{ fingerprint: sha256(record?.fingerprint) ? record.fingerprint : null, record: detail ? null : record,
        error: detail ? { kind: 'invalid_record', line: index + 1, detail } : null }]
    } catch (error) {
      return [{ record: null, error: { kind: 'corrupt', line: index + 1, detail: error.message } }]
    }
  })
  const errors = inspected.length === 0 ? [{ kind: 'invalid_store', line: null, detail: 'store contains no typed records' }] : inspected.flatMap((item) => item.error ? [item.error] : [])
  const latest = new Map(inspected.filter((item) => item.fingerprint).map((item) => [item.fingerprint, item]))
  const records = [...latest.values()].flatMap((item) => item.record ? [item.record] : [])
  return { value: { availability: errors.length > 0 ? 'partial' : 'available', records, errors }, errors, state: errors.length > 0 ? 'partial' : 'available',
    cursor: inspected.length, schema: records[0]?.schema_version ?? null }
}
const partialBehavioralFindings = (source, kind, detail = null) => ({ availability: 'partial', records: [], errors: [{ kind, line: null, ...(detail ? { detail } : {}) }], evidence_path: source?.evidence_path ?? null })
const hasGlobalTriageFailure = (triage) => (Array.isArray(triage?.failures) ? triage.failures : []).some((item) => item?.code === 'BEHAVIORAL_TRIAGE_FAILED')
const plainObject = (value) => value && typeof value === 'object' && !Array.isArray(value)
const validCompletedTriage = (triage) => Array.isArray(triage.failures) && Number.isInteger(triage.store_cursor) && triage.store_cursor >= 0 && (triage.store_sha256 === null || sha256(triage.store_sha256))
const LEGACY_COUNT_FIELDS = Object.freeze(['raw_candidates', 'valid_candidates', 'allowlisted_candidates', 'deduplicated_candidates', 'fallback_suppressed_candidates', 'surviving_product_defect_candidates', 'triage_failures'])
const nonnegativeInteger = (value) => Number.isInteger(value) && value >= 0
const validLegacyTriage = (report, triage) => report.schema_version === 1 && present(report.triaged_at) && plainObject(report.counts) && LEGACY_COUNT_FIELDS.every((field) => nonnegativeInteger(report.counts[field]))
  && Array.isArray(report.scenarios) && Array.isArray(report.triage_failures) && Array.isArray(report.groups) && ['finding_count', 'inconclusive_count', 'rejected_count'].every((field) => nonnegativeInteger(triage[field])) && Array.isArray(triage.failures)
export function gateBehavioralFindingsByTriage(source, { report, reportState = 'missing', storeDigest = null, storeCursor = 0 } = {}) {
  if (reportState === 'missing') return source
  if (reportState !== 'available') return partialBehavioralFindings(source, 'behavioral_triage_unreadable')
  if (!plainObject(report)) return partialBehavioralFindings(source, 'behavioral_triage_invalid_status')
  const triage = report.behavioral_triage
  if (!plainObject(triage)) return partialBehavioralFindings(source, 'behavioral_triage_invalid_status')
  if (triage?.status === undefined) {
    if (!validLegacyTriage(report, triage)) return partialBehavioralFindings(source, 'behavioral_triage_invalid_status')
    return hasGlobalTriageFailure(triage) || hasGlobalTriageFailure(report)
      ? partialBehavioralFindings(source, 'behavioral_triage_failed') : source
  }
  if (!['running', 'succeeded', 'failed'].includes(triage.status) || !Array.isArray(triage.failures)) return partialBehavioralFindings(source, 'behavioral_triage_invalid_status')
  if (triage.status !== 'succeeded') {
    const kind = ['running', 'failed'].includes(triage.status) ? `behavioral_triage_${triage.status}` : 'behavioral_triage_invalid_status'
    return partialBehavioralFindings(source, kind, triage.failures?.[0]?.detail ?? null)
  }
  const exact = !hasGlobalTriageFailure(triage) && validCompletedTriage(triage) && triage.store_sha256 === storeDigest
    && triage.store_cursor === storeCursor
  return exact ? source : partialBehavioralFindings(source, 'behavioral_triage_source_mismatch')
}
const behavioralFindingProjection = (source) => {
  if (!source) return { availability: 'unavailable', counts: null, records: [], errors: [], evidence_path: null }
  const records = source.records ?? []
  const counts = source.availability === 'unavailable' || (records.length === 0 && source.availability === 'partial') ? null : Object.fromEntries(BEHAVIORAL_STATES.map((state) => [state, records.filter((record) => record.confirmation === state).length]))
  return { availability: source.availability, counts, records, errors: source.errors ?? [], evidence_path: source.evidence_path ?? null }
}
const explorationRiskProjection = (source) => {
  const availability = source?.availability ?? 'unavailable', records = source?.records ?? []
  const known = availability === 'available', budgets = records.map((row) => row.budget).filter(Boolean)
  const counts = known ? Object.fromEntries(RISK_STATES.map((state) => [state, records.filter((row) => row.state === state).length])) : null
  const sum = (field, filter = () => true) => budgets.filter(filter).reduce((total, budget) => total + (budget[field] ?? 0), 0)
  return { availability, total: known ? records.length : null, status_counts: counts,
    records: records.map(({ budget: _budget, ...record }) => record),
    time: { spent_seconds: known ? sum('spent_seconds') : null,
      outstanding_reserved_seconds: known ? sum('reserved_seconds', (row) => row.status === 'reserved') : null,
      refunded_seconds: known ? sum('refunded_seconds') : null, provenance: known ? 'known' : availability },
    actions: { used: known ? budgets.reduce((total, row) => total + (row.permits?.length ?? 0), 0) : null,
      limit: known ? sum('permits_total') : null, provenance: known ? 'known' : availability } }
}
export function buildLiveProgress(input) {
  const execution = readVersionedExecutionState(input)
  const blockers = sortedBlockers(input.blockers)
  const heldIds = new Set(blockers.filter((blocker) => input.policyMode === 'enforce' && OPEN_STATES.has(blocker.state))
    .flatMap((blocker) => blocker.derived_hold_ids ?? blocker.affected_ids ?? []))
  const meaningful = newest((input.observations ?? []).filter((row) => row.observation_kind !== 'heartbeat'), 'observed_at')
  const child = newest(input.observations, 'observed_at')
  const parent = newest(input.ticks, 'observed_at')
  const errors = input.inputErrors ?? []
  const top = blockers.find((blocker) => OPEN_STATES.has(blocker.state)) ?? null
  const state = controlState({ errors, blockers, units: execution.units, policyMode: input.policyMode,
    persistedState: input.persistedControlState, auxiliary: input.auxiliary,
    policyAdmission: input.policyAdmission })
  return { schema_version: 'qbt-live-progress/v1', run_identity: { run_id: input.runId ?? null },
    policy_mode: input.policyMode ?? 'legacy', policy_state: input.policyState
      ?? (['off', 'observe', 'enforce'].includes(input.policyMode) ? 'committed' : 'legacy'), control_state: state,
    source_versions: input.sourceVersions ?? {}, event_cursor: input.eventCursor ?? input.observations?.length ?? 0,
    generated_at: input.now,
    coverage: { scenarios: heldSummary(execution.scenarios, heldIds), units: heldSummary(execution.units, heldIds),
      checks: heldSummary(execution.checks, heldIds), auxiliary: auxiliarySummary(input.auxiliary ?? [], heldIds) },
    policy_admission: input.policyAdmission ?? null,
    blockers, observations: input.observations ?? [], findings: findingProjection(input.findings),
    execution_findings: input.executionFindings ?? null, behavioral_findings: behavioralFindingProjection(input.behavioralFindings),
    exploration_risk: explorationRiskProjection(input.explorationRisk), lanes: input.lanes ?? null,
    liveness: { parent: { observed_at: parent?.observed_at ?? null, status: ageStatus(input.now, parent?.observed_at) },
      child: { observed_at: child?.observed_at ?? null, status: ageStatus(input.now, child?.observed_at) },
      meaningful_progress: meaningful,
      freshness: errors.length ? 'partial' : ageStatus(input.now, meaningful?.observed_at ?? child?.observed_at) },
    next_action: input.policyAdmission ? { action: input.policyAdmission.next_action,
      blocker_id: null, reason: input.policyAdmission.reason }
      : top ? { action: top.next_action ?? 'repair_prerequisite', blocker_id: top.blocker_id,
      reason: top.prerequisite_id ?? null }
      : { action: state.startsWith('completed') ? 'complete' : 'continue', blocker_id: null, reason: null },
    time: timeProjection(input.usage), cost: costProjection(input.usage), input_errors: errors }
}
export function formatLiveProgress(live) {
  const units = live.coverage?.units ?? {}
  const sourceState = live.input_errors?.length > 0 ? 'partial' : (live.liveness?.freshness ?? 'unavailable')
  const blocker = live.next_action?.blocker_id ? ` (${live.next_action.blocker_id})` : ''
  return ['Current execution:',
    `  control: ${live.control_state}  source state: ${sourceState}`,
    `  units: ${units.total ?? 'unknown'}  held attempted: ${units.held_attempted ?? 'unknown'}  held unattempted: ${units.held_unattempted ?? 'unknown'}`,
    `  next action: ${live.next_action?.action ?? 'unavailable'}${blocker}`, ...formatExecutionFindings(live.execution_findings)].join('\n')
}
