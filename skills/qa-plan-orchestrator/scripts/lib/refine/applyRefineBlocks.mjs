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
import {
  BULLET_RE,
  computeBaseIndent,
  findScenarioBlock,
  isSameTitleSupersede,
  removeScenarioBlock,
  replaceScenarioBody,
} from '../scenarioOps/scenarioBlockEngine.mjs'
import { parseSectionTree, locateSection, detectMarkerByDepth } from '../scenarioOps/sectionLocator.mjs'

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
function buildScenarioLines(d, childIndent, childMarker) {
  const scenIndent = indentStr(childIndent)
  const stepIndent = indentStr(childIndent + 4)
  const expectedIndent = indentStr(childIndent + 8)
  const matrixLine = Array.isArray(d.new_matrix) && d.new_matrix.length
    ? [`${stepIndent}- Applies to: ${d.new_matrix.join('; ')}`]
    : []
  const steps = (d.steps || []).flatMap(({ action, expected }) => [
    `${stepIndent}- ${action}`,
    `${expectedIndent}- ${expected}`,
  ])
  return [`${scenIndent}${childMarker} ${d.scenario_title}`, ...matrixLine, ...steps]
}

// Pure: renders one `add` disposition as a brand-new category/subcategory/scenario/
// Applies-to block, relative to `baseIndent` (item 1). Falls back to a synthetic
// category when the disposition carries none — the qa-refine-diff schema mandates
// category/subcategory today (item 5), but this stays defensive for older callers.
function markerAt(markers, indent) {
  return markers[indent / 4] || '-'
}

function buildAddBlock(d, baseIndent, markers) {
  const category = d.category || 'Refine Additions'
  const subcategory = d.subcategory || category
  return [
    `${indentStr(baseIndent)}${markerAt(markers, baseIndent)} ${category}`,
    `${indentStr(baseIndent + 4)}${markerAt(markers, baseIndent + 4)} ${subcategory}`,
    ...buildScenarioLines(d, baseIndent + 8, markerAt(markers, baseIndent + 8)),
  ]
}

function atxCategoryBlock(lines, tree, category, subcategory, d) {
  const categoryNode = tree.find((node) => node.title === category)
  const level = lines[categoryNode.start].match(/^(#+)\s/)[1].length + 1
  const markers = detectMarkerByDepth(lines)
  const scenarioIndent = Math.min(...lines.slice(categoryNode.start + 1, categoryNode.end)
    .map((line) => line.match(/^( *)[-*+]\s+/))
    .filter(Boolean)
    .map((match) => match[1].length))
  const resolvedScenarioIndent = Number.isFinite(scenarioIndent) ? scenarioIndent : 0
  return [`${'#'.repeat(level)} ${subcategory}`, ...buildScenarioLines(d, resolvedScenarioIndent, markerAt(markers, resolvedScenarioIndent))]
}

// Pure: places one `add` disposition — under its existing category+subcategory section
// when the baseline already has a section with matching names (item 5), otherwise as a
// brand-new section appended at the document's actual category indent (item 1).
function insertAddBlock(lines, d, baseIndent) {
  const category = d.category || 'Refine Additions'
  const subcategory = d.subcategory || category
  const tree = parseSectionTree(lines)
  const categoryNode = tree.find((node) => node.title === category)
  const section = locateSection(tree, { category, subcategory })
  if (section.tier === 'exact') {
    return [...lines.slice(0, section.insertAt), ...buildScenarioLines(d, section.childIndent, section.childMarker), ...lines.slice(section.insertAt)]
  }
  if (section.tier === 'category') {
    if (categoryNode.kind === 'heading') {
      const block = atxCategoryBlock(lines, tree, category, subcategory, d)
      return [...lines.slice(0, section.insertAt), ...block, ...lines.slice(section.insertAt)]
    }
    const markers = detectMarkerByDepth(lines)
    const scenarioIndent = section.childIndent + 4
    const scenarioMarker = markers[scenarioIndent / 4] || section.childMarker
    const block = [
      `${indentStr(section.childIndent)}${section.childMarker} ${subcategory}`,
      ...buildScenarioLines(d, scenarioIndent, scenarioMarker),
    ]
    return [...lines.slice(0, section.insertAt), ...block, ...lines.slice(section.insertAt)]
  }
  return [...lines, ...buildAddBlock(d, baseIndent, detectMarkerByDepth(lines))]
}

function firstChildIndent(lines, block) {
  const titleIndent = lines[block.start].match(BULLET_RE)[1].length
  for (let i = block.start + 1; i < block.end; i += 1) {
    const match = lines[i].match(BULLET_RE)
    if (match) return match[1].length
  }
  return titleIndent + 4
}

function buildReplacementBody(d, childIndent) {
  const stepIndent = indentStr(childIndent)
  const expectedIndent = indentStr(childIndent + 4)
  const matrixLine = Array.isArray(d.new_matrix) && d.new_matrix.length
    ? [`${stepIndent}- Applies to: ${d.new_matrix.join('; ')}`]
    : []
  const steps = (d.steps || []).flatMap(({ action, expected }) => [
    `${stepIndent}- ${action}`,
    `${expectedIndent}- ${expected}`,
  ])
  return [...matrixLine, ...steps]
}

function replaceSameTitleBody(lines, d) {
  if (!Array.isArray(d.steps) || d.steps.length === 0) {
    throw new Error(`REFINE_APPLY_STEPS_REQUIRED: same-title supersede of "${d.scenario_title}" needs a non-empty steps array`)
  }
  const block = findScenarioBlock(lines, d.scenario_title)
  if (!block) {
    throw new Error(`REFINE_APPLY_NO_MATCH: scenario_title "${d.scenario_title}" (${d.disposition}) matched no baseline scenario block`)
  }
  return replaceScenarioBody(lines, d.scenario_title, buildReplacementBody(d, firstChildIndent(lines, block)))
}

function isRemoval(d) {
  return d.disposition === 'merge-into' || (d.disposition === 'supersede' && !isSameTitleSupersede(d))
}

// Pure: applies `rows` to the baseline markdown lines — same-title supersede replaces
// the nested body in place, other merge-into/supersede blocks are removed, then add
// blocks are placed. no-change rows are inert.
export function editScenarioBlocks(baseline, rows) {
  const baseLines = baseline.split('\n')
  const baseIndent = computeBaseIndent(baseLines)
  const afterSameTitle = rows.filter(isSameTitleSupersede).reduce(replaceSameTitleBody, baseLines)
  const afterRemoval = rows.filter(isRemoval).reduce((acc, d) => removeScenarioBlock(acc, d), afterSameTitle)
  const toAdd = rows.filter((d) => d.disposition === 'add')
  const finalLines = toAdd.reduce((acc, d) => insertAddBlock(acc, d, baseIndent), afterRemoval)
  return finalLines.join('\n')
}
