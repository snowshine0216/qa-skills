// Task 7 Step 2 — failing-first tests for coverage-contract v3 consumption of the
// planner's qa_execution_contract.json sidecar (plan-constraints "Execution contract,
// scheduling, and run accounting"). Covers: rollout modes off|shadow|enforce, fail-closed
// rules for present-invalid/digest-mismatched sidecars, one evidence-first master per
// campaign, P0/P1-before-P2/P3 scheduling, mandatory-canary unlock on master pass,
// failure propagation (product/fixture/reset/run-pausing), ordered journey legs,
// state-compatible batching, semantic evidence IDs, exact unit-status vocabulary from
// one append-only journal, and amplification metrics/gates.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  ROLLOUT_MODES, resolveRolloutMode, consumeExecutionContract, buildV3ExecutionView,
  buildV3Manifest,
} from '../../lib/coverage-contract/executionContractV3.mjs'
import { assertV3ManifestIntegrity } from '../../lib/coverage-contract/v3ManifestIntegrity.mjs'
import {
  selectRunnableUnits, activationEventsAfterMasterPass, propagationEventsForFailure,
  batchStateCompatible, isRunComplete,
} from '../../lib/coverage-contract/campaignScheduler.mjs'
import { V3_UNIT_STATUSES, appendUnitEvent } from '../../lib/coverage-contract/checkJournal.mjs'
import { deriveUnitStatuses, aggregateV3Run } from '../../lib/coverage-contract/statusAggregate.mjs'
import { computeAmplificationMetrics, checkAmplificationGates } from '../../lib/coverage-contract/amplificationMetrics.mjs'
import { selectContractMaster } from '../../lib/coverage-contract/masterMode.mjs'
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'
import { buildCampaignSection } from '../../lib/progress-tracking/progressBuilder.mjs'
import { reconcileV3UnitsById } from '../../lib/progress-tracking/progressReconciler.mjs'
import { resolveExecutionContractForRun, generateCoverageExecutionManifest } from '../../lib/coverage-contract/manifestGeneration.mjs'
import { FEEDBACK_ALLOWED_FIELDS } from '../../lib/coverage-contract/feedbackRecorder.mjs'
import { PROBE_EVIDENCE_ALLOWLIST } from '../../../../qa-plan-orchestrator/scripts/lib/execution/executionContractSchema.mjs'
import { DEFAULT_PROBE_EVIDENCE } from '../../../../qa-plan-orchestrator/scripts/lib/execution/executionContractFeedback.mjs'
import { projectV3Scenarios } from '../../lib/coverage-contract/v3DispatchProjection.mjs'
import { buildClarificationClosure } from '../../../../qa-plan-orchestrator/scripts/lib/clarification/closure.mjs'

const PLAN_TEXT = '# BCIN-9999 — QA Plan (final)\n\nNo Iterates: members — v3 comes from the sidecar.\n'
const PLAN_SHA = createHash('sha256').update(PLAN_TEXT).digest('hex')

const cid = (n) => `campaign_${String(n).padStart(8, '0')}`
const chk = (n) => ({
  id: `check_${String(n).padStart(8, '0')}`, display_id: `CHK-${n}`,
  action_kind: 'ui', oracle_kind: 'state',
  action: `perform action ${n}`, oracle: `observe result ${n}`,
  values: [{ dimension: 'data-type', executed: 'Number', claims: ['BigDecimal'] }],
})

function campaign(n, overrides = {}) {
  return {
    id: cid(n), display_id: `CMP-${n}`, priority: 'P0',
    risk_refs: [], fixture: 'RPT_Fixture_A', fixture_binding: 'bound', setup_ref: null,
    route: 'browser', status: 'pending', scenario_titles: [`Scenario ${n}`],
    required_initial_state: [], state_mutations: [],
    reset_strategy: { kind: 'none', evidence_ref: null },
    idempotent: true, depends_on: [], must_run_in_order: false,
    master: {
      surface: 'Library-Report', mode: 'authoring', selection_reason: 'evidence-named surface',
      rejected_coordinates: [{ surface: 'WebStation-Report', reason: 'higher setup cost' }],
    },
    canaries: [], checks: [chk(n * 10 + 1), chk(n * 10 + 2)],
    ...overrides,
  }
}

function contractFixture(campaigns, extra = {}) {
  return {
    execution_contract_schema_version: 1,
    browser_coverage_contract_version: 3,
    feature_id: 'BCIN-9999', plan_sha256: PLAN_SHA,
    knowledge_feedback: [], campaigns, manual_gates: [], deferred_coverage: [], id_migrations: [],
    ...extra,
  }
}

const mandatoryCanary = (surface) => ({ surface, mode: 'consumption', kind: 'mandatory', unlock_when: 'master_pass' })
const diagnosticCanary = (surface) => ({ surface, mode: 'consumption', kind: 'diagnostic', unlock_when: 'always' })
const budgetCanary = (surface) => ({ surface, mode: 'consumption', kind: 'budget', unlock_when: 'master_pass' })

// ── rollout mode resolution ────────────────────────────────────────────────────

