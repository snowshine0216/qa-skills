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

const PRIORITY_RE = /<(P[123])>\s*$/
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

// Pure: extract priority tag from a scenario title line
function extractPriority(text) {
  const match = text.match(PRIORITY_RE)
  if (match) {
    return { title: text.replace(PRIORITY_RE, '').trim(), priority: match[1] }
  }
  return { title: text.trim(), priority: 'P2' }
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
    return { title: '', categories: [], scenarios: [] }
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
      const steps = parseSteps(lines, i + 1)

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
        rawText: rawLines.map((l) => l.trimStart()).join('\n'),
      })
    }
    // levels 3+ are handled inside parseSteps
  }

  return { title: titleLine, categories, scenarios }
}
