// Pure: parse a qa_plan_final.md into structured categories and scenarios.
//
// IMPORTANT: as of 2026-04, this strict 4-space-indent parser is used ONLY by
// `qa-test-planner` to seed its own planning input. `runExecution` no longer
// reads `qa_plan_input.md` — it consumes the structured `test_progress.md`
// produced by the planner via `parseTestProgress.mjs`.
//
// The QA plan format is a hierarchical dash-indented markdown:
//   Title line (no dash)
//   - Category (4-space indent level 0)
//       - Subcategory (8-space indent level 1)
//           - Scenario title <P1> (12-space indent level 2)
//               - Step action (16-space indent level 3)
//                   - Expected result (20-space indent level 4)
// The step region (level 3 and deeper) is NOT limited to that two-level shape:
// real orchestrator plans nest a Given/When/Then chain below an `Applies to:`
// matrix line, landing setup/action/expected at levels 4/5/6. parseSteps reads
// the region depth-relatively (see its own header), so arbitrarily deep nesting
// is captured rather than silently dropped.
//
// The <P#> priority tag is position-agnostic: real production drafts (e.g.
// output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md) put it LEADING the scenario/
// subcategory text (`<P1> Scenario title`); older fixtures put it trailing (`Scenario title
// <P1>`). Both are recognized (task 5.4b).
//
// Scenario `iterates` field (item 003): alongside `matrix` (surface×mode), each
// scenario carries `iterates: [{dimension, values[]}]` (empty [] when none), parsed
// from leading level-3 `- Iterates: <dimension-id> = <value>; <value>; …` declaration
// lines placed with (after) any `Applies to:` line. Lenient (ADR 0012): a malformed
// Iterates leaf (no `=`, empty dimension, zero non-empty values) is NOT emitted — it
// falls through as an ordinary step.
// NON-GOAL: executor-side per-value expansion (turning one `Iterates:` scenario into
// per-value executions) is a documented CONSUMER responsibility, NOT implemented here.

import { parseCommonSetup } from './commonSetup.mjs'
import {
  parseIteratesLine, parseMatrixLine, APPLIES_TO_RE, ITERATES_RE,
  parseFixtureLine, parseProvidesLine, parseRequiresLine,
  isCapabilityAnnotationLine,
} from './planGrammar.mjs'

// Position-agnostic: matches a <P#> tag (any digit count, so <P0> is included) either
// LEADING or TRAILING the text, capturing the digits in whichever alternative matched.
// leading wins if both present; trailing tag left in title — pinned by test
const PRIORITY_RE = /^<(P\d+)>\s*|\s*<(P\d+)>\s*$/
const INDENT_UNIT = 4
const BULLET_RE = /^(\s*)[-*] /

// Pure: determine indentation level (each 4 spaces = 1 level)
// Recognizes both "- " and "* " bullets.
function indentLevel(line) {
  const match = line.match(BULLET_RE)
  if (!match) return -1
  return Math.round(match[1].length / INDENT_UNIT)
}

// Pure: strip leading "- " or "* " and whitespace from a line
function stripBullet(line) {
  return line.replace(/^\s*[-*] /, '').trim()
}

// Pure: extract priority tag from a scenario title line — LEADING (match[1]) or TRAILING
// (match[2]) tag, whichever the line actually carries.
function extractPriority(text) {
  const match = text.match(PRIORITY_RE)
  if (match) {
    return { title: text.replace(PRIORITY_RE, '').trim(), priority: match[1] || match[2] }
  }
  return { title: text.trim(), priority: 'P2' }
}

// Pure: index of the most recently emitted step strictly shallower than `level`.
// In the preorder-traversed step region this is a leaf's enclosing action; -1 if none.
function enclosingActionIdx(steps, level) {
  for (let k = steps.length - 1; k >= 0; k -= 1) {
    if (steps[k].level < level) return k
  }
  return -1
}

