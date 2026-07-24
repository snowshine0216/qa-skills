// Bounded deterministic vacuity lint (checklist 4, Task 5, fix B2). A reorder /
// move-before / move-after / swap assertion over an axis that holds fewer than
// two members asserts nothing — there is no second member to reorder against.
// This gate fails such a scenario deterministically, but ONLY when the plan
// itself proves the axis is too narrow.
//
// Deliberately BOUNDED on three axes, because a deterministic failure halts the
// phase and a false positive is far more expensive than a miss:
//
//  1. Assertion class — VACUITY_ASSERTION_PATTERNS below, a pinned, closed list
//     of word-boundary regexes (so "removed" is never read as a "move"), not an
//     open-ended semantic judgement.
//  2. Scope — only LEAF bullet lines (a bullet with no deeper-indented bullet
//     under it), i.e. the plan grammar's expected-outcome lines. A keyword in a
//     setup or action step ("Drag the column to reorder it") is not an
//     assertion, and "Move to the Data tab before saving" must never be read as
//     a move-before assertion. This trades recall for zero false failures: a
//     genuinely vacuous scenario whose leaf avoids all four phrasings is missed,
//     which is the correct direction to err.
//  3. Evidence — fails only when EVERY fixture the scenario binds explicitly
//     declares `axis-cardinality=N` with N < 2. One bound fixture with unknown
//     cardinality means we cannot prove vacuity, so it becomes an advisory for
//     the Phase 5 reviewer instead (mirroring fixtureCompatibilityContract's
//     rule 3). One bound fixture at N >= 2 passes outright.
//
// Empty-set safety: a scenario that binds NO declared fixture emits nothing.
// "Every bound fixture is below 2" is vacuously true over an empty set, and
// failing on that would punish plans for prose the fixture gate already covers.
//
// Advisories ride the `warnings` field, NOT an `advisories` field: that is what
// validationRunner.mjs reads to log and append into run.advisories. A separate
// field name would silently drop every advisory at the wiring boundary.
import { validatePreRequisites } from '../qaPlanGrammar/preRequisitesValidator.mjs'
import { scenarioBlocks, bulletIndent } from '../qaPlanGrammar/qaPlanBulletGrammar.mjs'
import { scenarioTitle, candidateFixtureNames, scenarioBindingText, commonSetupBlocks } from '../qaPlanGrammar/scenarioFixtureBinding.mjs'
import { explicitAxisCardinality, isCapabilityAnnotationLine } from '../../../../../lib/fixture-capabilities.mjs'

const BULLET_RE = /^\s*[-*]\s+/
const MINIMUM_REORDERABLE_CARDINALITY = 2

// The closed assertion keyword class. The move-* windows allow at most two
// intervening words ("Column C moves just before column A"). A wider window
// swallows ordinary temporal prose — "the user moves to the Data tab BEFORE the
// report saves" is a sequencing clause, not a positional reorder, and failing
// it would halt the phase on a perfectly good plan.
export const VACUITY_ASSERTION_PATTERNS = [
  { id: 'reorder', pattern: /\breorder(?:s|ed|ing)?\b/i },
  { id: 'move-before', pattern: /\bmov(?:e|es|ed|ing)(?:\s+\S+){0,2}\s+before\b/i },
  { id: 'move-after', pattern: /\bmov(?:e|es|ed|ing)(?:\s+\S+){0,2}\s+after\b/i },
  { id: 'swap', pattern: /\bswap(?:s|ped|ping)?\b/i },
]

