// Task 6 Step 3: PURE builder for qa_execution_contract.json (plan-constraints
// "Execution contract, scheduling, and run accounting"). Consumes the plan's
// parsed scenarios + risk vectors + traceability/spine/feasibility data and
// produces the v2 sidecar: campaigns with one evidence-selected target plus
// canaries, exact state/reset contracts, ordered multi-leg journeys, typed
// sanitized feedback probes (capture instructions ONLY — Phase 7 never claims
// run confirmation), approved deferred coverage, and id_migrations after real
// semantic change. Pure — no I/O, never mutates inputs.
//
// This module owns ASSEMBLY: partitioning metas into ordered journey units and
// batched singles, resolving cross-unit dependencies, ordering P0/P1-first, and
// stamping display ordinals. Constructing any ONE campaign — its checks,
// fixture binding, reset contract and envelope — belongs to
// executionCampaignBuilder.mjs, split out for the 200-line module limit (as
// executionContractFeedback.mjs was before it).
import {
  PRIORITY_RANK, uniqSorted, highestPriority, indexRisksById,
  deriveScenarioMeta, partitionJourneys, groupStateCompatible,
} from './executionCampaignGrouping.mjs'
import { coveringKeysForStep } from '../clarification/coveringJoin.mjs'
import { clarificationDigest } from '../clarification/closure.mjs'
import {
  EXECUTION_CONTRACT_SCHEMA_VERSION, BROWSER_COVERAGE_CONTRACT_VERSION,
} from './executionContractSchema.mjs'
import { GATED_ROUTES } from './executionRouteGateRules.mjs'
import { buildProbes, buildIdMigrations, normalizeDeferred } from './executionContractFeedback.mjs'
import { applyObservableEscalations } from './executionObservableProjection.mjs'
import { buildCampaign } from './executionCampaignBuilder.mjs'
import { indexScenarioDependencies } from './scenarioDependencyBinding.mjs'

const trimmed = (value) => String(value ?? '').trim()
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const campaignScopedId = (value, campaignId, exact) => (
  exact || typeof value !== 'string' || trimmed(value) === '' ? value : `${value}-${campaignId}`
)

function manualGateFor(campaign, manualGates) {
  const exact = manualGates?.[campaign.id]
  const assignment = exact ?? manualGates?.[campaign.route] ?? {}
  const schema = assignment.evidence_schema
  const typedSchema = isObject(schema)
    ? {
        ...schema,
        schema_id: campaignScopedId(schema.schema_id, campaign.id, exact),
        route_id: campaignScopedId(schema.route_id, campaign.id, exact),
      }
    : schema ?? null
  const typedFields = isObject(schema)
    ? { evidence_instructions: assignment.evidence_instructions ?? null }
    : {}
  return {
    campaign_id: campaign.id,
    route: campaign.route,
    owner: assignment.owner ?? null,
    ...typedFields,
    evidence_schema: typedSchema,
    reason: `route "${campaign.route}" requires evidence captured outside the browser run`,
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

function buildCampaigns({ scenarios, riskById, idMigrations, fixtures, prerequisites, scenarioDependencies, fixturesRequired, dependencyClassification, observableEscalations, ctx }) {
  const migrate = new Map((Array.isArray(idMigrations) ? idMigrations : []).map((row) => [trimmed(row.from_id), trimmed(row.to_id)]))
  const fixtureByScenario = indexFixturesByScenario(fixtures)
  const dependencyForScenario = indexScenarioDependencies({
    prerequisites: prerequisites.length > 0 ? prerequisites : fixtures,
    scenarioDependencies,
    fixturesRequired,
    dependencyClassification,
  })
  const dependencyByScenario = new Map(scenarios.map((scenario) => [trimmed(scenario?.title), dependencyForScenario(scenario?.title)]))
  const metas = applyObservableEscalations(scenarios, observableEscalations).map((scenario) => deriveScenarioMeta(scenario, {
    riskById, migrate, fixtureByScenario, dependencyByScenario,
  }))
  const { orderedUnits, singles } = partitionJourneys(metas)
  const units = [
    ...resolveExternalDependencies(orderedUnits.map((unit) => buildOrderedUnit(unit, ctx)))
      .map((unit) => ({ rank: unit.rank, headId: unit.campaigns[0].id, campaigns: unit.campaigns })),
    ...groupStateCompatible(singles).map((group) => singleUnit(group, ctx)),
  ]
  return orderAndStamp(units)
}

function stampCheckClaimKeys(campaigns, coverings) {
  return campaigns.map((campaign) => ({
    ...campaign,
    checks: campaign.checks.map((check) => ({
      ...check,
      claim_keys: coveringKeysForStep({ action: check.action, expected: check.oracle }, coverings),
    })),
  }))
}

export function buildExecutionContract({
  featureId, planSha256 = null, scenarios = [], riskVectors = [], idMigrations = [],
  deferredCoverage = [], evidenceNamedCoordinates = [], fixtures = [], manualGates = {},
  prerequisites = [], scenarioDependencies = [],
  selection = {}, previous = null, fixturesRequired = false,
  dependencyClassification = 'not_requested',
  observableSubstitutions = {}, observableEscalations = {},
  clarification_sha256 = null, coverings = [],
} = {}) {
  const riskById = indexRisksById(riskVectors)
  const classifiedFormB = fixturesRequired === false && dependencyClassification !== 'not_requested'
  const effectiveFixtures = classifiedFormB ? [] : fixtures
  const effectivePrerequisites = classifiedFormB
    ? prerequisites.filter((row) => trimmed(row?.kind) !== 'strategy_object')
    : prerequisites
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
  const campaigns = buildCampaigns({
    scenarios, riskById, idMigrations, fixtures: effectiveFixtures,
    prerequisites: effectivePrerequisites, scenarioDependencies,
    fixturesRequired, dependencyClassification, observableEscalations, ctx,
  })
  const stamped = stampCheckClaimKeys(campaigns, coverings)
  return {
    execution_contract_schema_version: EXECUTION_CONTRACT_SCHEMA_VERSION,
    browser_coverage_contract_version: BROWSER_COVERAGE_CONTRACT_VERSION,
    feature_id: featureId,
    plan_sha256: planSha256,
    clarification_sha256: clarification_sha256 ?? clarificationDigest([]),
    knowledge_feedback: buildProbes(effectiveFixtures),
    campaigns: stamped,
    manual_gates: stamped.filter((c) => GATED_ROUTES.includes(c.route)).map((c) => manualGateFor(c, manualGates)),
    deferred_coverage: normalizeDeferred(deferredCoverage),
    id_migrations: buildIdMigrations(previous, stamped),
  }
}
