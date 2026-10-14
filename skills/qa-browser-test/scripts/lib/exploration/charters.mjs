import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import {
  observationHasEvidence, observationOutcomeIdentity,
  trustedDecisionEvidence,
} from './charterDecisionEvidence.mjs'

export { explorationObservationDigest } from './charterDecisionEvidence.mjs'

const present = (value) => typeof value === 'string' && value.trim() !== ''
const digest = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value)
const stringList = (value) => Array.isArray(value) && value.length > 0 && value.every(present)
const same = (left, right) => canonicalLeanJson(left) === canonicalLeanJson(right)
const issue = (code, field) => ({ code, field })
const bounded = (value, max) => Number.isInteger(value) && value >= 1 && value <= max

function authorityIssues(charter, authority) {
  return [
    !authority?.aux_id && present(charter?.charter_id)
      ? issue('CHARTER_ID_PREMATURE', 'charter_id') : null,
    authority?.aux_id && charter?.charter_id !== authority.aux_id
      ? issue('CHARTER_IDENTITY_MISMATCH', 'charter_id') : null,
    !present(authority?.run_id) || charter?.run_id !== authority.run_id
      ? issue('RUN_ID_MISMATCH', 'run_id') : null,
    !Number.isInteger(authority?.generation) || authority.generation < 1
      || charter?.generation !== authority.generation
      || !digest(authority?.source_fingerprint)
      || charter?.source_fingerprint !== authority.source_fingerprint
      ? issue('EXECUTION_IDENTITY_MISMATCH', 'generation') : null,
    !digest(authority?.proposal_digest) || charter?.proposal_digest !== authority.proposal_digest
      ? issue('PROPOSAL_DIGEST_MISMATCH', 'proposal_digest') : null,
    !digest(authority?.base_plan_digest) || charter?.base_plan_digest !== authority.base_plan_digest
      ? issue('BASE_PLAN_DIGEST_MISMATCH', 'base_plan_digest') : null,
    !digest(authority?.base_manifest_digest)
      || charter?.base_manifest_digest !== authority.base_manifest_digest
      ? issue('BASE_MANIFEST_DIGEST_MISMATCH', 'base_manifest_digest') : null,
    !stringList(authority?.requirement_ids)
      || !same(charter?.parent_requirement_ids, authority.requirement_ids)
      ? issue('PARENT_REQUIREMENTS_MISMATCH', 'parent_requirement_ids') : null,
    !stringList(authority?.prerequisite_ids)
      || !same(charter?.prerequisite_ids, authority.prerequisite_ids)
      ? issue('PREREQUISITE_IDS_MISMATCH', 'prerequisite_ids') : null,
    !scopeValid(authority?.scope) || !same(charter?.scope, authority.scope)
      ? issue('SCOPE_MISMATCH', 'scope') : null,
    !Number.isInteger(charter?.reset_epoch) || charter.reset_epoch < 0
      || charter.reset_epoch !== charter?.fixture_lease?.reset_epoch
      || !Number.isInteger(authority?.reset_epoch) || charter.reset_epoch !== authority.reset_epoch
      ? issue('RESET_EPOCH_MISMATCH', 'reset_epoch') : null,
    !leaseValid(authority?.fixture_lease) || !same(charter?.fixture_lease, authority.fixture_lease)
      ? issue('FIXTURE_LEASE_MISMATCH', 'fixture_lease') : null,
    !lineageValid(authority?.lineage) || !same(charter?.lineage, authority.lineage)
      || charter?.depth !== charter?.lineage?.depth
      || charter?.followup_count !== charter?.lineage?.followup_count
      ? issue('LINEAGE_MISMATCH', 'lineage') : null,
  ].filter(Boolean)
}

const leaseValid = (lease) => present(lease?.lease_id) && present(lease.fixture_id)
  && present(lease.account) && Number.isInteger(lease.reset_epoch) && lease.reset_epoch >= 0
const scopeValid = (scope) => present(scope?.environment_build) && present(scope?.account)
  && Array.isArray(scope?.prerequisite_ids) && scope.prerequisite_ids.every(present)
