// Task 7 (coverage-contract v3): PURE consumption of the planner's
// qa_execution_contract.json sidecar (plan-constraints "Execution contract,
// scheduling, and run accounting"). Owns the rollout-mode decision
// (off | shadow | enforce), the fail-closed rules (a present invalid,
// unsupported, or digest-mismatched sidecar throws; a MISSING sidecar on an
// old plan falls back to legacy v1/v2), the projection of contract campaigns
// into an execution VIEW (exactly ONE evidence-first master unit per campaign
// — never every authoring surface — plus canary units carrying their unlock
// contracts), and the frozen coverage-contract v3 manifest. Schema validation
// is IMPORTED from the producer (qa-plan-orchestrator) — the repo's existing
// cross-skill import precedent (postValidatePhase5a.mjs, inventorySyncHook.mjs)
// — so producer and consumer can never drift on what "valid" means. The import
// is LAZY (inside consumeExecutionContract, the runStage lazy-inventoryQuery
// precedent): partial test fixtures copy only skills/qa-browser-test, and a
// static cross-skill edge here would break every runStage subprocess spawned
// from such a tree even with rollout mode off. No I/O beyond that import.
import { createHash } from 'node:crypto'
import { freezeManifest } from './manifestFreeze.mjs'

export const ROLLOUT_MODES = Object.freeze(['off', 'shadow', 'enforce'])

// Task 7 Fix Round 1 — Finding 1: the enforce-mode DESIGNED boundary. Enforce
// today validates the sidecar, verifies the plan digest, and freezes the v3
// manifest — but live v3 dispatch (scheduling the frozen units through the
// browser-test run loop) is a follow-up increment, not yet wired. Without an
// explicit gate here, runTestPlan would hand the v3 manifest to the v2-only
// progress-store machinery, which throws a misleading v2-shaped error
// ("no coverage-contract v2 manifest available") that looks like a bug in the
// manifest rather than a known, designed boundary. This message is the
// single source of truth for that boundary — imported by both the runStage
// call site and its pinning test so the two can never drift.
export const V3_ENFORCE_DISPATCH_GATE_MESSAGE =
  'coverage-contract v3 enforce dispatch is not yet implemented — the v3 manifest ' +
  'was generated and validated; live dispatch lands behind the browser-test ' +
  'maintainer\'s shadow→enforce approval; run in shadow mode meanwhile'

function rejected(message, code) {
  const err = new Error(message)
  err.code = code
  return err
}

// Pure: resolve the rollout mode from an env object. Default is `off` (legacy
// execution, sidecar ignored — also the ROLLBACK position: flipping back to
// off never deletes artifacts). An unknown value throws rather than silently
// mapping to off: a typo'd `enforce` degrading to legacy would be a fail-open.
export function resolveRolloutMode(env = {}) {
  const raw = String(env.QA_EXECUTION_CONTRACT_MODE ?? '').trim().toLowerCase() || 'off'
  if (!ROLLOUT_MODES.includes(raw)) {
    throw rejected(
      `QA_EXECUTION_CONTRACT_MODE "${raw}" is not one of ${ROLLOUT_MODES.join('/')} — refusing to guess`,
      'EXECUTION_CONTRACT_MODE_INVALID',
    )
  }
  return raw
}

// Pure: does the contract's plan_sha256 match the EXACT final-plan bytes?
export function verifyPlanDigest(contract, planBytes) {
  const actual = createHash('sha256').update(planBytes ?? '').digest('hex')
  return { ok: actual === contract?.plan_sha256, expected: contract?.plan_sha256 ?? null, actual }
}

// The single consumption decision. `off` ignores the sidecar entirely
// (never read, never validated — rollback semantics). A null contract (no
// sidecar on disk) is the old-plan fallback: legacy v1/v2 executes, in shadow
// AND enforce alike. A PRESENT contract must pass producer schema validation
// and the plan-digest check or this throws — fail closed, never partially
// interpreted. `shadow` returns the validated contract but keeps legacy
// execution; `enforce` executes v3. Async ONLY because the producer schema
// module is imported lazily right here (see the module header) — the decision
// logic itself is a pure function of its arguments.
export async function consumeExecutionContract({ mode, contract, planBytes }) {
  if (mode === 'off') return { mode, execute: 'legacy', contract: null, reason: 'rollout-off' }
  if (contract == null) return { mode, execute: 'legacy', contract: null, reason: 'sidecar-absent' }
  const { validateExecutionContract } = await import('../../../../qa-plan-orchestrator/scripts/lib/execution/executionContractSchema.mjs')
  const { ok, failures } = validateExecutionContract(contract)
  if (!ok) {
    throw rejected(
      `qa_execution_contract.json is present but invalid — failing closed, never partially interpreted (${failures.slice(0, 3).join('; ')})`,
      'EXECUTION_CONTRACT_INVALID',
    )
  }
  const digest = verifyPlanDigest(contract, planBytes)
  if (!digest.ok) {
    throw rejected(
      `qa_execution_contract.json plan_sha256 digest mismatch (contract ${digest.expected} != plan ${digest.actual}) — the plan moved out from under the contract; failing closed`,
      'EXECUTION_CONTRACT_DIGEST_MISMATCH',
    )
  }
  return { mode, execute: mode === 'enforce' ? 'v3' : 'legacy', contract }
}

