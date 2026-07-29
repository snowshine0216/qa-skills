// Task 6 Step 3: v1 schema validation for the qa_execution_contract.json
// planner sidecar (plan-constraints "Execution contract, scheduling, and run
// accounting"). Fail-closed: an unknown execution_contract_schema_version is a
// single terminal failure (never partially interpreted); every campaign must
// carry the full state/reset contract; a non-idempotent campaign needs real
// reset evidence; mandatory canaries unlock ONLY on master_pass; checks never
// have empty actions/oracles; deferred_coverage rows need the full approval
// shape; feedback probes stay inside the sanitized allowlist. Pure — no I/O.
import { EXECUTION_ROUTES } from './fixtureFeasibilityContract.mjs'
import { routeForSurface } from './executionRouteInference.mjs'
import { PLATFORM_ROUTES } from './platformRoutes.mjs'
import { RISK_PRIORITIES } from '../risk/riskVectorContract.mjs'

export const EXECUTION_CONTRACT_SCHEMA_VERSION = 1
export const BROWSER_COVERAGE_CONTRACT_VERSION = 3
export const CAMPAIGN_STATUSES = Object.freeze(['pending', 'conditional', 'deferred', 'manual_required', 'blocked', 'unsupported'])
export const CANARY_KINDS = Object.freeze(['mandatory', 'budget', 'diagnostic'])
export const CANARY_UNLOCKS = Object.freeze(['master_pass', 'always'])
export const RESET_KINDS = Object.freeze(['none', 'restore_fixture', 'recreate_fixture', 'fresh_session', 'manual'])
export const GATED_ROUTES = Object.freeze(['manual', 'workstation_native_editor', 'mobile'])
export const FIXTURE_BINDINGS = Object.freeze(['bound', 'none_required', 'unbound'])
export const ID_MIGRATION_KINDS = Object.freeze(['campaign', 'check'])
export const PROBE_EVIDENCE_ALLOWLIST = Object.freeze(['surface', 'route', 'status', 'result_ref', 'environment_alias', 'build', 'observed_at'])
export const PROBE_TARGETS = Object.freeze(['strategy-object-inventory', 'strategy-knowledge'])
export const DEFERRED_REQUIRED_FIELDS = Object.freeze(['risk_id', 'estimated_cost', 'reason', 'approval_role', 'approved_by'])

const trimmed = (value) => String(value ?? '').trim()
const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''
const isP01 = (priority) => priority === 'P0' || priority === 'P1'
const idOf = (prefix) => new RegExp(`^${prefix}_[0-9a-f]{8}$`)

function probeFailures(probe, index, fail) {
  const label = `knowledge_feedback[${index}]`
  if (!idOf('probe').test(trimmed(probe?.probe_id))) fail(`${label}: probe_id is not a canonical probe_<8-hex> semantic id`)
  if (!/^FB-\d+$/.test(trimmed(probe?.display_id))) fail(`${label}: display_id is not an FB-<n> ordinal`)
  if (!nonEmpty(probe?.fixture)) fail(`${label}: fixture is required`)
  if (!nonEmpty(probe?.capability)) fail(`${label}: capability is required`)
  const evidence = Array.isArray(probe?.evidence_required) ? probe.evidence_required : []
  if (evidence.length === 0) fail(`${label}: evidence_required must name at least one allowlisted field`)
  for (const field of evidence.filter((f) => !PROBE_EVIDENCE_ALLOWLIST.includes(f))) {
    fail(`${label}: evidence field "${field}" is outside the sanitized allowlist (${PROBE_EVIDENCE_ALLOWLIST.join('/')})`)
  }
  const targets = Array.isArray(probe?.targets) ? probe.targets : []
  if (targets.length === 0 || targets.some((t) => !PROBE_TARGETS.includes(t))) {
    fail(`${label}: targets must be a non-empty subset of ${PROBE_TARGETS.join('/')}`)
  }
}

