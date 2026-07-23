// Task 4 Step 5: the pure per-risk gate policy behind postValidate's
// riskTraceabilityGate. Applies plan-constraints.md's budget rules to the
// contract results: "P0/P1 direct coverage is mandatory and cannot be silently
// trimmed. Deduplicate only identical transition/oracle/fixture-state/route
// checks. P2/P3 consumes remaining budget; excess becomes deferred_coverage[]
// with risk ID, cost, reason, and approval." Produces the
// context/risk_traceability_<KEY>.json rows ({risk_id, scenario_titles,
// coverage, reason}) and validates deferred_coverage[] entries ({risk_id,
// estimated_cost, reason, approval_role, approved_by}). Pure — no I/O.
import { normalizeRiskVector } from './riskVectorContract.mjs'
import { validateRiskTraceability, extractScenarioTraceability } from './riskTraceabilityContract.mjs'

const trimmed = (value) => String(value ?? '').trim()

// Pure: deferred_coverage[] rows from a parsed coverage_ledger_<KEY>.json.
export function parseDeferredCoverage(ledgerJson = {}) {
  return Array.isArray(ledgerJson?.deferred_coverage) ? ledgerJson.deferred_coverage : []
}

const DEFERRED_REQUIRED_FIELDS = ['risk_id', 'estimated_cost', 'reason', 'approval_role', 'approved_by']

const isBlockingPriority = (risk) => risk.priority === 'P0' || risk.priority === 'P1'

// Pure: field-completeness + resolution failures for one deferred_coverage[] row.
// Returns { failures, resolvedId, complete }.
function validateDeferredEntry(entry, index, { riskById, migrate }) {
  const label = `deferred_coverage[${index}]`
  const failures = DEFERRED_REQUIRED_FIELDS
    .filter((field) => trimmed(entry?.[field]) === '')
    .map((field) => `${label}: ${field} is required — a deferral without ${field} is silent trimming`)
  const resolvedId = migrate.get(trimmed(entry?.risk_id)) || trimmed(entry?.risk_id)
  const risk = riskById.get(resolvedId)
  if (trimmed(entry?.risk_id) !== '' && !risk) {
    failures.push(`${label}: risk_id "${entry.risk_id}" does not resolve to a risk_vectors[] row`)
  }
  if (risk && isBlockingPriority(risk)) {
    failures.push(`${label}: risk ${risk.display_id || risk.id} is ${risk.priority} — P0/P1 direct coverage is mandatory and cannot be silently trimmed or deferred`)
  }
  return { failures, resolvedId, complete: failures.length === 0 && Boolean(risk) }
}

function collectScenarioRefs(scenarios, { riskById, migrate }, fail) {
  return scenarios.map((scenario) => {
    const refs = extractScenarioTraceability(scenario).riskRefs.map((id) => migrate.get(id) || id)
    for (const id of refs) {
      if (!riskById.has(id)) fail(`scenario "${trimmed(scenario?.title)}": Risk refs id "${id}" does not resolve to a risk_vectors[] row`)
    }
    return { scenario, refs }
  })
}

function rowForRisk(risk, candidates, deferredByRisk, fail) {
  const result = validateRiskTraceability(candidates, risk)
  const label = risk.display_id || risk.id
  const base = { risk_id: risk.id, scenario_titles: result.scenario_titles, coverage: result.coverage, reason: result.reason }
  if (result.ok) return base
  if (isBlockingPriority(risk)) {
    fail(`${label} (${risk.priority}): coverage '${result.coverage}' — every P0/P1 risk must be direct through a verified route before accept (${result.reason})`)
    return base
  }
  const deferral = deferredByRisk.get(risk.id)
  if (deferral) {
    return {
      ...base,
      coverage: 'deferred',
      reason: `${trimmed(deferral.reason)} (approved by ${trimmed(deferral.approved_by)} as ${trimmed(deferral.approval_role)}; estimated cost ${trimmed(deferral.estimated_cost)})`,
    }
  }
  fail(`${label} (${risk.priority}): coverage '${result.coverage}' with no approved deferred_coverage[] entry — P2/P3 may be partial/deferred only with an evidence-backed accepted-risk disposition and approval (risk_id, estimated_cost, reason, approval_role, approved_by) (${result.reason})`)
  return base
}

// Pure aggregate: rows for context/risk_traceability_<KEY>.json plus every
// blocking failure. Legacy behavior (no risk_vectors[]) is the CALLER's branch —
// this function assumes the risk machinery is present.
export function evaluateRiskTraceabilityLedger({ riskVectors = [], idMigrations = [], deferredCoverage = [], scenarios = [] } = {}) {
  const failures = []
  const fail = (message) => failures.push(message)
  const risks = riskVectors.map(normalizeRiskVector)
  const riskById = new Map(risks.map((risk) => [trimmed(risk.id), risk]))
  const migrate = new Map(idMigrations.map((m) => [trimmed(m.from_id), trimmed(m.to_id)]))

  const scenarioRefs = collectScenarioRefs(scenarios, { riskById, migrate }, fail)

  const deferredByRisk = new Map()
  deferredCoverage.forEach((entry, index) => {
    const { failures: entryFailures, resolvedId, complete } = validateDeferredEntry(entry, index, { riskById, migrate })
    entryFailures.forEach(fail)
    if (complete) deferredByRisk.set(resolvedId, entry)
  })

  const rows = risks.map((risk) => rowForRisk(
    risk,
    scenarioRefs.filter(({ refs }) => refs.includes(risk.id)).map(({ scenario }) => scenario),
    deferredByRisk,
    fail,
  ))
  return { rows, failures }
}
