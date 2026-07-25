// Task 6 Step 3: PURE builder for qa_execution_contract.json (plan-constraints
// "Execution contract, scheduling, and run accounting"). Consumes the plan's
// parsed scenarios + risk vectors + traceability/spine/feasibility data and
// produces the v1 sidecar: campaigns with one evidence-selected master plus
// canaries, exact state/reset contracts, ordered multi-leg journeys, typed
// sanitized feedback probes (capture instructions ONLY — Phase 7 never claims
// run confirmation), approved deferred coverage, and id_migrations after real
// semantic change. Semantic ids come from risk/semanticId.mjs (`campaign_`/
// `check_`/`probe_` prefixes); ordinals are display-only. The Iterates
// conversion follows references/phase4b-contract.md "Value Equivalence
// Enforcement": the FIRST value on an Iterates line is executed, the rest are
// visible equivalence claims. Pure — no I/O, never mutates inputs.
import { semanticIdFor, classifyOracleKind } from '../risk/semanticId.mjs'
import { selectMasterCoordinate, classifyActionKind } from './executionMasterSelection.mjs'
import {
  PRIORITY_RANK, uniqSorted, highestPriority, indexRisksById,
  deriveScenarioMeta, partitionJourneys, groupStateCompatible,
} from './executionCampaignGrouping.mjs'
import {
  EXECUTION_CONTRACT_SCHEMA_VERSION, BROWSER_COVERAGE_CONTRACT_VERSION, GATED_ROUTES,
} from './executionContractSchema.mjs'
import { buildProbes, buildIdMigrations, normalizeDeferred } from './executionContractFeedback.mjs'
import { applyObservableEscalations, projectObservableIterates } from './executionObservableProjection.mjs'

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
function buildCampaign(metas, ctx, journeyPriority = null) {
  const titles = metas.map((m) => m.title)
  const priority = journeyPriority ?? highestPriority(metas.map((m) => m.priority))
  const { fixture, route } = metas[0]
  const setupRef = metas.map((m) => m.setupRef).find(Boolean) ?? null
  const stateMutations = uniqSorted(metas.flatMap((m) => m.stateMutations))
  const idempotent = stateMutations.length === 0
  const { master, canaries } = selectMasterCoordinate(metas.flatMap((m) => m.matrix), ctx.selectionEvidence)
  return {
    id: semanticIdFor('campaign', { feature: ctx.featureId, scenarios: titles, fixture: fixture ?? '', route }),
    display_id: null,
    priority,
    risk_refs: uniqSorted(metas.flatMap((m) => m.riskRefs)),
    fixture,
    fixture_binding: fixtureBindingFor(fixture, ctx.fixturesRequired),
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
    canaries: canaries.map((c) => ({ surface: c.surface, mode: c.mode, kind: isP01(priority) ? 'mandatory' : 'budget', unlock_when: 'master_pass' })),
    checks: buildChecks(metas, ctx.observableSubstitutions),
  }
}

// An ordered unit (a real multi-leg journey, or a lone fan-out dependent
// anchored to an external predecessor) becomes ORDERED per-leg campaigns
// sharing the chain's priority — leg N depends on leg N-1; masters are
// per-leg, never substituted across surfaces. `dependsOnTitle` (when set) is
// resolved to a real campaign id in a later pass (resolveExternalDependencies),
// since a fan-out dependent's predecessor may be a leg some OTHER unit owns.
function buildOrderedUnit(unit, ctx) {
  const priority = highestPriority(unit.chain.map((m) => m.priority))
  const built = unit.chain.map((leg) => buildCampaign([leg], ctx, priority))
  const linked = built.map((campaign, i) => (i === 0 ? campaign : { ...campaign, depends_on: [built[i - 1].id] }))
  return { rank: PRIORITY_RANK[priority], dependsOnTitle: unit.dependsOnTitle, campaigns: linked }
}

// Pure: patch leg-0's depends_on for units anchored to an external fan-out
// predecessor. Every leg campaign carries scenario_titles === [that leg's
// title] (buildCampaign always gets a single-meta array here), so titles
// resolve to campaign ids 1:1 across every built unit.
function resolveExternalDependencies(orderedUnits) {
  const idByTitle = new Map(orderedUnits.flatMap((u) => u.campaigns.map((c) => [c.scenario_titles[0], c.id])))
  return orderedUnits.map((u) => {
    const predecessorId = u.dependsOnTitle ? idByTitle.get(u.dependsOnTitle) : null
    if (!predecessorId) return u
    const [head, ...rest] = u.campaigns
    return { ...u, campaigns: [{ ...head, depends_on: [predecessorId] }, ...rest] }
  })
}