function checkFailures(check, label, fail) {
  if (!idOf('check').test(trimmed(check?.id))) fail(`${label}: id is not a canonical check_<8-hex> semantic id`)
  if (!/^CHK-\d+$/.test(trimmed(check?.display_id))) fail(`${label}: display_id is not a CHK-<n> ordinal`)
  if (!nonEmpty(check?.action)) fail(`${label}: action is empty — every check needs a concrete executable action`)
  if (!nonEmpty(check?.oracle)) fail(`${label}: oracle is empty — every check needs an observable oracle`)
  if (!nonEmpty(check?.action_kind)) fail(`${label}: action_kind is required`)
  if (!nonEmpty(check?.oracle_kind)) fail(`${label}: oracle_kind is required`)
  if (!Array.isArray(check?.values)) {
    fail(`${label}: values must be an array`)
    return
  }
  for (const [i, v] of check.values.entries()) {
    if (!nonEmpty(v?.dimension) || !nonEmpty(v?.executed) || !Array.isArray(v?.claims)) {
      fail(`${label}: values[${i}] must carry {dimension, executed, claims[]} — the FIRST Iterates value is executed, the rest are claims`)
    }
  }
}

function stateContractFailures(campaign, label, fail) {
  for (const field of ['required_initial_state', 'state_mutations', 'depends_on', 'risk_refs', 'scenario_titles']) {
    if (!Array.isArray(campaign?.[field])) fail(`${label}: ${field} must be an array — the state/scheduling contract is required, not optional`)
  }
  if (typeof campaign?.idempotent !== 'boolean') fail(`${label}: idempotent must be declared true or false`)
  if (typeof campaign?.must_run_in_order !== 'boolean') fail(`${label}: must_run_in_order must be declared true or false`)
  const reset = campaign?.reset_strategy
  if (!reset || !RESET_KINDS.includes(reset.kind)) {
    fail(`${label}: reset_strategy.kind must be one of ${RESET_KINDS.join('/')}`)
  } else if (campaign?.idempotent === false && (reset.kind === 'none' || !nonEmpty(reset.evidence_ref))) {
    fail(`${label}: a state-mutating campaign requires a real reset contract (kind != none, with evidence_ref)`)
  }
  if (campaign?.idempotent === true && Array.isArray(campaign?.state_mutations) && campaign.state_mutations.length > 0) {
    fail(`${label}: declares state_mutations but claims idempotent — contradictory state contract`)
  }
}

function masterAndCanaryFailures(campaign, label, fail) {
  const master = campaign?.master
  if (!master || !nonEmpty(master.surface) || !nonEmpty(master.selection_reason) || !Array.isArray(master.rejected_coordinates)) {
    fail(`${label}: master must declare surface, selection_reason, and rejected_coordinates[] — no feasible master coordinate means the campaign cannot be promoted`)
  } else {
    for (const [i, r] of master.rejected_coordinates.entries()) {
      if (!nonEmpty(r?.surface) || !nonEmpty(r?.reason)) fail(`${label}: rejected_coordinates[${i}] needs surface and reason`)
    }
  }
  for (const [i, canary] of (Array.isArray(campaign?.canaries) ? campaign.canaries : []).entries()) {
    if (!nonEmpty(canary?.surface)) fail(`${label}: canaries[${i}] needs a surface`)
    if (!CANARY_KINDS.includes(canary?.kind)) fail(`${label}: canaries[${i}] kind must be one of ${CANARY_KINDS.join('/')}`)
    if (!CANARY_UNLOCKS.includes(canary?.unlock_when)) fail(`${label}: canaries[${i}] unlock_when must be one of ${CANARY_UNLOCKS.join('/')}`)
    if (canary?.kind === 'mandatory' && canary?.unlock_when !== 'master_pass') {
      fail(`${label}: canaries[${i}] is mandatory and must unlock on master_pass only`)
    }
  }
}