describe('resolveRolloutMode', () => {
  it('defaults to enforce when the env carries no mode', () => {
    expect(resolveRolloutMode({})).toBe('enforce')
    expect(ROLLOUT_MODES).toEqual(['off', 'shadow', 'enforce'])
  })

  it.each(['off', 'shadow', 'enforce'])('reads QA_EXECUTION_CONTRACT_MODE=%s', (mode) => {
    expect(resolveRolloutMode({ QA_EXECUTION_CONTRACT_MODE: mode })).toBe(mode)
  })

  it('fails closed on an unknown mode instead of silently mapping it', () => {
    expect(() => resolveRolloutMode({ QA_EXECUTION_CONTRACT_MODE: 'enforcee' })).toThrow(/enforcee/)
  })
})

// ── consumption decision: off / shadow / enforce, fallback, fail-closed ───────

describe('consumeExecutionContract', () => {
  it('off ignores the sidecar entirely — even an invalid one — and executes legacy (rollback path)', async () => {
    const garbage = { execution_contract_schema_version: 99 }
    const decision = await consumeExecutionContract({ mode: 'off', contract: garbage, planBytes: Buffer.from(PLAN_TEXT) })
    expect(decision).toMatchObject({ mode: 'off', execute: 'legacy', contract: null })
  })

  it('absent sidecar falls back to legacy v1/v2 in shadow AND enforce (old plans keep working)', async () => {
    for (const mode of ['shadow', 'enforce']) {
      const decision = await consumeExecutionContract({ mode, contract: null, planBytes: Buffer.from(PLAN_TEXT) })
      expect(decision).toMatchObject({ mode, execute: 'legacy', contract: null, reason: 'sidecar-absent' })
    }
  })

  it('present but schema-invalid sidecar fails closed in shadow and enforce', async () => {
    const invalid = contractFixture([]) // zero campaigns is a schema violation
    for (const mode of ['shadow', 'enforce']) {
      await expect(consumeExecutionContract({ mode, contract: invalid, planBytes: Buffer.from(PLAN_TEXT) }))
        .rejects.toThrow(/fail(s|-)? ?closed|invalid/i)
    }
  })

  it('digest-mismatched sidecar fails closed — the plan moved out from under the contract', async () => {
    const contract = contractFixture([campaign(1)])
    const otherPlan = Buffer.from('# some other plan bytes\n')
    for (const mode of ['shadow', 'enforce']) {
      await expect(consumeExecutionContract({ mode, contract, planBytes: otherPlan }))
        .rejects.toThrow(/digest|sha/i)
    }
  })

  it('shadow builds/keeps the v3 contract but executes legacy', async () => {
    const contract = contractFixture([campaign(1)])
    const decision = await consumeExecutionContract({ mode: 'shadow', contract, planBytes: Buffer.from(PLAN_TEXT) })
    expect(decision.execute).toBe('legacy')
    expect(decision.contract).toEqual(contract)
  })

  it('enforce executes v3', async () => {
    const contract = contractFixture([campaign(1)])
    const decision = await consumeExecutionContract({ mode: 'enforce', contract, planBytes: Buffer.from(PLAN_TEXT) })
    expect(decision.execute).toBe('v3')
    expect(decision.contract).toEqual(contract)
  })
})

// ── cross-skill schema pin: canary field shapes can't drift silently (Minor 3) ─
//
// Every other consumeExecutionContract test above already runs its fixture through
// the REAL producer validateExecutionContract (lazily imported inside
// consumeExecutionContract) — but none of those fixtures ever carried a canary, so a
// drift in canary field shapes (surface/kind/unlock_when) would never surface. This
// imports the producer validator directly (the cross-skill import precedent this
// module's own consumeExecutionContract already established) and runs a
// canary-bearing fixture — mandatory + budget + diagnostic — through it.
describe('cross-skill schema pin — canary field shapes (Minor 3)', () => {
  it('a canary-bearing contract fixture (mandatory + budget + diagnostic canaries) validates clean through the REAL producer validateExecutionContract', async () => {
    const { validateExecutionContract } = await import('../../../../qa-plan-orchestrator/scripts/lib/execution/executionContractSchema.mjs')
    const c = campaign(1, {
      canaries: [
        mandatoryCanary('WebStation-Report'),
        budgetCanary('Library-Dashboard'),
        diagnosticCanary('Mobile-Report'),
      ],
    })
    const { ok, failures } = validateExecutionContract(contractFixture([c]))
    expect(failures).toEqual([])
    expect(ok).toBe(true)
  })

  it('a mandatory canary that unlocks on anything other than master_pass fails the REAL producer validator — the consumer must never build one', async () => {
    const { validateExecutionContract } = await import('../../../../qa-plan-orchestrator/scripts/lib/execution/executionContractSchema.mjs')
    const brokenMandatory = { ...mandatoryCanary('WebStation-Report'), unlock_when: 'always' }
    const c = campaign(1, { canaries: [brokenMandatory] })
    const { ok, failures } = validateExecutionContract(contractFixture([c]))
    expect(ok).toBe(false)
    expect(failures.some((f) => /mandatory and must unlock on master_pass only/.test(f))).toBe(true)
  })
})

// ── view: one evidence-first master per campaign, semantic IDs, statuses ──────

