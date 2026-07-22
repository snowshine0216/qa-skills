// Scenario-block markdown-editing mechanics for the --refine apply step
// (spec §5 step 4, item 1/5 of task 5.4/5.4b). Pure functions only — the
// disposition-application POLICY (validate, then edit, then build the audit
// sidecar) lives in the sibling ./applyRefine.mjs, which imports
// editScenarioBlocks from here. Moved verbatim out of refine.mjs (batch-7,
// step 7: scenario transformation / apply).
//
// Task 5.4b: real qa_plan_final.md drafts put the <P#> tag LEADING the scenario text
// (output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md: 76/76 leading, zero trailing);
// older fixtures put it trailing. Position-agnostic, both ends. Item 003 (criterion 7):
// BULLET_RE, PRIORITY_TAG_RE, stripPriorityTag, isScenarioLine, matchingScenarioLines,
// scenarioBlockBounds, findScenarioBlock, removeScenarioBlock, computeBaseIndent were
// MOVED (pure move, no behaviour change) to ../scenarioOps/scenarioBlockEngine.mjs,
// shared with phase 4c's applyCompressGroups.
import { BULLET_RE, scenarioBlockBounds, removeScenarioBlock, computeBaseIndent } from '../scenarioOps/scenarioBlockEngine.mjs'

function indentStr(n) {
  return ' '.repeat(n)
}

// Pure: renders just the scenario-title + optional Applies-to lines (no category/
// subcategory headers), relative to `baseIndent` — shared by a brand-new block and by
// insertion into an existing matching section (item 5). Renders `d.scenario_title`
// verbatim, so it emits the LEADING <P#> convention native to production drafts (task
// 5.4b) whenever the caller (the qa-refine-diff agent) supplies a leading-tag title — this
// module never synthesizes or repositions the tag itself. isScenarioLine/stripPriorityTag
// being position-agnostic is what lets a later disposition find the block this renders.
function buildScenarioLines(d, baseIndent) {
  const scenIndent = indentStr(baseIndent + 8)
  const stepIndent = indentStr(baseIndent + 12)
  const matrixLine = Array.isArray(d.new_matrix) && d.new_matrix.length
    ? [`${stepIndent}- Applies to: ${d.new_matrix.join('; ')}`]
    : []
  return [`${scenIndent}- ${d.scenario_title}`, ...matrixLine]
}

// Pure: renders one `add` disposition as a brand-new category/subcategory/scenario/
// Applies-to block, relative to `baseIndent` (item 1). Falls back to a synthetic
// category when the disposition carries none — the qa-refine-diff schema mandates
// category/subcategory today (item 5), but this stays defensive for older callers.
function buildAddBlock(d, baseIndent) {
  const category = d.category || 'Refine Additions'
  const subcategory = d.subcategory || category
  return [`${indentStr(baseIndent)}- ${category}`, `${indentStr(baseIndent + 4)}- ${subcategory}`, ...buildScenarioLines(d, baseIndent)]
}

// Pure (item 5 / reviewer Minor 1): the insertion point (line index) just past the last
// line of an existing category+subcategory section, or null when no baseline section
// matches both names exactly. Reusing an existing section avoids appending a duplicate
// header every time an `add` targets a category/subcategory that already exists.
function findSectionInsertionPoint(lines, category, subcategory, baseIndent) {
  const catIndent = baseIndent
  const subIndent = baseIndent + 4
  let inCategory = false
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(BULLET_RE)
    if (!m) continue
    const indent = m[1].length
    const text = lines[i].slice(m[0].length).trim()
    if (indent === catIndent) {
      inCategory = text === category
      continue
    }
    if (indent === subIndent && inCategory && text === subcategory) {
      return scenarioBlockBounds(lines, i).end
    }
  }
  return null
}

// Pure: places one `add` disposition — under its existing category+subcategory section
// when the baseline already has a section with matching names (item 5), otherwise as a
// brand-new section appended at the document's actual category indent (item 1).
function insertAddBlock(lines, d, baseIndent) {
  const category = d.category || 'Refine Additions'
  const subcategory = d.subcategory || category
  const insertAt = findSectionInsertionPoint(lines, category, subcategory, baseIndent)
  if (insertAt === null) return [...lines, ...buildAddBlock(d, baseIndent)]
  return [...lines.slice(0, insertAt), ...buildScenarioLines(d, baseIndent), ...lines.slice(insertAt)]
}

// Pure: applies `rows` to the baseline markdown lines — removes merge-into/supersede
// blocks, then places add blocks (reusing an existing matching section or appending a
// new one, both relative to the baseline's own indent). no-change rows are inert.
export function editScenarioBlocks(baseline, rows) {
  const baseLines = baseline.split('\n')
  const baseIndent = computeBaseIndent(baseLines)
  const toRemove = rows.filter((d) => d.disposition === 'merge-into' || d.disposition === 'supersede')
  const afterRemoval = toRemove.reduce((acc, d) => removeScenarioBlock(acc, d), baseLines)
  const toAdd = rows.filter((d) => d.disposition === 'add')
  const finalLines = toAdd.reduce((acc, d) => insertAddBlock(acc, d, baseIndent), afterRemoval)
  return finalLines.join('\n')
}