const lineageValid = (lineage) => present(lineage?.seed_id)
  && (lineage.parent_charter_id === null || present(lineage.parent_charter_id))
  && Number.isInteger(lineage.depth) && lineage.depth >= 0 && lineage.depth <= 2
  && Number.isInteger(lineage.followup_count) && lineage.followup_count >= 0
  && lineage.followup_count <= 2

function experimentIssues(charter, authority) {
  const risk = charter?.risk, oracle = charter?.oracle
  const alternatives = charter?.alternatives, actions = charter?.allowed_actions
  const alternativeIds = new Set(Array.isArray(alternatives) ? alternatives.map((row) => row?.id) : [])
  const riskMismatch = !present(risk?.description) || !present(authority?.risk_source?.ref)
    || !digest(authority?.risk_source?.sha256) || risk?.source_ref !== authority.risk_source.ref
    || risk?.source_sha256 !== authority.risk_source.sha256
  return [
    riskMismatch ? issue('RISK_EVIDENCE_MISMATCH', 'risk') : null,
    !present(charter?.hypothesis?.statement) || !present(charter?.hypothesis?.falsifier)
      ? issue('HYPOTHESIS_NOT_FALSIFIABLE', 'hypothesis') : null,
    oracle?.independent !== true ? issue('ORACLE_NOT_INDEPENDENT', 'oracle.independent') : null,
    !present(oracle?.description) || !present(oracle?.source_ref)
      ? issue('ORACLE_SOURCE_MISSING', 'oracle.source_ref') : null,
    !alternativesValid(alternatives) ? issue('ALTERNATIVES_INSUFFICIENT', 'alternatives') : null,
    !resetValid(charter?.reset_recipe) ? issue('RESET_RECIPE_INVALID', 'reset_recipe') : null,
    !actionsValid(actions, alternativeIds) ? issue('ALLOWED_ACTIONS_INVALID', 'allowed_actions') : null,
    !budgetValid(charter?.budget) ? issue('BUDGET_INVALID', 'budget') : null,
    !stopValid(charter?.stop_conditions) ? issue('STOP_CONDITIONS_INVALID', 'stop_conditions') : null,
    !stringList(charter?.expected_evidence)
      ? issue('EXPECTED_EVIDENCE_MISSING', 'expected_evidence') : null,
    !loopCountersValid(charter) ? issue('LOOP_COUNTER_INVALID', 'depth') : null,
  ].filter(Boolean)
}

function alternativesValid(rows) {
  if (!Array.isArray(rows) || rows.length < 2
      || rows.some((row) => !present(row?.id) || !present(row?.explanation))) return false
  return new Set(rows.map((row) => row.id)).size === rows.length
}

const resetValid = (reset) => present(reset?.starting_state) && stringList(reset?.steps)
const budgetValid = (budget) => bounded(budget?.max_seconds, 300)
  && bounded(budget?.max_actions, 12)
const stopValid = (stop) => bounded(stop?.max_no_information, 2)
  && bounded(stop?.max_followups, 2) && bounded(stop?.max_depth, 2)
const loopCountersValid = (charter) => Number.isInteger(charter?.depth) && charter.depth >= 0
  && charter.depth <= 2 && charter.depth <= (charter.stop_conditions?.max_depth ?? -1)
  && Number.isInteger(charter?.followup_count) && charter.followup_count >= 0
  && charter.followup_count <= 2
  && charter.followup_count <= (charter.stop_conditions?.max_followups ?? -1)

function actionsValid(actions, alternativeIds) {
  if (!Array.isArray(actions) || actions.length === 0) return false
  const valid = actions.every((action) => present(action?.id) && present(action?.description)
    && Number.isFinite(action?.cost_seconds) && action.cost_seconds > 0
    && stringList(action?.distinguishes)
    && new Set(action.distinguishes).size === action.distinguishes.length
    && action.distinguishes.every((id) => alternativeIds.has(id)))
  return valid && new Set(actions.map((action) => action.id)).size === actions.length
}

export function validateCharter(charter, authority = {}) {
  const schemaIssues = charter?.schema_version === 'qbt-exploration/v1'
    ? [] : [issue('CHARTER_SCHEMA_INVALID', 'schema_version')]
  const errors = [...schemaIssues, ...authorityIssues(charter, authority),
    ...experimentIssues(charter, authority)]
  return { valid: errors.length === 0, errors,
    oracle_state: errors.some((row) => row.code.startsWith('ORACLE_'))
      ? 'oracle_uncertain' : 'ready' }
}

