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

// The route a scenario DECLARES, or null when it declares none. Resolving "none" into a
// concrete route is deliberately not done here: it needs the campaign's master coordinate,
// which is selected later (executionCampaignBuilder -> resolveCampaignRoute). Until
// BCIN-8194 this function ended in `|| 'browser'`, which is how a plan with nine
// mobile-platform masters shipped every campaign browser-executable.
function declaredRoute(scenario, fixtureRow) {
  const declared = trimmed(scenario?.route)
  if (declared) return declared
  const fromRaw = trimmed((String(scenario?.rawText ?? '').match(ROUTE_LINE_RE) ?? [])[1])
  if (fromRaw) return fromRaw
  return trimmed(fixtureRow?.execution_route) || null
}

// Pure: one scenario's campaign-relevant metadata.
export function deriveScenarioMeta(scenario, { riskById, migrate, fixtureByScenario, dependencyByScenario }) {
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
    route: declaredRoute(scenario, fixtureRow),
    requiredInitialState: uniqSorted(risks.flatMap((r) => r.preconditions)),
    stateMutations,
    idempotent: stateMutations.length === 0,
    setupRef: (String(scenario?.rawText ?? '').match(SETUP_REF_RE) ?? [null])[0],
    matrix: Array.isArray(scenario?.matrix) ? scenario.matrix : [],
    dependencyBinding: dependencyByScenario.get(trimmed(scenario?.title)),
  }
}

// Deterministic successor list: every meta whose dependsOn resolves to
// `meta.title`, sorted by title so which one continues the primary chain
// never depends on input array order (a real fix, not just a fallback: two
// scenarios depending on the same target used to pick whichever happened to
// come first in the input array).
const successorsOf = (meta, metas) => metas
  .filter((candidate) => candidate.dependsOn === meta.title)
  .sort((a, b) => a.title.localeCompare(b.title))

// Pure: grow one linear chain from `head`. Every fan-out successor beyond the
// deterministically-chosen primary (`extra`) is queued as its OWN unit,
// anchored to the branch point's title (`dependsOnTitle`) — never dropped
// into a depends_on-less single. `visited` and `queue` are shared across the
// whole traversal (see partitionJourneys) so every meta is claimed exactly once.
function growChain(head, metas, visited, queue) {
  const chain = [head]
  visited.add(head.title)
  let current = head
  for (;;) {
    const successors = successorsOf(current, metas).filter((m) => !visited.has(m.title))
    if (successors.length === 0) break
    const [primary, ...extra] = successors
    for (const branch of extra) queue.push({ head: branch, dependsOnTitle: current.title })
    chain.push(primary)
    visited.add(primary.title)
    current = primary
  }
  return chain
}

// Pure: partition metas into dependency-ordered UNITS (`{ chain, dependsOnTitle }`,
// chain.length >= 1 — a real multi-leg journey, or a lone fan-out dependent
// anchored to its predecessor's title) and independent SINGLES (no depends_on
// edge at all, eligible for state-compatible batching). Every meta has AT MOST
// one predecessor (depends_on is single-valued), so a node is reachable from
// exactly one place in the graph — the queue-based traversal below visits each
// meta exactly once regardless of input order or which head is processed
// first, making the whole partition deterministic under reordering. Metas
// trapped in a dependency cycle (no head reaches them) fall back to
// independent singles rather than vanishing.
export function partitionJourneys(metas) {
  const byTitle = new Set(metas.map((m) => m.title))
  const heads = [...metas]
    .filter((m) => !m.dependsOn || !byTitle.has(m.dependsOn))
    .sort((a, b) => a.title.localeCompare(b.title))
  const visited = new Set()
  const queue = heads.map((head) => ({ head, dependsOnTitle: null }))
  const units = []
  while (queue.length > 0) {
    const { head, dependsOnTitle } = queue.shift()
    if (visited.has(head.title)) continue
    units.push({ chain: growChain(head, metas, visited, queue), dependsOnTitle })
  }
  const orphans = metas.filter((m) => !visited.has(m.title))
  return {
    orderedUnits: units.filter((u) => u.chain.length > 1 || u.dependsOnTitle),
    singles: [
      ...units.filter((u) => u.chain.length === 1 && !u.dependsOnTitle).map((u) => u.chain[0]),
      ...orphans,
    ],
  }
}

const matrixKey = (matrix) => uniqSorted(matrix.map(coordinateKey)).join(';')

// `meta.route` here is the DECLARED route and may be null. That does not weaken the key:
// the coordinates are already in it via matrixKey, and a group's inferred route is a pure
// function of its master, which is a pure function of those same coordinates plus the
// shared selection evidence. So every member of a group resolves to one route either way.
const compatibilityKey = (meta) => JSON.stringify([
  meta.fixture, meta.route, meta.requiredInitialState, matrixKey(meta.matrix), meta.dependencyBinding,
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