// Only a claim about a RESULTING ORDER can be vacuous. A leaf asserting that the
// affordance is absent or refused ("Reordering is disabled", "the column cannot
// be moved") is a claim about the CONTROL — and on a one-column fixture that is
// precisely the boundary coverage such a fixture exists for, so failing it would
// force the author to delete a good scenario. Pinned and closed, like the class
// above.
const AFFORDANCE_ABSENT_RE = /\b(?:disabled|unavailable|greyed|grayed|hidden|not\s+(?:available|shown|offered|possible|permitted|allowed)|no\s+longer|cannot|can't|is\s+not|are\s+not)\b/i

// An expected outcome sits at least two nesting levels below its scenario
// header (scenario → setup/action → outcome). Anything shallower is a step or a
// declaration, never an assertion — this is what keeps a trailing action step
// with no expected result from being quoted back at the author as a claim.
const INDENT_UNIT = 4
const OUTCOME_DEPTH = INDENT_UNIT * 2

// `Iterates:`/`Applies to:` are pinned declaration grammar (the same class
// executableStepsWordingLists' PINNED_METADATA_GRAMMAR_RE exempts from step
// linting, alongside the three capability forms). They are metadata, so they are
// never assertions — and an `Iterates:` line legitimately enumerates the word
// "reorder" as a dimension VALUE.
const DECLARATION_LINE_RE = /^(?:Iterates|Applies to):\s/

// Pure: bullet lines with no deeper-indented bullet following them — the plan
// grammar's expected-outcome leaves.
//
// Bullets at or above the scenario header's own indent are excluded: scenarioBlocks
// only closes a block on a column-0 bullet, so the NEXT subcategory heading
// (indent 4) bleeds into the previous scenario's block. Without this, the lint
// quotes a heading as an assertion and attributes it to the wrong scenario —
// reproduced against the real BCIN-8337 golden.
function leafAssertionTexts(block) {
  const bullets = block
    .split('\n')
    .filter((line) => BULLET_RE.test(line))
    .map((line) => ({ indent: bulletIndent(line), text: line.replace(BULLET_RE, '').trim() }))
  if (bullets.length === 0) return []

  const scenarioIndent = bullets[0].indent
  return bullets
    .filter((bullet, index) => {
      const next = bullets[index + 1]
      return !next || next.indent <= bullet.indent
    })
    .filter((bullet) => bullet.indent >= scenarioIndent + OUTCOME_DEPTH)
    .map((bullet) => bullet.text)
    .filter((text) => !isCapabilityAnnotationLine(text) && !DECLARATION_LINE_RE.test(text))
}

// Pure: the leaf assertions in this scenario that fall in the pinned class and
// are not affordance-absence claims.
function vacuityCandidates(block) {
  return leafAssertionTexts(block)
    .filter((text) => !AFFORDANCE_ABSENT_RE.test(text))
    .filter((text) => VACUITY_ASSERTION_PATTERNS.some(({ pattern }) => pattern.test(text)))
}

// Pure: each bound fixture with its explicit axis cardinality (null = unknown).
function boundCardinalities(bindingText, fixtures) {
  return candidateFixtureNames(bindingText, fixtures).map((name) => ({
    name,
    cardinality: explicitAxisCardinality({ capabilities: fixtures[name].provides }),
  }))
}

// Pure: 'skip' (nothing bound) | 'ok' (a bound fixture reaches the floor) |
// 'advisory' (no proof either way) | 'fails' (every bound fixture proven below).
function vacuityVerdict(bound) {
  if (bound.length === 0) return 'skip'
  if (bound.some((entry) => entry.cardinality !== null && entry.cardinality >= MINIMUM_REORDERABLE_CARDINALITY)) return 'ok'
  return bound.some((entry) => entry.cardinality === null) ? 'advisory' : 'fails'
}

function describeBound(entry) {
  return entry.cardinality === null
    ? `${entry.name} (no explicit axis-cardinality)`
    : `${entry.name} (axis-cardinality=${entry.cardinality})`
}

function describeAssertions(assertions) {
  return assertions.map((text) => `"${text}"`).join(', ')
}

// Pure: one scenario's verdict → { failures, warnings }. One message per
// scenario (listing every matched assertion) rather than one per assertion, so
// a scenario with several reorder leaves reports once.
function evaluateScenario(block, fixtures, setupBlocks) {
  const assertions = vacuityCandidates(block)
  if (assertions.length === 0) return { failures: [], warnings: [] }

  // Bind through the SAME rule the compatibility gate uses (Common Setup
  // included) so the two gates can never disagree about a scenario's fixtures.
  const bound = boundCardinalities(scenarioBindingText(block, setupBlocks), fixtures)
  const verdict = vacuityVerdict(bound)
  if (verdict === 'skip' || verdict === 'ok') return { failures: [], warnings: [] }

  const title = scenarioTitle(block)
  const detail = bound.map(describeBound).join(', ')
  if (verdict === 'fails') {
    return {
      failures: [`Scenario "${title}" asserts ${describeAssertions(assertions)} but every fixture it binds declares an axis-cardinality below ${MINIMUM_REORDERABLE_CARDINALITY} — the assertion is vacuous: ${detail}.`],
      warnings: [],
    }
  }
  return {
    failures: [],
    warnings: [`Scenario "${title}" asserts ${describeAssertions(assertions)} but no bound fixture declares an explicit axis-cardinality of ${MINIMUM_REORDERABLE_CARDINALITY} or more; routing to Phase 5 reviewer for confirmation (fixture-capability rubric): ${detail}.`],
  }
}

/**
 * Bounded deterministic vacuity lint for reorder/move/swap assertions.
 * Pure function of the plan markdown text — see module header for the bounds.
 * @returns {{ok: boolean, failures: string[], warnings: string[]}}
 */
export function lintVacuousAssertions(planText) {
  const text = String(planText || '')
  const { fixtures } = validatePreRequisites(text)
  const setupBlocks = commonSetupBlocks(text)
  const results = scenarioBlocks(text).map((block) => evaluateScenario(block, fixtures, setupBlocks))
  const failures = results.flatMap((result) => result.failures)
  const warnings = results.flatMap((result) => result.warnings)
  return { ok: failures.length === 0, failures, warnings }
}

// Pure: true when the plan carries any fixture-capability annotation at all.
function hasCapabilityAnnotations(planText) {
  return String(planText || '').split('\n').some((line) => isCapabilityAnnotationLine(line))
}

// Pure: zero or one runValidations check entry — mirrors
// buildFixtureCompatibilityCheck. Plans predating the capability grammar carry
// no annotations, so they get no entry at all and are wholly unaffected.
export function buildVacuityLintCheck(label, planText, advisoryContext) {
  if (!hasCapabilityAnnotations(planText)) return []
  return [{ label, result: lintVacuousAssertions(planText), advisoryContext }]
}
