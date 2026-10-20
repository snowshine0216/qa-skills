import { checkpointPresentationSha256 } from '../test-plan/checkpointPresentation.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
// Pure: derive result.json's v2 check_results[] from a check journal (checkJournal.mjs)
// and the immutable manifest (Task 3), and decide single-check carry-forward eligibility
// for redispatch/resume (Task 6, ADR 0024 D7/D9).
//
// deriveCheckResults is intentionally manifest-scoped, not unit-scoped: it maps whatever
// `manifest.checks` the caller passes (the whole manifest, or — as commitResultProjection.mjs
// does — pre-filtered to one execution unit's checks) against the journal's latest event
// per check_id. This keeps the module ignorant of "units" as a concept; the caller decides
// the scope.
import { latestEventsByCheck } from './checkJournal.mjs'

// Pure: the status an un-journaled check reports. Spec: "Omitted secondary checks are
// predeclared conditional, never pass or skipped" — everything else (required/canary)
// defaults to pending.
function defaultStatusFor(check) {
  return check.status_kind === 'conditional' ? 'conditional' : 'pending'
}

// Pure: one result.json check_results[] entry for a single manifest check + its latest
// journal event (or none yet). Carries the exact fingerprint fields carryForwardResults
// (manifestFreeze.mjs) already established at manifest-regen scope — check_id, fixture_name,
// env_build_identity, contract_version — so a committed check_results entry is directly
// comparable via canCarryForwardCheck below, or via carryForwardResults on a fresh regen.
//
// Fix A3 part 3 (Task 8): `check_kind` distinguishes an ITERATION check (dimension/value)
// from an ACCEPTANCE check (action/expected) — schema-2 only; a schema-1/legacy check
// carries none of these tagged-union fields at all, so `check_kind` reports null rather
// than a guessed default. dimension/value/action/expected all pass through verbatim
// (undefined on the check becomes null here, same `?? null` convention as fixture_name/
// coverage_depth/status_kind above) — never inferred from one another.
function toCheckResult(check, event, manifest, presentation) {
  const authority = event?.presentation_provenance ?? null
  const entry = presentation?.entries.find((e) => e.check_id === check.check_id && e.unit_id === check.unit_id)
  const compatibility = !event ? 'unobserved' : !presentation ? (authority ? 'mismatch' : 'legacy') : !authority ? 'unknown'
    : authority.checkpoint_presentation_sha256 === checkpointPresentationSha256(presentation)
      && authority.checkpoint_description_sha256 === sha256Bytes(entry?.text ?? '')
      && authority.coverage_manifest_content_hash === manifest.content_hash
      && authority.source_plan_sha256 === presentation.source_plan_sha256 ? 'match' : 'mismatch'
  const status = event ? event.status : defaultStatusFor(check)
  return {
    presentation_provenance: authority ? structuredClone(authority) : null,
    checkpoint_presentation_sha256: authority?.checkpoint_presentation_sha256 ?? null,
    checkpoint_description_sha256: authority?.checkpoint_description_sha256 ?? null,
    presentation_compatibility: compatibility,
    credit_status: ['unknown', 'mismatch'].includes(compatibility) && !(check.status_kind === 'conditional' && status === 'conditional') ? 'pending' : status,
    ...(entry ? { description: entry.text } : {}),
    check_id: check.check_id,
    source_scenario_id: check.source_scenario_id,
    unit_id: check.unit_id,
    check_kind: check.check_kind ?? null,
    dimension: check.dimension ?? null,
    value: check.value ?? null,
    action: check.action ?? null,
    expected: check.expected ?? null,
    fixture_name: check.fixture_name ?? null,
    coverage_depth: check.coverage_depth ?? null,
    status_kind: check.status_kind ?? null,
    status: event ? event.status : defaultStatusFor(check),
    attempt: event?.attempt ?? 0,
    generation: event?.generation ?? 0,
    evidence: event?.evidence ?? null,
    contract_version: manifest?.coverage_contract_version ?? null,
    env_build_identity: manifest?.env_build_identity ?? null,
  }
}

// Pure: check_results[] for result.json — one entry per `manifest.checks` member, each
// carrying its terminal status (or manifest-declared default), evidence pointer,
// coverage_depth, and fixture/contract/env-build fingerprints.
export function deriveCheckResults(journal, manifest, { checkpointPresentation = null } = {}) {
  const checks = manifest?.checks || []
  const latest = latestEventsByCheck(journal || [])
  return checks.map((check) => toCheckResult(check, latest.get(check.check_id) || null, manifest, checkpointPresentation))
}

// Pure: merge check_results + coverage_depth into an existing (v1-shaped) result.json
// object WITHOUT touching any v1 field — steps_total/steps_pass and every other v1 key
// pass through completely unchanged, so v1 readers see byte-identical values for the
// fields they already know about. Returns a NEW object; never mutates v1Result or journal.
export function extendResultWithChecks(v1Result, journal, manifest, unit, options = {}) {
  const check_results = deriveCheckResults(journal, manifest, options)
  return {
    ...v1Result,
    check_results,
    coverage_depth: unit?.coverage_depth ?? check_results[0]?.coverage_depth ?? null,
    contract_version: manifest?.coverage_contract_version ?? null,
    env_build_identity: manifest?.env_build_identity ?? null,
  }
}

// Pure: the check_ids (sorted) a caller must still account for — every REQUIRED check
// whose final status is still `pending`. "Required" is the same non-conditional reading
// statusAggregate.mjs and defaultStatusFor above already use: only a predeclared
// `conditional` check may legitimately go un-journaled, so anything else that is still
// pending at commit time is a coverage hole worth naming. Fail-closed on purpose — an
// unknown/absent status_kind counts as required rather than being silently hidden.
// Diagnostic input only: this decides nothing about a unit's status or exit code.
export function pendingRequiredCheckIds(checkResults) {
  return (checkResults || [])
    .filter((r) => effectiveCheckStatus(r) === 'pending' && r?.status_kind !== 'conditional')
    .map((r) => r.check_id)
    .sort()
}

// Pure: true ONLY when a prior PASS result's check/fixture/environment-build/execution-
// contract fingerprints all match the check's current expected fingerprint. Any mismatch
// (or a non-'pass' prior status) means the check must replay — no fuzzy matching, no
// partial credit. `prev` is a previously committed check_results[] entry; `cur` is the
// same shape computed fresh from the current manifest (see scenarioRunner.mjs's
// planCheckResume for the caller that builds `cur`).
export function canCarryForwardCheck(prev, cur) {
  if (!prev || !cur) return false
  if (effectiveCheckStatus(prev) !== 'pass' || ['unknown', 'mismatch'].includes(cur.presentation_compatibility)) return false
  if ((prev.checkpoint_presentation_sha256 ?? null) !== (cur.checkpoint_presentation_sha256 ?? null)) return false
  if ((prev.checkpoint_description_sha256 ?? null) !== (cur.checkpoint_description_sha256 ?? null)) return false
  if (prev.check_id !== cur.check_id) return false
  if ((prev.fixture_name ?? null) !== (cur.fixture_name ?? null)) return false
  if (JSON.stringify(prev.env_build_identity ?? null) !== JSON.stringify(cur.env_build_identity ?? null)) return false
  if ((prev.contract_version ?? null) !== (cur.contract_version ?? null)) return false
  return true
}

export const effectiveCheckStatus = (row) => row?.credit_status ?? row?.status