describe('buildV3ExecutionView — masters', () => {
  it('emits exactly ONE master unit per campaign at the contract coordinate — never every authoring surface', () => {
    const c = campaign(1, { canaries: [mandatoryCanary('WebStation-Report'), budgetCanary('Library-Dashboard')] })
    const view = buildV3ExecutionView(contractFixture([c]))
    const masters = view.units.filter((u) => u.role === 'master')
    expect(masters).toHaveLength(1)
    expect(masters[0]).toMatchObject({ campaign_id: cid(1), surface: 'Library-Report', mode: 'authoring' })
  })

  it('keeps frozen user-capability markers available to inventory lane selection', () => {
    const c = campaign(1, { required_initial_state: ['user-capability:subscription-full-privilege'] })
    expect(buildV3ExecutionView(contractFixture([c])).units[0].required_initial_state)
      .toEqual(['user-capability:subscription-full-privilege'])
  })

  it('stamps instance_requirement from required_initial_state and keeps that array as-is', () => {
    const live = campaign(1, { required_initial_state: ['view_filter'] })
    const fresh = campaign(2, { required_initial_state: ['clean_prompt'] })
    const liveUnit = buildV3ExecutionView(contractFixture([live])).units[0]
    const freshUnit = buildV3ExecutionView(contractFixture([fresh])).units[0]
    expect(liveUnit.required_initial_state).toEqual(['view_filter'])
    expect(liveUnit.instance_requirement).toBe('retained_live_instance')
    expect(freshUnit.required_initial_state).toEqual(['clean_prompt'])
    expect(freshUnit.instance_requirement).toBe('fresh_instance')
  })

  it('preserves a schema-v2 non-UI route target without inventing a surface', () => {
    const c = campaign(7, {
      master: null,
      execution_target: {
        kind: 'route', route: 'api', selection_reason: 'explicit scenario route with no Applies-to coordinate', rejected_coordinates: [],
      },
      route: 'api',
      fixture: null,
      fixture_binding: 'unbound',
      dependency_binding: { status: 'none_required', prerequisites: [], reason: 'explicit' },
    })
    const view = buildV3ExecutionView(contractFixture([c], { execution_contract_schema_version: 2 }))
    expect(view.units[0]).toMatchObject({
      surface: null,
      route: 'api',
      execution_target: c.execution_target,
      initial_status: 'manual_required',
    })
  })

  it('keeps an API target out of browser dispatch and projects its routing contract intact', () => {
    const c = campaign(8, {
      master: null,
      execution_target: {
        kind: 'route', route: 'api', selection_reason: 'explicit API-only scenario', rejected_coordinates: [],
      },
      route: 'api',
      fixture: null,
      fixture_binding: 'unbound',
      dependency_binding: {
        status: 'bound', prerequisites: [{ name: 'AUTH_AdminRest_Valid', kind: 'account' }], reason: 'typed binding',
      },
    })
    const manifest = buildV3Manifest(contractFixture([c], { execution_contract_schema_version: 2 }))
    const [scenario] = projectV3Scenarios(manifest)

    expect(scenario).toMatchObject({ status: 'manual_required', testable: false, route: 'api' })
    expect(scenario.v3).toMatchObject({
      route: 'api', execution_target: c.execution_target, dependency_binding: c.dependency_binding,
    })

    const [legacyFrozenScenario] = projectV3Scenarios({
      ...manifest,
      execution_units: [{ ...manifest.execution_units[0], initial_status: 'pending' }],
    })
    expect(legacyFrozenScenario).toMatchObject({ status: 'manual_required', testable: false })
  })

  it('immutably marks only the exact subscription-navigation projection with evidence contract v1', () => {
    const manifest = {
      checks: [{
        check_id: 'check_subscription_navigation',
        action: 'Open the Library subscription list',
        oracle: 'The subscription list renders without an authentication or environment error',
      }],
      execution_units: [{
        unit_id: 'campaign_subscription:master', display_id: 'CMP-S:master', campaign_id: 'campaign_subscription',
        role: 'master', priority: 'P0', initial_status: 'pending', route: 'browser',
        surface: 'Library-SubscriptionList', mode: 'consumption', check_ids: ['check_subscription_navigation'],
      }],
    }
    const before = structuredClone(manifest)

    const [scenario] = projectV3Scenarios(manifest)

    expect(scenario.subscription_navigation_contract_version).toBe(1)
    expect(manifest).toEqual(before)
  })

  it('does not mark a subscription projection whose authoritative oracle is owner-specific', () => {
    const manifest = {
      checks: [{
        check_id: 'check_subscription_owner',
        action: 'Open the Library subscription list',
        oracle: 'The owner-bound SUB_A row is visible',
      }],
      execution_units: [{
        unit_id: 'campaign_subscription_owner:master', display_id: 'CMP-SO:master', campaign_id: 'campaign_subscription_owner',
        role: 'master', priority: 'P0', initial_status: 'pending', route: 'browser',
        surface: 'Library-SubscriptionList', mode: 'consumption', check_ids: ['check_subscription_owner'],
      }],
    }

    expect(projectV3Scenarios(manifest)[0].subscription_navigation_contract_version).toBeUndefined()
  })

  it('selectContractMaster returns the per-campaign declared coordinate with its recorded reason', () => {
    const c = campaign(2)
    expect(selectContractMaster(c)).toEqual({ surface: 'Library-Report', mode: 'authoring', reason: 'evidence-named surface' })
  })

  it('unit ids are deterministic semantic evidence IDs derived from the campaign semantic id', () => {
    const c = campaign(3, { canaries: [mandatoryCanary('WebStation-Report')] })
    const a = buildV3ExecutionView(contractFixture([c]))
    const b = buildV3ExecutionView(contractFixture([c]))
    expect(a.units.map((u) => u.unit_id)).toEqual(b.units.map((u) => u.unit_id))
    for (const u of a.units) expect(u.unit_id).toMatch(new RegExp(`^${cid(3)}`))
  })

  it('maps initial statuses: pending master, conditional canaries, manual_required and unsupported campaigns', () => {
    const gated = campaign(4, { route: 'manual', status: 'manual_required', fixture: null, fixture_binding: 'none_required' })
    const unsupported = campaign(5, { status: 'unsupported' })
    const normal = campaign(6, { canaries: [mandatoryCanary('WebStation-Report')] })
    const contract = contractFixture([normal, gated, unsupported], {
      manual_gates: [{ campaign_id: cid(4), route: 'manual', owner: 'qa-lead', evidence_schema: 'manual-evidence-v1', reason: 'non-browser evidence' }],
    })
    const view = buildV3ExecutionView(contract)
    const byId = new Map(view.units.map((u) => [u.unit_id, u]))
    expect(byId.get(`${cid(6)}:master`).initial_status).toBe('pending')
    expect(view.units.find((u) => u.campaign_id === cid(6) && u.role === 'canary').initial_status).toBe('conditional')
    expect(byId.get(`${cid(4)}:master`).initial_status).toBe('manual_required')
    expect(byId.get(`${cid(5)}:master`).initial_status).toBe('unsupported')
  })
})

