// Task 4: pure risk-to-scenario traceability contract. `direct` requires ONE
// structured scenario (or one maximal depends_on sub-chain as an ordered
// journey — unrelated scenarios never merge, even sharing a risk id) to carry
// the risk's precondition(s), transition(s), boundary(ies) when specified, a
// declared coordinate, and a typed oracle of the risk's observable kind.
// Every candidate journey (each maximal chain, plus each scenario singly) is
// evaluated independently, so an unrelated third scenario tagged with the
// same risk id can't sink a genuinely direct chain into a false `partial`.
// `partial` is visible but does not satisfy P0/P1 — nearby coverage is not a
// reproduction oracle (Diagnosis Baseline: "checkbox persists after reopen"
// can't catch "unchecked checkbox still executes hierarchical sort"). Risk
// priority is route-independent: verified WebStation parity, native-editor,
// mobile, or manual evidence can all satisfy P0/P1, but a required manual
// gate without evidence blocks overall completion. Matching is structural
// (token containment + oracle-kind classification) — text/LLM similarity
// never grants credit. Pure — no I/O.
import { normalizeRiskVector } from './riskVectorContract.mjs'
import { classifyOracleKind } from './semanticId.mjs'

export const RISK_REFS_RE = /^Risk refs:\s*/i
export const DEPENDS_ON_RE = /^Depends on:\s*/
const RISK_ID_RE = /^risk_[0-9a-f]{8}$/
const BULLET_LINE_RE = /^\s*[-*]\s+(.*)$/

const STOPWORDS = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'to', 'is', 'are', 'with', 'for', 'as', 'by', 'its', 'into', 'so', 'then'])
const TYPED_ORACLE_RE = /^typed oracle:\s*([a-z0-9]+(?:-[a-z0-9]+)*)\b/i

const trimmed = (value) => String(value ?? '').trim()

// Light suffix stem so "persists"/"persist" and "checked"/"check" converge while
// "uncheck" stays distinct from "check" (prefix negations are load-bearing).
function stemToken(token) {
  if (token.length > 5 && token.endsWith('ing')) return token.slice(0, -3)
  if (token.length > 4 && token.endsWith('ed')) return token.slice(0, -2)
  if (token.length > 3 && token.endsWith('s')) return token.slice(0, -1)
  return token
}