// Pure: parse the step region below a scenario into {action, expected} pairs.
//
// The step region is a Given/When/Then tree of ARBITRARY depth. This once assumed a
// fixed action-at-level-3 / expected-at-level-4 shape, but real orchestrator plans put
// an `Applies to:` matrix line at level 3, which pushes the setup line to level 4, its
// action to level 5, and expected results to level 6 — one level deeper than the fixed
// assumption, so it silently dropped every deeper step. Against the real BCIN-8337
// draft this lifted 0 of 51 `From Common Setup CS-` lines into scenario.steps[].action,
// starving the sole consumer (qa-test-planner's seed prompt, via testPlanBuilder →
// resolveCommonSetupRefs) of the setup references it must resolve.
//
// Depth-relative rule: a line with a deeper-nested successor is an ACTION (internal
// node); a leaf line is an EXPECTED result that folds into its enclosing action (the
// nearest preceding shallower line; sibling leaves join with " | "). A leaf with no
// shallower action is a bare action with empty expected (a step that declares no
// result). This reduces to the legacy level-3/4 pairing for the classic shape while
// capturing the deeper nesting real plans actually use.
function parseSteps(lines, startIdx) {
  // Steps are a structural invariant: category=0, subcategory=1, scenario title=2,
  // so a step region never rises above level 3. A line at level < 3 is the next
  // scenario/subcategory/category (or a non-bullet line) and ends the region. This
  // fixed boundary — not the first line's level — is what stops a stepless
  // (matrix-only) scenario, whose startIdx lands on the next scenario's level-2
  // title, from greedily swallowing its siblings' steps.
  const STEP_MIN_LEVEL = 3
  const region = []
  for (let i = startIdx; i < lines.length; i += 1) {
    const level = indentLevel(lines[i])
    if (level < STEP_MIN_LEVEL) break
    const text = stripBullet(lines[i])
    // A capability annotation is metadata anywhere in the scenario's DECLARATION
    // level, not only in the contiguous leading run the lift loop above
    // consumes: an annotation written after a real step used to become an
    // executable step handed to a browser agent, falsifying the "never
    // executable steps" contract this grammar documents.
    //
    // Scoped to STEP_MIN_LEVEL deliberately. Deeper down, the same words are
    // ordinary prose — a step's expected-result text may legitimately read
    // "Fixture: Setup" — and position is what disambiguates the two, exactly as
    // it does for the preamble scan (see parseFixtureCapabilities).
    if (level === STEP_MIN_LEVEL && isCapabilityAnnotationLine(text)) continue
    region.push({ level, text })
  }

  const steps = []
  for (let k = 0; k < region.length; k += 1) {
    const { level, text } = region[k]
    const hasDeeperChild = k + 1 < region.length && region[k + 1].level > level
    const parentIdx = hasDeeperChild ? -1 : enclosingActionIdx(steps, level)
    if (parentIdx === -1) {
      steps.push({ level, action: text, expected: '' })
    } else {
      const owner = steps[parentIdx]
      owner.expected = owner.expected ? `${owner.expected} | ${text}` : text
    }
  }
  // Drop the internal `level` bookkeeping — the contract is {action, expected}.
  return steps.map(({ action, expected }) => ({ action, expected }))
}

// Pure: index of the first bulleted line (any indent level 0+, "- " or "* ")
// that is NOT a capability annotation line (see isCapabilityAnnotationLine),
// or `lines.length` if every bulleted line in the plan (or there are none)
// qualifies. Everything before this index is the plan PREAMBLE — plain
// paragraph/table text (title, blank lines, headings like "## Pre-Requisites",
// markdown tables) PLUS any bulleted Fixture:/Provides fixture capabilities:/
// Requires fixture capabilities: declaration lines — that precedes the
// category/subcategory/scenario/step bullet tree entirely.
//
// BOUNDARY RULE (review fix — under-scoping regression, see finding below): a
// bulleted capability-annotation line (e.g. a Task-6-orchestrator-emitted
// "- Fixture: FX_A" bullet in Pre-Requisites) is still preamble metadata, not
// the start of the bullet tree — it does NOT end the preamble, so a run of
// such bullets (mixed with un-bulleted annotation lines) is scanned through
// until the first bullet that is ordinary content (a real category,
// subcategory, scenario, or step line). Position, not shape, disambiguates a
// bullet like "- Fixture: Setup" that could otherwise read as either a real
// declaration or a category that happens to reuse that vocabulary: inside the
// preamble it is a declaration; once a non-annotation bullet has already
// appeared, every later bullet — even one that normalizes to "Fixture: ..." —
// is ordinary tree content (see parseQaPlan.nestedSteps.test.mjs's paired
// "at start of document" vs "after the preamble" cases).
//
// A bulleted line only counts as "still preamble" when it PARSES to a valid
// annotation, not merely when it matches the anchor. A malformed anchor-only
// bullet (e.g. a nameless "- Fixture:") is NOT swallowed as invisible metadata —
// it ends the preamble like ordinary content, so it stays a visible (if oddly
// named) category rather than silently emptying a scenario's category. A truly
// broken annotation is separately flagged upstream by collectCapabilityDiagnostics
// (malformed_fixture), so nothing genuinely malformed is lost quietly.
function parsesAsAnnotation(line) {
  return parseFixtureLine(line) !== null || parseProvidesLine(line) !== null || parseRequiresLine(line) !== null
}