// Campaign status -> the master unit's initial status. The vocabulary is the
// exact ten-state contract set (checkJournal.mjs V3_UNIT_STATUSES); campaigns
// only ever declare the six planner-side states.
const INITIAL_MASTER_STATUS = Object.freeze({
  pending: 'pending', conditional: 'conditional', deferred: 'deferred',
  manual_required: 'manual_required', blocked: 'blocked', unsupported: 'unsupported',
})

function masterUnitOf(campaign) {
  return {
    unit_id: `${campaign.id}:master`,
    campaign_id: campaign.id,
    display_id: `${campaign.display_id}:master`,
    role: 'master',
    canary_kind: null,
    unlock_when: null,
    surface: campaign.master?.surface ?? null,
    mode: campaign.master?.mode ?? null,
    priority: campaign.priority,
    route: campaign.route,
    fixture: campaign.fixture ?? null,
    check_ids: (campaign.checks ?? []).map((c) => c.id),
    depends_on_campaigns: campaign.depends_on ?? [],
    initial_status: INITIAL_MASTER_STATUS[campaign.status] ?? 'pending',
  }
}

// A canary re-executes ONE representative check on its own coordinate — never
// the campaign's full check list (that is the master's job); its unit id is
// semantic (campaign id + kind + coordinate), ordinals stay display-only.
function canaryUnitsOf(campaign) {
  return (campaign.canaries ?? []).map((canary, i) => ({
    unit_id: `${campaign.id}:canary:${canary.kind}:${canary.surface}${canary.mode ? `/${canary.mode}` : ''}`,
    campaign_id: campaign.id,
    display_id: `${campaign.display_id}:canary-${i + 1}`,
    role: 'canary',
    canary_kind: canary.kind,
    unlock_when: canary.unlock_when ?? 'master_pass',
    surface: canary.surface,
    mode: canary.mode ?? null,
    priority: campaign.priority,
    route: campaign.route,
    fixture: campaign.fixture ?? null,
    check_ids: (campaign.checks ?? []).slice(0, 1).map((c) => c.id),
    depends_on_campaigns: campaign.depends_on ?? [],
    initial_status: campaign.status === 'unsupported' ? 'unsupported' : 'conditional',
  }))
}

// Pure: project a validated contract into the execution view the scheduler /
// journal / metrics operate on. Exactly one master unit per campaign; every
// canary starts `conditional` (inactive) until an unlock/activation event.
export function buildV3ExecutionView(contract) {
  const campaigns = contract?.campaigns ?? []
  return {
    coverage_contract_version: 3,
    feature_id: contract?.feature_id ?? null,
    plan_sha256: contract?.plan_sha256 ?? null,
    campaigns,
    units: campaigns.flatMap((campaign) => [masterUnitOf(campaign), ...canaryUnitsOf(campaign)]),
  }
}

// Pure: the frozen browser coverage-contract v3 manifest derived from the
// sidecar. Content-addressed via the SAME freezeManifest v2 uses, so identical
// contracts always re-derive the identical content_hash (idempotent resume).
export function buildV3Manifest(contract) {
  const view = buildV3ExecutionView(contract)
  const checks = view.campaigns.flatMap((campaign) => (campaign.checks ?? []).map((check) => ({
    check_id: check.id,
    campaign_id: campaign.id,
    action: check.action,
    oracle: check.oracle,
    action_kind: check.action_kind,
    oracle_kind: check.oracle_kind,
    values: check.values,
    fixture_name: campaign.fixture ?? null,
    priority: campaign.priority,
  })))
  return freezeManifest({
    coverage_contract_version: 3,
    execution_contract_schema_version: contract?.execution_contract_schema_version ?? null,
    feature_id: contract?.feature_id ?? null,
    plan_sha256: contract?.plan_sha256 ?? null,
    execution_units: view.units,
    checks,
    expected_counts: { campaigns: view.campaigns.length, units: view.units.length, checks: checks.length },
    content_hash: null,
  })
}
