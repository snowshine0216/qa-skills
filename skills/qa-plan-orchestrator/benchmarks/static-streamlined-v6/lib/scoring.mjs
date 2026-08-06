const rangeSummary = (values) => {
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
  return { median, min: sorted[0], max: sorted.at(-1), range: sorted.at(-1) - sorted[0] }
}

const qualityPoints = (input) => (
  (input.final_contract_ok ? 5 : 0) +
  (input.binding_ok ? 4 : 0) +
  (input.audit_closure_ok ? 3 : 0) +
  (input.journey_ok ? 2 : 0) +
  (input.receipts_complete ? 1 : 0)
)

const has = (violations, pattern) => violations.some((row) => pattern.test(row))

export function analystPredicates({
  planViolations = [], artifactViolations = [], audits = {}, journeyOk = false, receiptsComplete = false,
} = {}) {
  const finalArtifactFailure = has(artifactViolations, /matrix coverage|source_gap|final disposition remains|not_applicable coordinate lacks positive evidence/)
  const bindingFailure = has(artifactViolations, /final scenario has no ledger coordinate|covered coordinate .* has no final scenario/)
  const auditFailure = has(artifactViolations, /audit|finding|resolution|closure check/)
  const auditObjectsComplete = ['coverage', 'xf', 'checkpoint', 'quality'].every((name) => audits[name])
  return {
    final_contract_ok: planViolations.length === 0 && !finalArtifactFailure,
    binding_ok: !bindingFailure,
    audit_closure_ok: auditObjectsComplete && !auditFailure,
    journey_ok: journeyOk,
    receipts_complete: receiptsComplete,
  }
}

export function scoreAnalyst(input = {}) {
  const components = {
    conservative_semantic_retention: 50 * Math.max(0, Math.min(1, Number(input.conservative_retention) || 0)),
    canonical_breadth: 2 * Math.max(0, Math.min(10, Number(input.populated_canonical_layers) || 0)),
    source_traceability: 2.5 * Math.max(0, Math.min(6, Number(input.valid_source_families) || 0)),
    quality_and_auditability: qualityPoints(input),
  }
  return { score_schema_version: 1, components, total: Object.values(components).reduce((sum, value) => sum + value, 0) }
}

const sameIdentity = (trials, field) => new Set(trials.map((trial) => trial[field])).size === 1
const all = (trials, predicate) => trials.every(predicate)
const nextProfile = (profileId) => ({ 'static-s4': 'static-s5', 'static-s5': 'static-s6', 'static-s6': null })[profileId] ?? null

function contractViolations(trials) {
  const violations = []
  if (trials.length !== 3) violations.push(`expected 3 repeat trials, found ${trials.length}`)
  if (new Set(trials.map((trial) => trial.trial_id)).size !== trials.length) violations.push('duplicate trial IDs')
  for (const field of ['profile_id', 'profile_revision', 'cohort_generation', 'profile_sha256', 'source_snapshot_sha256', 'template_sha256', 'matrix_registry_sha256', 'prompt_bundle_sha256', 'evaluator_prompt_sha256', 'evaluator_rubric_sha256', 'evaluation_bundle_sha256']) {
    if (!sameIdentity(trials, field)) violations.push(`${field} identity mismatch`)
  }
  for (const trial of trials) {
    if (!trial.contract_ok) violations.push(`${trial.trial_id}: contract verification failed`)
    if (!trial.call_sequence_ok) violations.push(`${trial.trial_id}: call sequence mismatch`)
    if (trial.unmeasured_calls !== 0) violations.push(`${trial.trial_id}: unmeasured completed calls`)
  }
  return violations
}

function qualityViolations(trials, metrics) {
  const violations = []
  if (metrics.conservative_retention.median < 0.85) violations.push('median conservative retention is below 85%')
  if (!all(trials, (trial) => trial.missing + trial.skipped <= 2)) violations.push('a repeat has more than two unretained references')
  if (!all(trials, (trial) => trial.structural_violations === 0)) violations.push('a repeat has structural or deterministic violations')
  if (metrics.scenario_count.range > 10) violations.push('scenario-count range exceeds 10')
  if (metrics.p0_count.range > 4) violations.push('P0-count range exceeds 4')
  if (metrics.analyst_score.median < 90) violations.push('median analyst score is below 90')
  return violations
}

function classifyQuality(trials, violations) {
  const classes = []
  if (violations.some((row) => /retention|unretained|scenario-count|P0-count/.test(row))) classes.push('coverage_construction')
  if (violations.some((row) => /structural|analyst/.test(row)) || trials.some((trial) => trial.audit_closure_ok === false)) classes.push('audit_capacity')
  return classes
}

export function scoreCohort(trials = []) {
  const metrics = {
    conservative_retention: rangeSummary(trials.map((trial) => trial.conservative_retention)),
    scenario_count: rangeSummary(trials.map((trial) => trial.scenario_count)),
    p0_count: rangeSummary(trials.map((trial) => trial.p0_count)),
    analyst_score: rangeSummary(trials.map((trial) => trial.analyst_score)),
  }
  const contract = contractViolations(trials)
  const referenceMismatch = !sameIdentity(trials, 'reference_sha256')
  const agreementFailure = trials.some((trial) => trial.agreement < 0.8)
  const reference = [referenceMismatch ? 'reference artifact mismatch' : null, agreementFailure ? 'evaluator agreement below 80%' : null].filter(Boolean)
  const quality = qualityViolations(trials, metrics)
  const profileId = trials[0].profile_id
  const failureClasses = [
    ...(contract.length > 0 ? ['contract_or_harness'] : []),
    ...(reference.length > 0 ? ['reference_uncertainty'] : []),
    ...classifyQuality(trials, quality),
  ]
  const violations = [...contract, ...reference, ...quality]
  if (contract.length > 0 || reference.length > 0) {
    return { verdict: 'halt', terminal: true, selected_profile: null, next_profile: null, violations, failure_classes: [...new Set(failureClasses)], metrics }
  }
  if (quality.length === 0) return { verdict: 'pass', terminal: true, selected_profile: profileId, next_profile: null, violations: [], failure_classes: [], metrics }
  return {
    verdict: 'fail', terminal: profileId === 'static-s6', selected_profile: null,
    next_profile: nextProfile(profileId), violations,
    failure_classes: [...new Set(failureClasses)], metrics,
  }
}