function preambleBoundaryIndex(lines) {
  for (let i = 0; i < lines.length; i += 1) {
    if (indentLevel(lines[i]) === -1) continue
    if (parsesAsAnnotation(lines[i])) continue
    return i
  }
  return lines.length
}

// Pure: fold `Fixture: NAME` / `Provides fixture capabilities: ...` annotation
// lines (Task 2, upstream fixture capability grammar) into `{ [name]: {
// provides: [...] } }`. Association rule: a `Fixture:` line (re)establishes the
// CURRENT fixture name; every `Provides fixture capabilities:` line that
// follows attaches its capabilities to that name until the next `Fixture:`
// line reassigns it. Repeating the same name resumes (appends to) its
// existing entry rather than clobbering earlier declarations. A `Provides`
// line with no preceding `Fixture:` (current === null) has no name to attach
// to and is silently dropped — no crash, no bogus entry.
//
// SCOPING RULE (review fix — was previously unscoped, see finding below): the
// scan runs ONLY over the plan PREAMBLE — every line strictly before the first
// bullet that is NOT itself a capability annotation (see
// preambleBoundaryIndex). Every category, subcategory, scenario, and step line
// is a bulleted line, so once the NON-annotation bullet tree starts, a line
// that happens to normalize to "Fixture:"/"Provides fixture capabilities:" is
// either (a) a category/subcategory bullet that merely reuses that vocabulary
// in its title (e.g. "- Fixture: Setup" appearing after real content has
// started), or (b) an ordinary step's action/expected text nested arbitrarily
// deep under a scenario — never a real fixture declaration. A bulleted
// Fixture:/Provides: line that appears BEFORE that first non-annotation
// bullet — e.g. a Task-6-orchestrator-emitted "- Fixture: FX_A" bullet in
// Pre-Requisites — IS still a real declaration and is captured exactly like
// its un-bulleted form (parseFixtureLine/parseProvidesLine already normalize
// away the leading "-"/"*" and any table "|" decoration). A plan with no
// preamble annotations still folds to {} (byte-identical to today).
//
// UNDER-SCOPING REGRESSION (review fix, this pass): the previous version of
// this rule used the first bulleted line of ANY kind as the boundary, so a
// bulleted fixture declaration — which IS itself a bulleted line — was
// (a) excluded from the preamble entirely, silently LOSING it from the
// fixtures map (a false negative worse than the original unscoped-scan bug,
// since a real fixture the B1/B2 gates need vanishes with no diagnostic), and
// (b) misparsed as a bogus `categories` entry (e.g. `"Fixture: FX_A"`).
// Fixed by redefining the boundary as the first bullet that is NOT a
// capability annotation, so a run of bulleted (or mixed bulleted/un-bulleted)
// Fixture:/Provides:/Requires: lines all stay in-preamble until real tree
// content begins (see parseQaPlan.nestedSteps.test.mjs's "bulleted
// fixture-capability annotations extend the preamble" cases). Before that fix,
// this scanned the ENTIRE raw plan text line-by-line, so ANY such line
// anywhere (nested step text, a category bullet titled "Fixture: ...")
// polluted the plan-level `fixtures` map with a bogus entry — it never
// corrupted steps[] (step text was always unchanged), but the map feeds B1/B2
// deterministic capability gates, so pollution there produces wrong gate
// verdicts.
function parseFixtureCapabilities(planText) {
  const lines = String(planText || '').split('\n')
  const preamble = lines.slice(0, preambleBoundaryIndex(lines))
  const { fixtures } = preamble.reduce((state, line) => {
    const fixtureLine = parseFixtureLine(line)
    if (fixtureLine) {
      const existing = state.fixtures[fixtureLine.name] || { provides: [] }
      return { current: fixtureLine.name, fixtures: { ...state.fixtures, [fixtureLine.name]: existing } }
    }
    const providesLine = state.current ? parseProvidesLine(line) : null
    if (!providesLine) return state
    const existing = state.fixtures[state.current]
    const updated = { ...existing, provides: [...existing.provides, ...providesLine.capabilities] }
    return { ...state, fixtures: { ...state.fixtures, [state.current]: updated } }
  }, { current: null, fixtures: {} })
  return fixtures
}

