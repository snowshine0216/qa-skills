// Split from executionContractBuilder.mjs for the 200-line module limit (the
// same reason executionContractFeedback.mjs was split out of it earlier).
//
// This module answers exactly one question: given ONE state-compatible group of
// scenario metas (or one journey leg), what is the campaign? It owns the four
// decisions that shape a single campaign — its checks, its fixture binding, its
// reset contract, and the campaign envelope itself. Grouping metas INTO those
// groups is executionCampaignGrouping.mjs's job; ordering the resulting
// campaigns and stamping display ordinals stays with the contract builder.
//
// Semantic ids come from risk/semanticId.mjs (`campaign_`/`check_` prefixes);
// ordinals are display-only and are stamped later. The Iterates conversion
// follows references/phase4b-contract.md "Value Equivalence Enforcement": the
// FIRST value on an Iterates line is executed, the rest are visible equivalence
// claims. Pure — no I/O, never mutates inputs.
import { semanticIdFor, classifyOracleKind } from '../risk/semanticId.mjs'
import { selectMasterCoordinate, classifyActionKind } from './executionMasterSelection.mjs'
import { uniqSorted, highestPriority } from './executionCampaignGrouping.mjs'
import { resolveCampaignRoute } from './executionRouteInference.mjs'
import { PLATFORM_ROUTES } from './platformRoutes.mjs'
import { GATED_ROUTES } from './executionRouteGateRules.mjs'
import { projectObservableIterates } from './executionObservableProjection.mjs'
import { buildExecutionTarget } from './executionTarget.mjs'
import { combineScenarioDependencies } from './scenarioDependencyBinding.mjs'

const trimmed = (value) => String(value ?? '').trim()
const isP01 = (priority) => priority === 'P0' || priority === 'P1'

function buildChecks(metas, substitutions) {
  return metas.flatMap((meta) => {
    const values = projectObservableIterates(meta.scenario.iterates, substitutions)
    return (Array.isArray(meta.scenario.steps) ? meta.scenario.steps : [])
      .filter((step) => trimmed(step?.action) !== '' && trimmed(step?.expected) !== '')
      .map((step) => {
        const oracleKind = classifyOracleKind(step.expected)
        return {
          id: semanticIdFor('check', { action: step.action, oracle_kind: oracleKind, values: values.map((v) => `${v.dimension}=${v.executed}`) }),
          display_id: null,
          action_kind: classifyActionKind(step.action),
          oracle_kind: oracleKind,
          action: trimmed(step.action),
          oracle: trimmed(step.expected),
          values,
        }
      })
  })
}

// Fail-closed discriminator between "no fixture required" and "not yet
// bound": a fixture name always wins; absent that, `fixturesRequired === false`
// (the plan genuinely declares no fixtures, e.g. Form B) is the ONLY signal
// that legitimizes `none_required` — an undetermined or true signal with no
// resolved fixture name means the fixture is still `unbound` (the schema
// fail-closes a P0/P1 campaign carrying that state).
function fixtureBindingFor(fixture, fixturesRequired) {
  if (fixture) return 'bound'
  return fixturesRequired === false ? 'none_required' : 'unbound'
}

// A non-idempotent campaign always needs a real restore-evidence pointer. A
// shared Common Setup (CS-N) reference wins when present; absent that, the
// scenario's OWN precondition/opening step is legitimate reset evidence too —
// a plan author who inlines a self-contained setup instead of a shared CS-N
// block still documented how to re-establish required_initial_state. State-
// mutating scenarios are never batched (groupStateCompatible batches only
// idempotent ones), so metas[0] is unambiguously THE scenario here.
function resetStrategyFor(idempotent, setupRef, metas) {
  if (idempotent) return { kind: 'none', evidence_ref: null }
  if (setupRef) return { kind: 'restore_fixture', evidence_ref: `setup/${setupRef}` }
  const scenarioId = trimmed(metas[0]?.scenario?.id)
  return { kind: 'restore_fixture', evidence_ref: scenarioId ? `scenario/${scenarioId}#precondition` : null }
}

// One campaign from one state-compatible group (or one journey leg).
export function buildCampaign(metas, ctx, journeyPriority = null) {
  const titles = metas.map((m) => m.title)
  const priority = journeyPriority ?? highestPriority(metas.map((m) => m.priority))
  const { fixture, route: declaredRoute } = metas[0]
  const setupRef = metas.map((m) => m.setupRef).find(Boolean) ?? null
  const stateMutations = uniqSorted(metas.flatMap((m) => m.stateMutations))
  const idempotent = stateMutations.length === 0
  const { master, canaries } = selectMasterCoordinate(metas.flatMap((m) => m.matrix), ctx.selectionEvidence)
  const executionTarget = buildExecutionTarget(master, declaredRoute)
  // AFTER master selection, not before: an undeclared route is inferred from the surface the
  // campaign is actually dispatched on, and the master is that surface. See
  // executionRouteInference.mjs for why a fixture row cannot answer this.
  const route = resolveCampaignRoute(declaredRoute, master, ctx.platformRoutes ?? PLATFORM_ROUTES)
  return {
    id: semanticIdFor('campaign', { feature: ctx.featureId, scenarios: titles, fixture: fixture ?? '', route }),
    display_id: null,
    priority,
    risk_refs: uniqSorted(metas.flatMap((m) => m.riskRefs)),
    fixture,
    fixture_binding: fixtureBindingFor(fixture, ctx.fixturesRequired),
    dependency_binding: combineScenarioDependencies(metas.map((meta) => meta.dependencyBinding)),
    setup_ref: setupRef,
    route,
    status: GATED_ROUTES.includes(route) ? 'manual_required' : 'pending',
    scenario_titles: titles,
    required_initial_state: uniqSorted(metas.flatMap((m) => m.requiredInitialState)),
    state_mutations: stateMutations,
    reset_strategy: resetStrategyFor(idempotent, setupRef, metas),
    idempotent,
    depends_on: [],
    must_run_in_order: journeyPriority !== null || !idempotent,
    master,
    execution_target: executionTarget,
    canaries: canaries.map((c) => ({ surface: c.surface, mode: c.mode, kind: isP01(priority) ? 'mandatory' : 'budget', unlock_when: 'master_pass' })),
    checks: buildChecks(metas, ctx.observableSubstitutions),
  }
}
