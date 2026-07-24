// Deterministic Requires↔Provides fixture-capability compatibility gate
// (checklist 4, Task 4, fix B1). Every scenario carrying a "Requires fixture
// capabilities:" annotation (lib/fixture-capabilities.mjs grammar, Task 2/C4)
// must verbatim-reference at least one fixture — declared in the plan's
// ## Pre-Requisites section, parsed via preRequisitesValidator.mjs (Task 3,
// C4.3) and NEVER re-parsed here — whose Provides satisfies every one of its
// requirements (satisfiesRequirements, lib/fixture-capabilities.mjs).
//
// Scenario scanning reuses the orchestrator's OWN bullet grammar
// (qaPlanGrammar/qaPlanBulletGrammar.mjs's scenarioBlocks — the
// "* <P#> [AC<N>] Title" scenario-header convention every other
// reviewContracts validator already assumes, e.g. executableStepsContract.mjs,
// scenarioGranularityContract.mjs). This is deliberately NOT qa-browser-test's
// parseQaPlan (a different skill's execution-time, indent-based parser) — the
// orchestrator side parses the plan text with its own grammar.
//
// THE critical semantic (rule 3): a requirement unmet ONLY for reason
// 'unknown' (no explicit axis-cardinality pinned on any referenced fixture
// yet — see fixture-capabilities.mjs's explicitAxisCardinality) is NEVER a
// deterministic failure. It emits an advisory (returned as `warnings`, the
// same field every other reviewContracts validator uses to route into
// run.advisories via the postValidate wiring's `advisoryContext`) for the
// Phase 5 reviewer rubric (Task 6) to pick up — `ok` stays true.
//
// Candidate precedence is ok > advisory > fails, and that ordering holds even
// when a scenario references BOTH a possibly-satisfying candidate (unknown
// cardinality) and a definitively-failing one: a candidate that might satisfy
// means we cannot PROVE the scenario wrong, which is this gate's whole point.
// The definitively-failing candidates are not lost, though — advisoryForScenario
// names them and their unmet reasons inside the advisory, so the reviewer still
// sees every provable mismatch.
//
// Rule 2 (axis/layout/structure requirements must bind to a DECLARING
// fixture, never be satisfied "by prose") needs no separate code path: a
// fixture that declares nothing has no matching capability token, so
// satisfiesRequirements reports it 'absent' (flag tokens) — a real,
// non-'unknown' unmet reason — for any non-numeric axis/layout/structure
// token. It falls out of rule 1 for free; see the dedicated test coverage.
import { validatePreRequisites } from '../qaPlanGrammar/preRequisitesValidator.mjs'
import { scenarioBlocks } from '../qaPlanGrammar/qaPlanBulletGrammar.mjs'
import { scenarioTitle, candidateFixtureNames, scenarioBindingText, commonSetupBlocks } from '../qaPlanGrammar/scenarioFixtureBinding.mjs'
import { parseRequiresLine, satisfiesRequirements } from '../../../../../lib/fixture-capabilities.mjs'

// Pure: every "Requires fixture capabilities:" line anywhere in the
// scenario's block, folded into one requirement list. A scenario rarely
// carries more than one such line, but folding (rather than taking only the
// first) mirrors fixture-capabilities.mjs's own lenient "every matching line
// contributes" convention for Provides.
function scenarioRequirements(block) {
  return block.split('\n').flatMap((line) => parseRequiresLine(line)?.requirements ?? [])
}

function describeRequirement(requirement) {
  return requirement.token === 'axis-cardinality' ? `${requirement.token}>=${requirement.value}` : requirement.token
}

// Pure: classify one candidate fixture's match against a scenario's
// requirement set. 'ok' — fully satisfied. 'advisory' — every unmet item is
// reason 'unknown' (this candidate MIGHT satisfy once its axis-cardinality is
// pinned; rule 3). 'fails' — at least one 'absent'/'below' unmet item
// (deterministically unsatisfiable by this candidate).
function classifyCandidate(unmet) {
  if (unmet.length === 0) return 'ok'
  return unmet.every((item) => item.reason === 'unknown') ? 'advisory' : 'fails'
}

function evaluateCandidates(bindingText, requirements, fixtures) {
  return candidateFixtureNames(bindingText, fixtures).map((name) => {
    const provides = { capabilities: fixtures[name].provides }
    const { unmet } = satisfiesRequirements(provides, { requirements })
    return { name, unmet, status: classifyCandidate(unmet) }
  })
}

function unmetDetail(candidate) {
  const items = candidate.unmet.map((item) => `${item.token}(${item.reason})`).join(', ')
  return `${candidate.name} [${items}]`
}

// Failure message names the scenario, the requirement token(s), and EACH
// candidate fixture's unmet reason — so the author can see why every
// candidate it referenced still fell short (rule 1).
function failureForScenario(title, requirements, candidates) {
  const reqSummary = requirements.map(describeRequirement).join(', ')
  if (candidates.length === 0) {
    return `Scenario "${title}" requires fixture capabilities (${reqSummary}) but its text references no fixture declared in ## Pre-Requisites.`
  }
  const detail = candidates.map(unmetDetail).join('; ')
  return `Scenario "${title}" requires fixture capabilities (${reqSummary}) unsatisfied by every referenced fixture: ${detail}.`
}