export function parseQaPlan(markdownText) {
  const text = (markdownText || '').trim()
  if (!text) {
    return { title: '', categories: [], scenarios: [], commonSetup: [], fixtures: {} }
  }

  const lines = text.split('\n')
  const titleLine = lines[0] && indentLevel(lines[0]) === -1 ? lines[0].trim() : ''
  const preambleEnd = preambleBoundaryIndex(lines)

  const categories = []
  const scenarios = []
  let currentCategory = ''
  let currentSubcategory = ''
  let subcategoryPriority = null
  let scenarioCount = 0

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const level = indentLevel(line)

    // A bulleted line inside the preamble is, by construction of
    // preambleBoundaryIndex, a capability-annotation declaration (a run of
    // such bullets is exactly what keeps the preamble open) — plan-level
    // fixture metadata (folded by parseFixtureCapabilities), never a
    // category, subcategory, scenario, or step. Skip it here so it can never
    // masquerade as one (e.g. a bogus `categories` entry for "- Fixture: FX_A").
    if (i < preambleEnd && level !== -1) continue

    if (level === 0) {
      // Category
      currentCategory = stripBullet(line)
      if (!categories.includes(currentCategory)) {
        categories.push(currentCategory)
      }
      currentSubcategory = ''
      subcategoryPriority = null
    } else if (level === 1) {
      // Subcategory — may also carry a priority tag that applies to child scenarios
      const rawSub = stripBullet(line)
      const subParsed = extractPriority(rawSub)
      currentSubcategory = subParsed.title
      // If the subcategory line has an explicit priority, record it for child scenarios
      subcategoryPriority = subParsed.title !== rawSub.trim() ? subParsed.priority : null
    } else if (level === 2) {
      // Scenario title line
      scenarioCount += 1
      const rawTitle = stripBullet(line)
      const { title, priority: scenarioPriority } = extractPriority(rawTitle)
      // Priority precedence: scenario-level > subcategory-level > default P2
      const priority = (scenarioPriority !== 'P2' || rawTitle.match(PRIORITY_RE))
        ? scenarioPriority
        : (subcategoryPriority || 'P2')
      // A leading level-3 "Applies to:" line is the surface×mode matrix, not a step.
      let stepStart = i + 1
      let matrix = []
      if (stepStart < lines.length && indentLevel(lines[stepStart]) === 3) {
        const firstLeaf = stripBullet(lines[stepStart])
        if (APPLIES_TO_RE.test(firstLeaf)) {
          matrix = parseMatrixLine(firstLeaf)
          stepStart += 1
        }
      }
      // Then a contiguous run of leading level-3 "Iterates:" and
      // "Requires fixture capabilities:" declaration lines (Task 2, any order),
      // with or without a preceding Applies-to line. A malformed Iterates leaf
      // (parses to null) stops the run and is handed to parseSteps as an
      // ordinary step (lenient, ADR 0012) — the SAME lift-or-degrade mechanism
      // capability annotations use, so they never become executable steps.
      const iterates = []
      const requiresCapabilities = []
      while (stepStart < lines.length && indentLevel(lines[stepStart]) === 3) {
        const leaf = stripBullet(lines[stepStart])
        if (ITERATES_RE.test(leaf)) {
          const parsed = parseIteratesLine(leaf)
          if (!parsed) break
          iterates.push(parsed)
          stepStart += 1
          continue
        }
        const requiresLine = parseRequiresLine(leaf)
        if (requiresLine) {
          requiresCapabilities.push(...requiresLine.requirements)
          stepStart += 1
          continue
        }
        break
      }
      const steps = parseSteps(lines, stepStart)

      // Collect rawText: everything from this line until next level <= 2
      const rawLines = [line]
      let j = i + 1
      while (j < lines.length && indentLevel(lines[j]) > 2) {
        rawLines.push(lines[j])
        j += 1
      }

      // A `Requires fixture capabilities:` line outside the leading run is
      // still a real requirement — parseSteps drops it from the step stream, so
      // fold it in here rather than losing it silently.
      const strayRequires = rawLines
        .filter((rawLine) => indentLevel(rawLine) === 3)
        .flatMap((rawLine) => parseRequiresLine(stripBullet(rawLine))?.requirements ?? [])
        .filter((requirement) => !requiresCapabilities.some((known) => known.token === requirement.token && known.value === requirement.value))

      scenarios.push({
        id: `scenario-${String(scenarioCount).padStart(2, '0')}`,
        title,
        category: currentCategory,
        subcategory: currentSubcategory,
        priority,
        steps,
        matrix,
        iterates,
        requires_capabilities: [...requiresCapabilities, ...strayRequires],
        rawText: rawLines.map((l) => l.trimStart()).join('\n'),
      })
    }
    // levels 3+ are handled inside parseSteps
  }

  return {
    title: titleLine,
    categories,
    scenarios,
    commonSetup: parseCommonSetup(text),
    fixtures: parseFixtureCapabilities(text),
  }
}