// ── scheduling: master-first, priority order, unlock, journeys ────────────────

describe('campaign scheduling', () => {
  it('schedules P0/P1 masters before P2/P3; P2/P3 unlocks only when runnable P0/P1 is terminal', () => {
    const view = buildV3ExecutionView(contractFixture([campaign(1, { priority: 'P0' }), campaign(2, { priority: 'P2' })]))
    let statuses = deriveUnitStatuses(view, [])
    expect(selectRunnableUnits(view, statuses).map((u) => u.campaign_id)).toEqual([cid(1)])

    const journal = appendUnitEvent([], { unit_id: `${cid(1)}:master`, status: 'pass', evidence: 'all checks green' })
    statuses = deriveUnitStatuses(view, journal)
    expect(selectRunnableUnits(view, statuses).map((u) => u.campaign_id)).toContain(cid(2))
  })

  it('mandatory canaries unlock only after master success', () => {
    const view = buildV3ExecutionView(contractFixture([campaign(1, { canaries: [mandatoryCanary('WebStation-Report')] })]))
    const canary = view.units.find((u) => u.canary_kind === 'mandatory')

    let statuses = deriveUnitStatuses(view, [])
    expect(selectRunnableUnits(view, statuses).map((u) => u.unit_id)).not.toContain(canary.unit_id)

    let journal = appendUnitEvent([], { unit_id: `${cid(1)}:master`, status: 'pass', evidence: 'master green' })
    const activations = activationEventsAfterMasterPass(view, `${cid(1)}:master`)
    expect(activations.map((e) => e.unit_id)).toEqual([canary.unit_id])
    journal = activations.reduce((j, e) => appendUnitEvent(j, e), journal)
    statuses = deriveUnitStatuses(view, journal)
    expect(selectRunnableUnits(view, statuses).map((u) => u.unit_id)).toContain(canary.unit_id)
  })

  it('a failed master blocks its dependents and non-diagnostic canaries but activates declared diagnostics; independent P0/P1 keeps running', () => {
    const a = campaign(1, { canaries: [mandatoryCanary('WebStation-Report'), diagnosticCanary('Library-Dashboard')] })
    const b = campaign(2, { depends_on: [cid(1)], must_run_in_order: true })
    const c = campaign(3) // independent P0
    const view = buildV3ExecutionView(contractFixture([a, b, c]))
    const journal = appendUnitEvent([], { unit_id: `${cid(1)}:master`, status: 'fail', evidence: 'assertion mismatch' })
    const statuses = deriveUnitStatuses(view, journal)
    const { pauseRun, events } = propagationEventsForFailure(view, statuses, { unit_id: `${cid(1)}:master`, failure_kind: 'product_assertion' })

    expect(pauseRun).toBe(false)
    const byUnit = new Map(events.map((e) => [e.unit_id, e.status]))
    expect(byUnit.get(`${cid(2)}:master`)).toBe('blocked')
    const mand = view.units.find((u) => u.canary_kind === 'mandatory')
    const diag = view.units.find((u) => u.canary_kind === 'diagnostic')
    expect(byUnit.get(mand.unit_id)).toBe('blocked')
    expect(byUnit.get(diag.unit_id)).toBe('pending') // diagnostics may still run
    expect(byUnit.has(`${cid(3)}:master`)).toBe(false) // independent P0 untouched
  })

  it('cross-surface journeys retain ordered legs: leg 2 runs only after leg 1 master passes', () => {
    const leg1 = campaign(1, { master: { surface: 'Library-Report', mode: 'authoring', selection_reason: 'authoring trigger surface', rejected_coordinates: [] } })
    const leg2 = campaign(2, {
      depends_on: [cid(1)], must_run_in_order: true,
      master: { surface: 'WebStation-Report', mode: 'consumption', selection_reason: 'journey consumption leg', rejected_coordinates: [] },
    })
    const view = buildV3ExecutionView(contractFixture([leg1, leg2]))
    let statuses = deriveUnitStatuses(view, [])
    expect(selectRunnableUnits(view, statuses).map((u) => u.unit_id)).toEqual([`${cid(1)}:master`])

    const journal = appendUnitEvent([], { unit_id: `${cid(1)}:master`, status: 'pass', evidence: 'leg 1 done' })
    statuses = deriveUnitStatuses(view, journal)
    expect(selectRunnableUnits(view, statuses).map((u) => u.unit_id)).toContain(`${cid(2)}:master`)
  })

  it('fixture failure blocks consumers of that fixture only', () => {
    const a = campaign(1, { fixture: 'RPT_Shared' })
    const f = campaign(2, { fixture: 'RPT_Shared' })
    const other = campaign(3, { fixture: 'RPT_Other' })
    const view = buildV3ExecutionView(contractFixture([a, f, other]))
    const journal = appendUnitEvent([], { unit_id: `${cid(1)}:master`, status: 'blocked', evidence: 'fixture unusable' })
    const statuses = deriveUnitStatuses(view, journal)
    const { events } = propagationEventsForFailure(view, statuses, { unit_id: `${cid(1)}:master`, failure_kind: 'fixture' })
    const blocked = events.filter((e) => e.status === 'blocked').map((e) => e.unit_id)
    expect(blocked).toContain(`${cid(2)}:master`)
    expect(blocked).not.toContain(`${cid(3)}:master`)
    for (const e of events) expect(e.reason).toBe('fixture')
  })

  it('reset failure blocks every campaign sharing contaminated state', () => {
    const mutating = campaign(1, {
      idempotent: false, state_mutations: ['grid_sorted'],
      reset_strategy: { kind: 'restore_fixture', evidence_ref: 'setup/restore.md' },
    })
    const sharing = campaign(2, { required_initial_state: ['grid_sorted'] })
    const unrelated = campaign(3, { required_initial_state: ['clean_session'] })
    const view = buildV3ExecutionView(contractFixture([mutating, sharing, unrelated]))
    const statuses = deriveUnitStatuses(view, [])
    const { events } = propagationEventsForFailure(view, statuses, { unit_id: `${cid(1)}:master`, failure_kind: 'reset' })
    const blocked = events.map((e) => e.unit_id)
    expect(blocked).toContain(`${cid(2)}:master`)
    expect(blocked).not.toContain(`${cid(3)}:master`)
  })

  it('auth/environment/build-health failures pause the whole run', () => {
    const view = buildV3ExecutionView(contractFixture([campaign(1), campaign(2)]))
    const statuses = deriveUnitStatuses(view, [])
    for (const kind of ['auth', 'environment', 'build_health']) {
      const { pauseRun, events } = propagationEventsForFailure(view, statuses, { unit_id: `${cid(1)}:master`, failure_kind: kind })
      expect(pauseRun).toBe(true)
      expect(events).toEqual([])
    }
    expect(selectRunnableUnits(view, statuses, { paused: true })).toEqual([])
  })

  it('batches only state-compatible campaigns; a state-mutating campaign is isolated', () => {
    const a = campaign(1, { fixture: 'RPT_A', required_initial_state: ['grid_default'] })
    const b = campaign(2, { fixture: 'RPT_A', required_initial_state: ['grid_default'] })
    const mutating = campaign(3, {
      fixture: 'RPT_A', idempotent: false, state_mutations: ['grid_default'],
      reset_strategy: { kind: 'restore_fixture', evidence_ref: 'setup/restore.md' },
    })
    const batches = batchStateCompatible([a, b, mutating])
    const batchOf = (id) => batches.findIndex((batch) => batch.some((c) => c.id === id))
    expect(batchOf(cid(1))).toBe(batchOf(cid(2)))
    expect(batches[batchOf(cid(3))]).toHaveLength(1)
  })
})