// Pure: the REAL requirement objects ({token, value}) behind a candidate's
// unmet entries ({token, reason}). Rendering must go through these — an unmet
// entry carries no `value`, so describing it directly loses the actual floor
// ("axis-cardinality>=undefined") in the very message the Phase 5 reviewer
// needs it in.
function unmetRequirements(requirements, unmet) {
  const unmetTokens = new Set(unmet.map((item) => item.token))
  return requirements.filter((requirement) => unmetTokens.has(requirement.token))
}

// The advisory verdict itself stays (a candidate with unknown cardinality
// MIGHT satisfy, so we cannot deterministically fail — rule 3), but any
// candidate that definitively CANNOT satisfy is still named here: those are
// provable mismatches the author must see, and the advisory is the only
// channel that survives when the verdict is not a failure.
function advisoryForScenario(title, requirements, advisoryCandidate, failingCandidates) {
  const tokens = unmetRequirements(requirements, advisoryCandidate.unmet).map(describeRequirement).join(', ')
  const routing = `Scenario "${title}" requires ${tokens} — fixture "${advisoryCandidate.name}" declares no explicit axis-cardinality yet; routing to Phase 5 reviewer for confirmation (fixture-capability rubric).`
  if (failingCandidates.length === 0) return routing
  const detail = failingCandidates.map(unmetDetail).join('; ')
  return `${routing} Also referenced, but deterministically unable to satisfy it: ${detail}.`
}

// A fixture declared as a Form-A table row but carrying no capability
// annotation declares NOTHING — which is strictly more unknown than a fixture
// with unknown cardinality, and rule 3 forbids failing on unknown. So this
// routes to the reviewer. It must never claim the fixture is undeclared: it is
// right there in the Pre-Requisites table, and saying otherwise sends the
// author to inspect a row that is already correct.
function unannotatedAdvisory(title, requirements, names) {
  const reqSummary = requirements.map(describeRequirement).join(', ')
  return `Scenario "${title}" requires fixture capabilities (${reqSummary}) but the fixture(s) it references — ${names.join(', ')} — are declared in ## Pre-Requisites without any "Provides fixture capabilities:" line, so compatibility cannot be checked; routing to Phase 5 reviewer for confirmation (fixture-capability rubric).`
}

// Pure: evaluate one scenario block's Requires↔Provides compatibility.
function evaluateScenario(block, fixtures, declared, setupBlocks) {
  const requirements = scenarioRequirements(block)
  if (requirements.length === 0) return { failures: [], warnings: [] }

  const title = scenarioTitle(block)
  const bindingText = scenarioBindingText(block, setupBlocks)
  const candidates = evaluateCandidates(bindingText, requirements, fixtures)
  if (candidates.some((candidate) => candidate.status === 'ok')) return { failures: [], warnings: [] }

  if (candidates.length === 0) {
    const unannotated = candidateFixtureNames(bindingText, Object.fromEntries(declared.map((name) => [name, true])))
    if (unannotated.length > 0) return { failures: [], warnings: [unannotatedAdvisory(title, requirements, unannotated)] }
  }

  const advisoryCandidate = candidates.find((candidate) => candidate.status === 'advisory')
  if (advisoryCandidate) {
    const failing = candidates.filter((candidate) => candidate.status === 'fails')
    return { failures: [], warnings: [advisoryForScenario(title, requirements, advisoryCandidate, failing)] }
  }

  return { failures: [failureForScenario(title, requirements, candidates)], warnings: [] }
}

/**
 * Deterministic Requires↔Provides fixture-capability compatibility gate.
 * Pure function of the plan markdown text — see module header for the rules.
 * @returns {{ok: boolean, failures: string[], warnings: string[]}}
 */
export function validateFixtureCompatibility(planText) {
  const text = String(planText || '')
  const { fixtures, declared = [] } = validatePreRequisites(text)
  const setupBlocks = commonSetupBlocks(text)
  const results = scenarioBlocks(text).map((block) => evaluateScenario(block, fixtures, declared, setupBlocks))
  const failures = results.flatMap((result) => result.failures)
  const warnings = results.flatMap((result) => result.warnings)
  return { ok: failures.length === 0, failures, warnings }
}

// Pure: true when the plan carries at least one "Requires fixture
// capabilities:" declaration anywhere.
function hasFixtureCapabilityRequirements(planText) {
  return String(planText || '').split('\n').some((line) => parseRequiresLine(line) !== null)
}

// Pure: build zero or one runValidations check entry for this gate — mirrors
// buildAuditSidecarShapeCheck / buildSpineValidationChecks's zero-or-N
// pattern. Skips entirely (no entry) when the plan has no "Requires fixture
// capabilities:" annotations anywhere, so plans that predate the
// fixture-capability grammar (Task 2, checklist 4) are completely unaffected
// — full backward compatibility (rule 4).
export function buildFixtureCompatibilityCheck(label, planText, advisoryContext) {
  if (!hasFixtureCapabilityRequirements(planText)) return []
  return [{ label, result: validateFixtureCompatibility(planText), advisoryContext }]
}
