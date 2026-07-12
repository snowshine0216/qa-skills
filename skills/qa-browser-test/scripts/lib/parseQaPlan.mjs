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

const APPLIES_TO_RE = /^Applies to:\s*/
const ITERATES_RE = /^Iterates:\s*/

// Pure: parse "Library-Report/authoring; X/consumption" into [{surface, mode}].
// The surface is an opaque blob — split only on the single "/", never the "-".
function parseMatrixLine(text) {
  return text.replace(APPLIES_TO_RE, '')
    .split(';')
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const slash = pair.indexOf('/')
      if (slash === -1) return { surface: pair, mode: '' }
      return { surface: pair.slice(0, slash).trim(), mode: pair.slice(slash + 1).trim() }
    })
}

// Pure: parse "column-axis-sortable-object-type = Metric (new capability); Attribute"
// into { dimension, values[] }. Split on the FIRST "=" (dimension ids never contain
// "="); values split on ";". Inner chars (parens, spaces, "/") preserved verbatim.
// Malformed (no "=", empty dimension, or zero non-empty values) → null; the caller
// then degrades the leaf to a plain step (parser lenient, ADR 0012).
function parseIteratesLine(text) {
  const body = text.replace(ITERATES_RE, '')
  const eq = body.indexOf('=')
  if (eq === -1) return null
  const dimension = body.slice(0, eq).trim()
  if (!dimension) return null
  const values = body.slice(eq + 1).split(';').map((v) => v.trim()).filter(Boolean)
  if (values.length === 0) return null
  return { dimension, values }
}

// Pure: parse step pairs (action line + expected result child)
function parseSteps(lines, startIdx) {
  const steps = []
  let i = startIdx
  while (i < lines.length) {
    const level = indentLevel(lines[i])
    if (level < 3) break
    if (level === 3) {
      const action = stripBullet(lines[i])
      let expected = ''
      if (i + 1 < lines.length && indentLevel(lines[i + 1]) === 4) {
        expected = stripBullet(lines[i + 1])
        i += 1
      }
      steps.push({ action, expected })
    }
    i += 1
  }
  return steps
}

export function parseQaPlan(markdownText) {
  const text = (markdownText || '').trim()
  if (!text) {
    return { title: '', categories: [], scenarios: [], commonSetup: [] }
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
      // Then a contiguous run of leading level-3 "Iterates:" declaration lines, with
      // or without a preceding Applies-to line. A malformed Iterates leaf (parses to
      // null) stops the run and is handed to parseSteps as an ordinary step (lenient).
      const iterates = []
      while (stepStart < lines.length && indentLevel(lines[stepStart]) === 3) {
        const leaf = stripBullet(lines[stepStart])
        if (!ITERATES_RE.test(leaf)) break
        const parsed = parseIteratesLine(leaf)
        if (!parsed) break
        iterates.push(parsed)
        stepStart += 1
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
        rawText: rawLines.map((l) => l.trimStart()).join('\n'),
      })
    }
    // levels 3+ are handled inside parseSteps
  }

  return { title: titleLine, categories, scenarios, commonSetup: parseCommonSetup(text) }
}