// ── journal + status vocabulary ───────────────────────────────────────────────

describe('append-only journal and exact status vocabulary', () => {
  it('uses one producer/consumer vocabulary for declared probe evidence', () => {
    expect(PROBE_EVIDENCE_ALLOWLIST.every((field) => FEEDBACK_ALLOWED_FIELDS.includes(field))).toBe(true)
    expect(DEFAULT_PROBE_EVIDENCE).toEqual(['surface', 'route', 'status', 'result_ref'])
    expect(PROBE_EVIDENCE_ALLOWLIST).not.toContain('result_status')
    expect(PROBE_EVIDENCE_ALLOWLIST).not.toContain('relative_result_ref')
  })

  it('V3_UNIT_STATUSES is exactly the ten-state contract vocabulary', () => {
    expect(V3_UNIT_STATUSES).toEqual([
      'pending', 'running', 'pass', 'fail', 'conditional', 'deferred',
      'manual_required', 'blocked', 'unsupported', 'cancelled',
    ])
  })

  it('appendUnitEvent is append-only and immutable; invalid statuses and evidence-free terminals are rejected', () => {
    const journal = []
    const next = appendUnitEvent(journal, { unit_id: 'campaign_00000001:master', status: 'running' })
    expect(journal).toEqual([])
    expect(next).toHaveLength(1)
    expect(() => appendUnitEvent(next, { unit_id: 'campaign_00000001:master', status: 'nope' })).toThrow(/invalid|status/i)
    expect(() => appendUnitEvent(next, { unit_id: 'campaign_00000001:master', status: 'fail' })).toThrow(/evidence/i)
  })

  it('redacts evidence before it is journaled', () => {
    const journal = appendUnitEvent([], {
      unit_id: 'campaign_00000001:master', status: 'fail',
      evidence: 'GET https://env/api?authToken=SECRET123 failed',
    })
    expect(JSON.stringify(journal)).not.toContain('SECRET123')
  })

  it('derives statuses from the view initial map overlaid by last journal event per unit; unknown units are rejected', () => {
    const view = buildV3ExecutionView(contractFixture([campaign(1, { canaries: [budgetCanary('WebStation-Report')] })]))
    let journal = appendUnitEvent([], { unit_id: `${cid(1)}:master`, status: 'running' })
    journal = appendUnitEvent(journal, { unit_id: `${cid(1)}:master`, status: 'pass', evidence: 'green' })
    const statuses = deriveUnitStatuses(view, journal)
    expect(statuses.get(`${cid(1)}:master`)).toBe('pass')
    const canary = view.units.find((u) => u.role === 'canary')
    expect(statuses.get(canary.unit_id)).toBe('conditional')
    expect(() => deriveUnitStatuses(view, appendUnitEvent([], { unit_id: 'campaign_ffffffff:master', status: 'running' })))
      .toThrow(/unknown/i)
  })

  it('aggregateV3Run derives ALL tallies from the one journal; conditional/deferred/blocked never block completion, manual_required and pending do', () => {
    const gated = campaign(4, { route: 'manual', status: 'manual_required', fixture: null, fixture_binding: 'none_required' })
    const normal = campaign(1, { canaries: [budgetCanary('WebStation-Report')] })
    const contract = contractFixture([normal, gated], {
      manual_gates: [{ campaign_id: cid(4), route: 'manual', owner: 'qa-lead', evidence_schema: 'manual-evidence-v1', reason: 'non-browser evidence' }],
    })
    const view = buildV3ExecutionView(contract)

    let journal = appendUnitEvent([], { unit_id: `${cid(1)}:master`, status: 'pass', evidence: 'green' })
    let agg = aggregateV3Run(view, journal)
    expect(agg.counts.pass).toBe(1)
    expect(agg.counts.conditional).toBe(1)
    expect(agg.counts.manual_required).toBe(1)
    expect(agg.complete).toBe(false) // manual_required outstanding

    journal = appendUnitEvent(journal, { unit_id: `${cid(4)}:master`, status: 'pass', evidence: 'manual evidence attached' })
    agg = aggregateV3Run(view, journal)
    expect(agg.complete).toBe(true) // remaining conditional canary does NOT block completion
  })
})