const singleUnit = (group, ctx) => {
  const campaign = buildCampaign(group, ctx)
  return { rank: PRIORITY_RANK[campaign.priority], headId: campaign.id, campaigns: [campaign] }
}

// P0/P1 first; deterministic within a rank by head campaign id; journey legs
// stay adjacent and ordered. Display ordinals are stamped AFTER ordering.
function orderAndStamp(units) {
  const ordered = [...units].sort((a, b) => (a.rank - b.rank) || a.headId.localeCompare(b.headId)).flatMap((u) => u.campaigns)
  const offsets = ordered.reduce((acc, c) => [...acc, acc[acc.length - 1] + c.checks.length], [0])
  return ordered.map((campaign, i) => ({
    ...campaign,
    display_id: `CMP-${i + 1}`,
    checks: campaign.checks.map((check, j) => ({ ...check, display_id: `CHK-${offsets[i] + j + 1}` })),
  }))
}

// Deterministic scenario->fixture index: fixtures visited in name order so a
// double-claimed scenario resolves identically under reordered inputs.
function indexFixturesByScenario(fixtures) {
  const index = new Map()
  const sorted = [...fixtures].filter((f) => f && trimmed(f.name) !== '').sort((a, b) => trimmed(a.name).localeCompare(trimmed(b.name)))
  for (const fixtureRow of sorted) {
    for (const ref of Array.isArray(fixtureRow.scenarios) ? fixtureRow.scenarios : []) {
      if (!index.has(trimmed(ref))) index.set(trimmed(ref), fixtureRow)
    }
  }
  return index
}

export function buildExecutionContract({
  featureId, planSha256 = null, scenarios = [], riskVectors = [], idMigrations = [],
  deferredCoverage = [], evidenceNamedCoordinates = [], fixtures = [], manualGates = {},
  selection = {}, previous = null, fixturesRequired = false,
  observableSubstitutions = {}, observableEscalations = {},
} = {}) {
  const riskById = indexRisksById(riskVectors)
  const changedSurfaces = uniqSorted([...riskById.values()].filter((r) => (r.change_ids ?? []).length > 0).flatMap((r) => r.coordinates))
  const ctx = {
    featureId,
    fixturesRequired,
    observableSubstitutions,
    selectionEvidence: {
      evidenceNamed: evidenceNamedCoordinates,
      changedSurfaces,
      verifiedCoordinates: selection.verifiedCoordinates ?? [],
      setupCosts: selection.setupCosts ?? null,
    },
  }
  const migrate = new Map((Array.isArray(idMigrations) ? idMigrations : []).map((m) => [trimmed(m.from_id), trimmed(m.to_id)]))
  const fixtureByScenario = indexFixturesByScenario(fixtures)
  const plannedScenarios = applyObservableEscalations(scenarios, observableEscalations)
  const metas = plannedScenarios.map((scenario) => deriveScenarioMeta(scenario, { riskById, migrate, fixtureByScenario }))
  const { orderedUnits, singles } = partitionJourneys(metas)
  const units = [
    ...resolveExternalDependencies(orderedUnits.map((unit) => buildOrderedUnit(unit, ctx)))
      .map((u) => ({ rank: u.rank, headId: u.campaigns[0].id, campaigns: u.campaigns })),
    ...groupStateCompatible(singles).map((group) => singleUnit(group, ctx)),
  ]
  const campaigns = orderAndStamp(units)
  return {
    execution_contract_schema_version: EXECUTION_CONTRACT_SCHEMA_VERSION,
    browser_coverage_contract_version: BROWSER_COVERAGE_CONTRACT_VERSION,
    feature_id: featureId,
    plan_sha256: planSha256,
    knowledge_feedback: buildProbes(fixtures),
    campaigns,
    manual_gates: campaigns.filter((c) => GATED_ROUTES.includes(c.route)).map((c) => ({
      campaign_id: c.id,
      route: c.route,
      owner: manualGates?.[c.route]?.owner ?? null,
      evidence_schema: manualGates?.[c.route]?.evidence_schema ?? null,
      reason: `route "${c.route}" requires evidence captured outside the browser run`,
    })),
    deferred_coverage: normalizeDeferred(deferredCoverage),
    id_migrations: buildIdMigrations(previous, campaigns),
  }
}
