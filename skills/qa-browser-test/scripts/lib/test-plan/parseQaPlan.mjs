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
    region.push({ level, text: stripBullet(lines[i]) })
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

// Pure: index of the first bulleted line (any indent level 0+, "- " or "* "),
// or `lines.length` if the plan has no bulleted line at all. Everything before
// this index is the plan PREAMBLE — plain paragraph/table text (title, blank
// lines, headings like "## Pre-Requisites", markdown tables) that precedes the
// category/subcategory/scenario/step bullet tree entirely.
function firstBulletIndex(lines) {
  const idx = lines.findIndex((line) => indentLevel(line) !== -1)
  return idx === -1 ? lines.length : idx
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
// bulleted line in the document (see firstBulletIndex). Every category,
// subcategory, scenario, and step line is a bulleted line, so once the bullet
// tree starts, a line that happens to normalize to "Fixture:"/"Provides fixture
// capabilities:" is either (a) a category/subcategory bullet that merely reuses
// that vocabulary in its title (e.g. "- Fixture: Setup"), or (b) an ordinary
// step's action/expected text nested arbitrarily deep under a scenario — never
// a real fixture declaration. Today's orchestrator only ever emits these
// annotations as un-bulleted Pre-Requisites paragraph text ahead of the first
// category (see parseQaPlan.nestedSteps.test.mjs), so restricting to the
// preamble is both correct and the simplest boundary the parser already
// computes (indentLevel === -1). Previously this scanned the ENTIRE raw plan
// text line-by-line, so ANY such line anywhere (nested step text, a category
// bullet titled "Fixture: ...") polluted the plan-level `fixtures` map with a
// bogus entry — it never corrupted steps[] (step text was always unchanged),
// but the map feeds B1/B2 deterministic capability gates, so pollution there
// produces wrong gate verdicts. A plan with no preamble annotations still
// folds to {} (byte-identical to today).
function parseFixtureCapabilities(planText) {
  const lines = String(planText || '').split('\n')
  const preamble = lines.slice(0, firstBulletIndex(lines))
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

  const categories = []
  const scenarios = []
  let currentCategory = ''
  let currentSubcategory = ''
  let subcategoryPriority = null
  let scenarioCount = 0

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const level = indentLevel(line)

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

      scenarios.push({
        id: `scenario-${String(scenarioCount).padStart(2, '0')}`,
        title,
        category: currentCategory,
        subcategory: currentSubcategory,
        priority,
        steps,
        matrix,
        iterates,
        requires_capabilities: requiresCapabilities,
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