const repeatedNoInformation = (history, observation) => observation?.status === 'no_information'
  ? [...(history ?? []), observation].filter((row) => row?.status === 'no_information'
    && observationOutcomeIdentity(row) === observationOutcomeIdentity(observation)).length : 0

function weakOracleHeld(oracle, observation) {
  return oracle?.metric?.kind === 'row_count_upper_bound'
    && observation?.metric?.kind === 'row_count'
    && Number.isFinite(observation.metric.value)
    && observation.metric.value < oracle.metric.limit
}

function cheapestDiscriminatingAction(charter, history, observation, knownAbsence) {
  const eliminated = new Set([...(history ?? []), observation]
    .flatMap((row) => row?.eliminated_alternative_ids ?? []))
  const alternatives = new Set(charter.alternatives.map((row) => row.id)
    .filter((id) => !eliminated.has(id)))
  const attempted = new Set([...(history ?? []), observation]
    .filter((row) => stringList(row?.evidence_refs))
    .map((row) => row.action_id).filter(present))
  return charter.allowed_actions.filter((action) => new Set(action.distinguishes
    .filter((id) => alternatives.has(id))).size >= 2)
    .filter((action) => !attempted.has(action.id))
    .filter((action) => !knownAbsence || action.relation === 'surrounding')
    .toSorted((left, right) => left.cost_seconds - right.cost_seconds
      || left.id.localeCompare(right.id))[0] ?? null
}

export function selectNextExperiment({ charter, observation, history = [],
  applicability, known_absence: knownAbsence, positive_control: positiveControl,
  trusted_observation_digests: trustedDigests = [] } = {}) {
  if (applicability !== 'available') {
    return { state: 'not_explored', reason: 'applicability_unavailable' }
  }
  if (typeof knownAbsence !== 'boolean') {
    return { state: 'not_explored', reason: 'known_absence_unknown' }
  }
  if (observation?.status === 'unknown') {
    return { state: 'inconclusive', reason: 'oracle_uncertain' }
  }
  if (charter.followup_count >= charter.stop_conditions.max_followups) {
    return { state: 'stopped', reason: 'followup_limit' }
  }
  if (charter.depth >= charter.stop_conditions.max_depth) {
    return { state: 'stopped', reason: 'depth_limit' }
  }
  if (!observationHasEvidence(observation)) {
    return { state: 'inconclusive', reason: 'evidence_missing' }
  }
  const evidence = trustedDecisionEvidence(observation, history, trustedDigests, charter)
  if (!evidence.currentTrusted) return { state: 'inconclusive', reason: 'evidence_unreceipted' }
  if (repeatedNoInformation(evidence.trustedHistory, observation)
      >= charter.stop_conditions.max_no_information) {
    return { state: 'stopped', reason: 'no_information_limit' }
  }
  if (knownAbsence && (positiveControl?.passed !== true
      || !observationHasEvidence(positiveControl) || !evidence.isTrusted(positiveControl))) {
    return { state: 'inconclusive', reason: 'positive_control_required' }
  }
  const weak = weakOracleHeld(charter.oracle, observation)
  if (charter.oracle?.metric && !weak) {
    return { state: 'inconclusive', reason: 'oracle_uncertain' }
  }
  const action = cheapestDiscriminatingAction(charter, evidence.trustedHistory,
    observation, knownAbsence)
  if (!action) return { state: 'stopped', reason: 'no_discriminating_action' }
  return { state: 'proposed', reason: weak ? 'weak_oracle_held' : 'discriminating_action',
    proposal: { action: structuredClone(action), observation: structuredClone(observation),
      competing_alternative_ids: charter.alternatives.map((row) => row.id)
        .filter((id) => ![...evidence.trustedHistory, observation].flatMap(
          (row) => row?.eliminated_alternative_ids ?? []).includes(id)),
      next_depth: charter.depth + 1, next_followup_count: charter.followup_count + 1 } }
}