// A campaign's route must be able to reach the coordinate it is dispatched on. The builder
// now derives one from the other (executionRouteInference.mjs), but this validator also
// reads hand-edited and previously-frozen contracts, and BCIN-8194 is what a silent
// disagreement costs: 20 campaigns declared `route: browser` against mobile-platform
// masters, raised zero failures here, and surfaced two stages later as nine units that
// could not be dispatched at all and two gate waivers a human had to sign.
//
// Only a KNOWN platform is judged. An unregistered one means the surface registry has grown
// past the route table — real, but it is the resolver's job to report, and inventing a
// verdict for it here would be the same guessing this check exists to stop.
function routeSurfaceFailure(campaign, label, fail) {
  const surface = trimmed(campaign?.master?.surface)
  const expected = surface ? routeForSurface(surface, PLATFORM_ROUTES) : null
  if (!expected || expected === campaign?.route) return
  fail(
    `${label}: master surface "${surface}" is a ${expected} coordinate but the campaign declares `
    + `route "${campaign?.route}" — a campaign cannot be dispatched on a surface its route cannot reach`,
  )
}

function campaignFailures(campaign, index, campaignIds, fail) {
  const label = trimmed(campaign?.display_id) || `campaigns[${index}]`
  if (!idOf('campaign').test(trimmed(campaign?.id))) fail(`${label}: id is not a canonical campaign_<8-hex> semantic id`)
  if (!/^CMP-\d+$/.test(trimmed(campaign?.display_id))) fail(`${label}: display_id is not a CMP-<n> ordinal`)
  if (!RISK_PRIORITIES.includes(campaign?.priority)) fail(`${label}: priority must be one of ${RISK_PRIORITIES.join('/')}`)
  if (!EXECUTION_ROUTES.includes(campaign?.route)) fail(`${label}: route "${campaign?.route}" is not one of ${EXECUTION_ROUTES.join('/')} — a P0/P1 campaign without a feasible route cannot be promoted`)
  if (!CAMPAIGN_STATUSES.includes(campaign?.status)) fail(`${label}: status "${campaign?.status}" is not one of ${CAMPAIGN_STATUSES.join('/')}`)
  if (!FIXTURE_BINDINGS.includes(campaign?.fixture_binding)) {
    fail(`${label}: fixture_binding must be one of ${FIXTURE_BINDINGS.join('/')}`)
  } else if (isP01(campaign.priority) && campaign.fixture_binding === 'unbound') {
    fail(`${label}: fixture_binding is "unbound" on a P0/P1 campaign — the fixture must be bound to a real name or declared none_required before promotion (parse-drift/not-yet-classified fixtures fail closed)`)
  }
  stateContractFailures(campaign, label, fail)
  routeSurfaceFailure(campaign, label, fail)
  masterAndCanaryFailures(campaign, label, fail)
  for (const dep of Array.isArray(campaign?.depends_on) ? campaign.depends_on : []) {
    if (!campaignIds.has(dep)) fail(`${label}: depends_on "${dep}" does not resolve to a campaign in this contract`)
  }
  const checks = Array.isArray(campaign?.checks) ? campaign.checks : []
  if (checks.length === 0) fail(`${label}: campaign has zero checks — nothing executable to promote`)
  checks.forEach((check, i) => checkFailures(check, `${label} checks[${i}]`, fail))
}

// `campaigns` is the ALREADY schema-resolved array (see arrayOrFail below) —
// never re-reads contract.campaigns raw, so a non-array value can't crash
// this pass after already being reported as its own failure.
function manualGateFailures(contract, campaigns, fail) {
  const byId = new Map(campaigns.map((c) => [c?.id, c]))
  for (const [i, gate] of (Array.isArray(contract.manual_gates) ? contract.manual_gates : []).entries()) {
    const campaign = byId.get(gate?.campaign_id)
    if (!campaign) fail(`manual_gates[${i}]: campaign_id "${gate?.campaign_id}" does not resolve`)
    if (!GATED_ROUTES.includes(gate?.route)) fail(`manual_gates[${i}]: route must be one of ${GATED_ROUTES.join('/')}`)
    if (campaign && isP01(campaign.priority) && (!nonEmpty(gate?.owner) || !nonEmpty(gate?.evidence_schema))) {
      fail(`manual_gates[${i}]: P0/P1 campaign ${campaign.display_id ?? campaign.id} requires an explicit gate owner and evidence schema`)
    }
  }
  const gated = new Set((contract.manual_gates ?? []).map((g) => g?.campaign_id))
  for (const campaign of campaigns.filter((c) => GATED_ROUTES.includes(c?.route) && !gated.has(c?.id))) {
    fail(`${campaign.display_id ?? campaign.id}: route "${campaign.route}" requires an explicit manual_gates[] entry`)
  }
}