// ── amplification metrics ─────────────────────────────────────────────────────

describe('amplification metrics', () => {
  it('initialAmplification = (schedulable masters + mandatory canaries) / unique executable checks', () => {
    const a = campaign(1, { canaries: [mandatoryCanary('WebStation-Report')] }) // 2 checks
    const b = campaign(2) // 2 checks
    const unsupported = campaign(5, { status: 'unsupported' }) // excluded entirely
    const view = buildV3ExecutionView(contractFixture([a, b, unsupported]))
    const m = computeAmplificationMetrics(view, [])
    expect(m.initialAmplification).toBeCloseTo((2 + 1) / 4)
    expect(m.realizedAmplification).toBeCloseTo(m.initialAmplification) // nothing activated yet
  })

  it('conditional/diagnostic canaries count toward realized amplification only when activated', () => {
    const a = campaign(1, { canaries: [diagnosticCanary('WebStation-Report')] })
    const view = buildV3ExecutionView(contractFixture([a]))
    const diag = view.units.find((u) => u.canary_kind === 'diagnostic')
    const before = computeAmplificationMetrics(view, [])
    const journal = appendUnitEvent([], { unit_id: diag.unit_id, status: 'pending', reason: 'activated for diagnosis' })
    const after = computeAmplificationMetrics(view, journal)
    expect(after.realizedAmplification).toBeGreaterThan(before.realizedAmplification)
    expect(after.initialAmplification).toBe(before.initialAmplification)
  })

  it('computes fixture-block rates from journal blocked-for-fixture events and enforces the gates', () => {
    const a = campaign(1, { priority: 'P0' })
    const b = campaign(2, { priority: 'P2' })
    const view = buildV3ExecutionView(contractFixture([a, b]))
    const journal = appendUnitEvent([], { unit_id: `${cid(1)}:master`, status: 'blocked', reason: 'fixture', evidence: 'fixture unusable' })
    const m = computeAmplificationMetrics(view, journal)
    expect(m.p0p1FixtureBlockRate).toBeGreaterThan(0)
    expect(m.totalFixtureBlockRate).toBeGreaterThan(0)
    const gate = checkAmplificationGates(m)
    expect(gate.ok).toBe(false)
    expect(gate.failures.join(' ')).toMatch(/P0\/P1 fixture/i)
  })

  it('passes the gates for a clean run within thresholds', () => {
    const view = buildV3ExecutionView(contractFixture([campaign(1), campaign(2)]))
    const gate = checkAmplificationGates(computeAmplificationMetrics(view, []))
    expect(gate.ok).toBe(true)
    expect(gate.failures).toEqual([])
  })
})