function tokensOf(text) {
  return trimmed(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ')
    .filter((token) => token.length > 0 && !STOPWORDS.has(token))
    .map(stemToken)
}

// Pure: `Risk refs: risk_7e3f2a1c; risk_a81d9b20` -> ids. null when the line is
// not a Risk-refs line; malformed ids (display ordinals, typos) are dropped —
// only canonical risk_<8hex> semantic ids claim coverage.
export function parseRiskRefsLine(text) {
  if (!RISK_REFS_RE.test(trimmed(text))) return null
  return trimmed(text).replace(RISK_REFS_RE, '').split(';').map((id) => id.trim()).filter((id) => RISK_ID_RE.test(id))
}

function rawTextLines(scenario) {
  return String(scenario?.rawText || '').split('\n')
    .map((line) => (line.match(BULLET_LINE_RE) || [])[1])
    .filter((content) => content !== undefined)
    .map((content) => content.trim())
}

// Pure: a scenario's traceability metadata. Explicit structured fields win;
// otherwise the `- Risk refs:` / `- Depends on:` declaration lines are read from
// the parsed scenario's rawText (parseQaPlan.mjs keeps them verbatim).
export function extractScenarioTraceability(scenario = {}) {
  const lines = rawTextLines(scenario)
  const refsFromRaw = lines.map(parseRiskRefsLine).find((refs) => refs !== null) || []
  const dependsFromRaw = lines.filter((line) => DEPENDS_ON_RE.test(line)).map((line) => line.replace(DEPENDS_ON_RE, '').trim())[0]
  return {
    riskRefs: Array.isArray(scenario.risk_refs) ? scenario.risk_refs.filter((id) => RISK_ID_RE.test(trimmed(id))) : refsFromRaw,
    dependsOn: trimmed(scenario.depends_on) || dependsFromRaw || null,
    route: trimmed(scenario.route) || null,
    evidenceRef: trimmed(scenario.evidence_ref) || null,
    parityEvidenceRef: trimmed(scenario.parity_evidence_ref) || null,
  }
}

const scenarioSearchText = (scenario) => [
  scenario?.title,
  scenario?.rawText,
  ...(Array.isArray(scenario?.steps) ? scenario.steps.flatMap((step) => [step?.action, step?.expected]) : []),
].filter(Boolean).join(' ')

const elementIncluded = (element, tokenSet) => tokensOf(element).every((token) => tokenSet.has(token))

function coordinateMatched(risk, scenarios) {
  return risk.coordinates.some((coordinate) => {
    const [token, mode] = [trimmed(coordinate).split('/')[0], trimmed(coordinate).split('/').slice(1).join('/')]
    return scenarios.some((scenario) => (Array.isArray(scenario?.matrix) ? scenario.matrix : [])
      .some((pair) => pair.surface === token && (mode === '' || pair.mode === mode)))
  })
}

const declaredOracleKind = (step) => [step?.action, step?.expected]
  .map((value) => trimmed(value).match(TYPED_ORACLE_RE)?.[1]?.toLowerCase())
  .find(Boolean) || null

function oracleKindMatched(riskKind, scenarios) {
  return scenarios.some((scenario) => (Array.isArray(scenario?.steps) ? scenario.steps : [])
    .some((step) => declaredOracleKind(step) === riskKind
      || (trimmed(step?.expected) !== '' && classifyOracleKind(step.expected) === riskKind)))
}

// Route independence: any route can carry P0/P1, but it must be VERIFIED —
// webstation-parity needs confirmed parity evidence; manual needs recorded
// evidence (an unevidenced required manual gate blocks overall completion).
function verifyRoute(scenario, risk) {
  const meta = extractScenarioTraceability(scenario)
  if (meta.route === 'manual') {
    return { kind: 'manual', verified: Boolean(meta.evidenceRef), manualGateUnevidenced: !meta.evidenceRef }
  }
  if (meta.route === 'workstation_via_webstation') {
    const parity = Boolean(meta.parityEvidenceRef || trimmed(risk.parity_evidence_ref))
    return { kind: meta.route, verified: parity, manualGateUnevidenced: false }
  }
  return { kind: meta.route || 'browser', verified: true, manualGateUnevidenced: false }
}

// One journey (a single scenario, or an ordered depends_on chain treated as one).
function evaluateJourney(chain, risk) {
  const tokenSet = new Set(chain.flatMap((scenario) => tokensOf(scenarioSearchText(scenario))))
  const riskOracleKind = classifyOracleKind(risk.oracle, risk.oracle_kind)
  const missing = [
    ...risk.preconditions.filter((p) => !elementIncluded(p, tokenSet)).map((p) => `precondition "${p}"`),
    ...risk.transitions.filter((t) => !elementIncluded(t, tokenSet)).map((t) => `transition "${t}"`),
    ...risk.boundaries.filter((b) => !elementIncluded(b, tokenSet)).map((b) => `boundary "${b}"`),
    ...(coordinateMatched(risk, chain) ? [] : [`coordinate (${risk.coordinates.join('; ')})`]),
    ...(oracleKindMatched(riskOracleKind, chain) ? [] : [`typed oracle (${riskOracleKind})`]),
  ]
  const totalElements = risk.preconditions.length + risk.transitions.length + risk.boundaries.length + 2
  const routes = chain.map((scenario) => verifyRoute(scenario, risk))
  return {
    coverage: missing.length === 0 ? 'direct' : (missing.length < totalElements ? 'partial' : 'none'),
    missing,
    scenario_titles: chain.map((scenario) => trimmed(scenario?.title)),
    route_verified: routes.every((route) => route.verified),
    manualGateUnevidenced: routes.some((route) => route.manualGateUnevidenced),
    unverifiedRouteKinds: routes.filter((route) => !route.verified).map((route) => route.kind),
  }
}

// Depends_on chain helpers: successorOf finds the scenario (if any) whose
// depends_on names `scenario`'s title; a chain HEAD has no predecessor here
// (no depends_on, or the named title doesn't resolve — unrelated/broken ref).
const successorOf = (scenario, scenarios) => scenarios
  .find((candidate) => extractScenarioTraceability(candidate).dependsOn === trimmed(scenario?.title))
const isChainHead = (scenario, scenarios) => {
  const dependsOn = extractScenarioTraceability(scenario).dependsOn
  return !dependsOn || !scenarios.some((candidate) => trimmed(candidate?.title) === dependsOn)
}

// Follow successor edges from a head to build its maximal ordered chain; a
// visited-titles set guards against cycles.
function buildChainFrom(head, scenarios) {
  const chain = [head]
  const visited = new Set([trimmed(head?.title)])
  let current = head
  for (let next = successorOf(current, scenarios); next && !visited.has(trimmed(next?.title));
    next = successorOf(current, scenarios)) {
    chain.push(next)
    visited.add(trimmed(next?.title))
    current = next
  }
  return chain
}

// Candidate journeys: every maximal depends_on sub-chain (length >= 2, each
// grown only from its own head so unrelated scenarios never merge), plus
// every scenario as a singleton — direct if ANY candidate satisfies all elements.
const extractMaximalChains = (scenarios) => scenarios
  .filter((scenario) => isChainHead(scenario, scenarios))
  .map((head) => buildChainFrom(head, scenarios))
  .filter((chain) => chain.length > 1)
const candidateJourneys = (scenarios) => [...extractMaximalChains(scenarios), ...scenarios.map((scenario) => [scenario])]

const COVERAGE_RANK = { direct: 2, partial: 1, none: 0 }

function reasonFor(evaluation) {
  if (evaluation.coverage === 'direct' && evaluation.route_verified) return `direct via ${evaluation.scenario_titles.join(' -> ')}`
  if (evaluation.coverage === 'direct' && evaluation.manualGateUnevidenced) return 'required manual gate lacks evidence — blocks overall completion'
  if (evaluation.coverage === 'direct') return `route not verified (${evaluation.unverifiedRouteKinds.join(', ')}) — workstation_via_webstation needs confirmed parity evidence`
  if (evaluation.coverage === 'partial') return `partial — missing ${evaluation.missing.join('; ')}`
  return 'no structural overlap with the risk shape'
}

// Pure: prove one risk maps to a direct scenario (or one ordered journey).
// ok === direct through a VERIFIED route; priority policy (P0/P1 mandatory
// directness, P2/P3 deferral with approval) is applied by the callers in
// riskTraceabilityArtifact.mjs.
export function validateRiskTraceability(scenarioOrScenarios, risk) {
  const scenarios = (Array.isArray(scenarioOrScenarios) ? scenarioOrScenarios : [scenarioOrScenarios]).filter(Boolean)
  const normalizedRisk = normalizeRiskVector(risk)
  if (scenarios.length === 0) {
    return { ok: false, coverage: 'none', missing: [], scenario_titles: [], route_verified: false, blocks_completion: false, reason: 'no scenarios reference this risk' }
  }
  const best = candidateJourneys(scenarios).map((chain) => evaluateJourney(chain, normalizedRisk))
    .reduce((a, b) => (COVERAGE_RANK[b.coverage] > COVERAGE_RANK[a.coverage] ? b : a))
  return {
    ok: best.coverage === 'direct' && best.route_verified,
    coverage: best.coverage,
    missing: best.missing,
    scenario_titles: best.scenario_titles,
    route_verified: best.route_verified,
    blocks_completion: best.manualGateUnevidenced,
    reason: reasonFor(best),
  }
}