// Fail-closed array read: absent is empty (no complaint — callers decide
// whether empty itself is a failure); present-but-not-an-array is a distinct,
// explicit failure rather than a silent coercion to [].
function arrayOrFail(value, label, fail) {
  if (value === undefined) return []
  if (!Array.isArray(value)) { fail(`${label} must be an array`); return [] }
  return value
}

function idMigrationFailures(contract, fail) {
  const rows = arrayOrFail(contract.id_migrations, 'id_migrations', fail)
  rows.forEach((row, i) => {
    const label = `id_migrations[${i}]`
    if (!nonEmpty(row?.from_id)) fail(`${label}: from_id is required`)
    if (!nonEmpty(row?.to_id)) fail(`${label}: to_id is required`)
    if (!ID_MIGRATION_KINDS.includes(row?.kind)) fail(`${label}: kind must be one of ${ID_MIGRATION_KINDS.join('/')}`)
    if (!nonEmpty(row?.reason)) fail(`${label}: reason is required`)
  })
}

function envelopeFailures(contract, fail) {
  if (contract.browser_coverage_contract_version !== BROWSER_COVERAGE_CONTRACT_VERSION) {
    fail(`browser_coverage_contract_version must be ${BROWSER_COVERAGE_CONTRACT_VERSION} (found ${contract.browser_coverage_contract_version})`)
  }
  if (!nonEmpty(contract.feature_id)) fail('feature_id is required')
  if (!/^[0-9a-f]{64}$/.test(trimmed(contract.plan_sha256))) fail('plan_sha256 must be the sha-256 hex digest of the final plan bytes')
  ;(Array.isArray(contract.deferred_coverage) ? contract.deferred_coverage : []).forEach((row, i) => {
    for (const field of DEFERRED_REQUIRED_FIELDS.filter((f) => !nonEmpty(row?.[f]))) {
      fail(`deferred_coverage[${i}]: ${field} is required — an unapproved deferral is silent trimming`)
    }
  })
}

// Pure: every schema violation as a message. Fail-closed on unknown schema
// versions — nothing else is interpreted when the version is not understood.
export function validateExecutionContract(contract) {
  if (!contract || typeof contract !== 'object') return { ok: false, failures: ['execution contract must be an object'] }
  if (contract.execution_contract_schema_version !== EXECUTION_CONTRACT_SCHEMA_VERSION) {
    return { ok: false, failures: [`unsupported execution_contract_schema_version "${contract.execution_contract_schema_version}" — fail closed (supported: ${EXECUTION_CONTRACT_SCHEMA_VERSION})`] }
  }
  const failures = []
  const fail = (message) => failures.push(message)
  envelopeFailures(contract, fail)
  arrayOrFail(contract.knowledge_feedback, 'knowledge_feedback', fail).forEach((probe, i) => probeFailures(probe, i, fail))
  const campaigns = arrayOrFail(contract.campaigns, 'campaigns', fail)
  if (campaigns.length === 0) {
    fail('campaigns[] is empty — zero parsed scenarios/campaigns is likely parse drift (a plan that failed to parse), not a legitimate empty result; refusing to promote')
  }
  const campaignIds = new Set(campaigns.map((c) => c?.id))
  const seen = new Set()
  campaigns.forEach((campaign, index) => {
    if (seen.has(campaign?.id)) fail(`campaigns[${index}] duplicates campaign id ${campaign?.id}`)
    seen.add(campaign?.id)
    campaignFailures(campaign, index, campaignIds, fail)
  })
  manualGateFailures(contract, campaigns, fail)
  idMigrationFailures(contract, fail)
  return { ok: failures.length === 0, failures }
}
