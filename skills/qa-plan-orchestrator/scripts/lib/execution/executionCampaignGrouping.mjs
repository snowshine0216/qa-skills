// Task 6 (plan-constraints "Execution contract, scheduling, and run accounting"):
// pure scenario -> campaign-input derivation. One meta row per parsed scenario
// (risk refs migrated to canonical ids, priority = highest of scenario tag and
// referenced risks, state contracts derived from the referenced risks), then
// journey partitioning (depends_on chains become ordered multi-leg campaigns,
// never one-surface canaries) and state-compatible grouping (ONLY idempotent
// scenarios sharing fixture/route/initial-state/coordinates batch together —
// "Batch only state-compatible checks"). Pure — no I/O.
import { normalizeRiskVector } from '../risk/riskVectorContract.mjs'
import { riskVectorSemanticId } from '../risk/semanticId.mjs'
import { extractScenarioTraceability } from '../risk/riskTraceabilityContract.mjs'
import { coordinateKey } from './executionMasterSelection.mjs'

export const PRIORITY_RANK = Object.freeze({ P0: 0, P1: 1, P2: 2, P3: 3 })

const trimmed = (value) => String(value ?? '').trim()
export const uniqSorted = (values) => [...new Set(values.map(trimmed).filter((v) => v !== ''))].sort()

const SETUP_REF_RE = /\bCS-[A-Za-z0-9][A-Za-z0-9-]*/
const ROUTE_LINE_RE = /(?:^|\n)\s*[-*]?\s*Route:\s*(\S+)/i

// State-transition and persistence risks name the transitions that MUTATE
// shared state; membership/visibility/render risks are read-only observations.
const MUTATING_RISK_KINDS = new Set(['state-transition', 'persistence'])

const normalizePriority = (value) => (PRIORITY_RANK[trimmed(value)] !== undefined ? trimmed(value) : 'P2')

export const highestPriority = (priorities) => priorities
  .map(normalizePriority)
  .reduce((best, p) => (PRIORITY_RANK[p] < PRIORITY_RANK[best] ? p : best), 'P3')

// Pure: index normalized risk rows by canonical semantic id (recomputed when
// the row carries none, so reordered-but-equivalent inputs converge).
export function indexRisksById(riskVectors = []) {
  const rows = riskVectors.map(normalizeRiskVector)
  return new Map(rows.map((row) => [row.id ?? riskVectorSemanticId(row), row]))
}

function resolveRoute(scenario, fixtureRow) {
  const declared = trimmed(scenario?.route)
  if (declared) return declared
  const fromRaw = trimmed((String(scenario?.rawText ?? '').match(ROUTE_LINE_RE) ?? [])[1])
  if (fromRaw) return fromRaw
  return trimmed(fixtureRow?.execution_route) || 'browser'
}

// Pure: one scenario's campaign-relevant metadata.
export function deriveScenarioMeta(scenario, { riskById, migrate, fixtureByScenario }) {
  const traceability = extractScenarioTraceability(scenario)
  const riskRefs = uniqSorted(traceability.riskRefs.map((id) => migrate.get(id) ?? id))
  const risks = riskRefs.map((id) => riskById.get(id)).filter(Boolean)
  const fixtureRow = fixtureByScenario.get(trimmed(scenario?.title)) ?? fixtureByScenario.get(trimmed(scenario?.id)) ?? null
  const stateMutations = uniqSorted(risks.filter((r) => MUTATING_RISK_KINDS.has(r.kind)).flatMap((r) => r.transitions))
  return {
    scenario,
    title: trimmed(scenario?.title),
    dependsOn: traceability.dependsOn,
    riskRefs,
    priority: highestPriority([scenario?.priority, ...risks.map((r) => r.priority)]),
    fixture: fixtureRow ? trimmed(fixtureRow.name) : null,
    route: resolveRoute(scenario, fixtureRow),
    requiredInitialState: uniqSorted(risks.flatMap((r) => r.preconditions)),
    stateMutations,
    idempotent: stateMutations.length === 0,
    setupRef: (String(scenario?.rawText ?? '').match(SETUP_REF_RE) ?? [null])[0],
    matrix: Array.isArray(scenario?.matrix) ? scenario.matrix : [],
  }
}

const successorOf = (meta, metas) => metas.find((candidate) => candidate.dependsOn === meta.title)

// Pure: follow successor edges from a chain head (visited set guards cycles).
function chainFrom(head, metas) {
  const chain = [head]
  const visited = new Set([head.title])
  for (let next = successorOf(chain[chain.length - 1], metas); next && !visited.has(next.title);
    next = successorOf(chain[chain.length - 1], metas)) {
    chain.push(next)
    visited.add(next.title)
  }
  return chain
}

// Pure: split metas into cross-scenario journeys (depends_on chains, length >= 2,
// each grown only from its own head) and standalone singles. Metas trapped in a
// dependency cycle (no head) fall back to singles rather than vanishing.
export function partitionJourneys(metas) {
  const byTitle = new Set(metas.map((m) => m.title))
  const heads = metas.filter((m) => !m.dependsOn || !byTitle.has(m.dependsOn))
  const chains = heads.map((head) => chainFrom(head, metas))
  const covered = new Set(chains.flat().map((m) => m.title))
  return {
    journeys: chains.filter((chain) => chain.length > 1),
    singles: [
      ...chains.filter((chain) => chain.length === 1).map((chain) => chain[0]),
      ...metas.filter((m) => !covered.has(m.title)),
    ],
  }
}

const matrixKey = (matrix) => uniqSorted(matrix.map(coordinateKey)).join(';')

const compatibilityKey = (meta) => JSON.stringify([
  meta.fixture, meta.route, meta.requiredInitialState, matrixKey(meta.matrix),
])

// Pure: batch ONLY state-compatible checks — idempotent metas sharing
// fixture/route/required-initial-state/coordinates group into one campaign;
// every state-mutating meta stays its own campaign. Members are ordered by
// title so grouping is deterministic under reordered inputs.
export function groupStateCompatible(singles) {
  const sorted = [...singles].sort((a, b) => a.title.localeCompare(b.title))
  const groups = new Map()
  for (const meta of sorted) {
    const key = meta.idempotent ? compatibilityKey(meta) : `solo:${meta.title}`
    groups.set(key, [...(groups.get(key) ?? []), meta])
  }
  return [...groups.values()]
}