// ── v3 manifest production + legacy preservation ─────────────────────────────

describe('v3 manifest production', () => {
  it('buildV3Manifest produces a frozen coverage-contract v3 manifest from the sidecar', () => {
    const contract = contractFixture([campaign(1, { canaries: [mandatoryCanary('WebStation-Report')] })])
    const manifest = buildV3Manifest(contract)
    expect(manifest.coverage_contract_version).toBe(3)
    expect(manifest.plan_sha256).toBe(PLAN_SHA)
    expect(manifest.execution_units.filter((u) => u.role === 'master')).toHaveLength(1)
    expect(manifest.content_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(buildV3Manifest(contract).content_hash).toBe(manifest.content_hash) // deterministic
  })

  it('copies clarification_sha256 onto the frozen manifest only when the contract has that own-key', () => {
    const digest = '4'.repeat(64)
    const withDigest = contractFixture([campaign(1)], {
      execution_contract_schema_version: 4,
      clarification_sha256: digest,
    })
    const stamped = buildV3Manifest(withDigest)
    expect(stamped.clarification_sha256).toBe(digest)
    const without = buildV3Manifest(contractFixture([campaign(1)]))
    expect(without).not.toHaveProperty('clarification_sha256')
    expect(buildV3Manifest(contractFixture([campaign(1)])).content_hash).toBe(without.content_hash)
  })

  it('rejects a self-hashed manifest whose execution unit references a missing check', () => {
    const manifest = buildV3Manifest(contractFixture([campaign(1)]))
    const inconsistent = {
      ...manifest,
      execution_units: manifest.execution_units.map((unit, index) => (
        index === 0 ? { ...unit, check_ids: ['check_missing'] } : unit
      )),
    }
    const rehashed = { ...inconsistent, content_hash: freezeManifest(inconsistent).content_hash }
    expect(() => assertV3ManifestIntegrity(rehashed)).toThrow(/missing check|check_missing/i)
  })

  it('buildManifest with an executionContract produces v3; without one it preserves v2 exactly', () => {
    const contract = contractFixture([campaign(1)])
    const v3 = buildManifest({ parsedPlan: { scenarios: [] }, objectsToCreate: null, executionContract: contract })
    expect(v3.coverage_contract_version).toBe(3)
    const v2 = buildManifest({ parsedPlan: { scenarios: [] }, objectsToCreate: null })
    expect(v2.coverage_contract_version).toBe(2)
  })
})

// ── v3 semantic IDs through progress artifacts ───────────────────────────────

describe('v3 semantic IDs through progress artifacts', () => {
  it('buildCampaignSection anchors every unit row on its semantic id', () => {
    const view = buildV3ExecutionView(contractFixture([campaign(1, { canaries: [mandatoryCanary('WebStation-Report')] })]))
    const md = buildCampaignSection(view)
    for (const u of view.units) expect(md).toContain(`\`${u.unit_id}\``)
  })

  it('reconcileV3UnitsById ticks strictly by semantic-id content, ignores non-v3 ids, and preserves every id', () => {
    const view = buildV3ExecutionView(contractFixture([campaign(1), campaign(2)]))
    const md = buildCampaignSection(view)
    const out = reconcileV3UnitsById(md, [
      { unit_id: `${cid(1)}:master`, status: 'pass' },
      { unit_id: 'scenario-01', status: 'pass' }, // legacy id — ignored, never a positional fallback
    ])
    expect(out).toContain(`- [x] \`${cid(1)}:master\``)
    expect(out).toContain(`- [ ] \`${cid(2)}:master\``)
    for (const u of view.units) expect(out).toContain(`\`${u.unit_id}\``)
  })
})

// ── runStage rollout plumbing (I/O, temp run dir) ─────────────────────────────

describe('runStage rollout plumbing', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'ecv3-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_TEXT)
  })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  const writeSidecar = (contract) =>
    writeFileSync(join(runDir, 'context', 'qa_execution_contract.json'), JSON.stringify(contract))

  const writeClosedClarification = () => {
    const closure = buildClarificationClosure({
      featureId: 'WIDGET-1',
      planSha256: PLAN_SHA,
      claims: [],
      now: '2026-09-03T12:00:00Z',
    })
    writeFileSync(join(runDir, 'context', 'qa_clarification_closure.json'), JSON.stringify(closure))
    return closure
  }

  it('missing modern closure throws even under mode off', async () => {
    await expect(resolveExecutionContractForRun(runDir, { QA_EXECUTION_CONTRACT_MODE: 'off' }))
      .rejects.toMatchObject({ code: 'CLARIFICATION_CLOSURE_MISSING' })
  })

  it('present invalid closure throws even with the legacy switch', async () => {
    writeFileSync(
      join(runDir, 'context', 'qa_clarification_closure.json'),
      JSON.stringify({ schema_version: 'qa-clarification-closure/v0', status: 'closed' }),
    )
    await expect(resolveExecutionContractForRun(runDir, {
      QA_EXECUTION_CONTRACT_MODE: 'enforce',
      QA_CLARIFICATION_LEGACY: '1',
    })).rejects.toMatchObject({ code: 'CLARIFICATION_CLOSURE_INVALID' })
  })

  it('absence plus the legacy switch restores today\'s sidecar-absent fallback', async () => {
    const decision = await resolveExecutionContractForRun(runDir, {
      QA_EXECUTION_CONTRACT_MODE: 'enforce',
      QA_CLARIFICATION_LEGACY: '1',
    })
    expect(decision).toMatchObject({ execute: 'legacy', reason: 'sidecar-absent' })
  })

  // Real discriminator: manifestGenerationOrdering.test.mjs `does not read the sidecar under mode off, even when reading it would throw`.
  it('mode off returns legacy even when the sidecar is junk JSON', async () => {
    writeClosedClarification()
    writeSidecar({ garbage: true })
    const decision = await resolveExecutionContractForRun(runDir, { QA_EXECUTION_CONTRACT_MODE: 'off' })
    expect(decision).toMatchObject({ mode: 'off', execute: 'legacy', contract: null })
  })

  it('enforce with a valid sidecar executes v3', async () => {
    writeClosedClarification()
    writeSidecar(contractFixture([campaign(1)]))
    const decision = await resolveExecutionContractForRun(runDir, { QA_EXECUTION_CONTRACT_MODE: 'enforce' })
    expect(decision.execute).toBe('v3')
    expect(decision.contract.feature_id).toBe('BCIN-9999')
  })

  it('enforce with a digest-mismatched sidecar fails closed', async () => {
    writeClosedClarification()
    writeSidecar(contractFixture([campaign(1)], { plan_sha256: 'a'.repeat(64) }))
    await expect(resolveExecutionContractForRun(runDir, { QA_EXECUTION_CONTRACT_MODE: 'enforce' }))
      .rejects.toThrow(/digest|sha/i)
  })

  it('enforce with no sidecar falls back to legacy (old plan)', async () => {
    const decision = await resolveExecutionContractForRun(runDir, {
      QA_EXECUTION_CONTRACT_MODE: 'enforce',
      QA_CLARIFICATION_LEGACY: '1',
    })
    expect(decision).toMatchObject({ execute: 'legacy', reason: 'sidecar-absent' })
  })

  it('shadow with a valid sidecar executes legacy while carrying the v3 contract', async () => {
    writeClosedClarification()
    writeSidecar(contractFixture([campaign(1)]))
    const decision = await resolveExecutionContractForRun(runDir, { QA_EXECUTION_CONTRACT_MODE: 'shadow' })
    expect(decision.execute).toBe('legacy')
    expect(decision.contract.feature_id).toBe('BCIN-9999')
  })

  it('generateCoverageExecutionManifest under enforce writes and idempotently returns a v3 manifest; rollback to off leaves artifacts in place', async () => {
    writeClosedClarification()
    writeSidecar(contractFixture([campaign(1)]))
    const env = { QA_EXECUTION_CONTRACT_MODE: 'enforce' }
    const first = await generateCoverageExecutionManifest(runDir, env)
    expect(first.coverage_contract_version).toBe(3)
    expect(existsSync(join(runDir, 'coverage_execution_manifest.json'))).toBe(true)
    const second = await generateCoverageExecutionManifest(runDir, env)
    expect(second.content_hash).toBe(first.content_hash)

    // Rollback = mode off WITHOUT deleting artifacts: the file survives; legacy path resumes.
    const rolledBack = await generateCoverageExecutionManifest(runDir, { QA_EXECUTION_CONTRACT_MODE: 'off' })
    expect(rolledBack).toBeNull() // plan has no Iterates: → legacy v1
    expect(existsSync(join(runDir, 'coverage_execution_manifest.json'))).toBe(true)
  })

  it('generateCoverageExecutionManifest under shadow writes a comparison sidecar but returns the legacy result', async () => {
    writeClosedClarification()
    writeSidecar(contractFixture([campaign(1)]))
    const result = await generateCoverageExecutionManifest(runDir, { QA_EXECUTION_CONTRACT_MODE: 'shadow' })
    expect(result).toBeNull() // legacy v1 plan (no Iterates:) still executes legacy
    const shadowPath = join(runDir, 'coverage_contract_shadow.json')
    expect(existsSync(shadowPath)).toBe(true)
    const shadow = JSON.parse(readFileSync(shadowPath, 'utf8'))
    expect(shadow.coverage_contract_version).toBe(3)
  })
})
