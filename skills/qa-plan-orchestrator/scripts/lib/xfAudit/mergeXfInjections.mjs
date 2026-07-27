// Pure: merges XF scenarios into canonical plan sections. No fs, no LLM.
import { CANONICAL_TOP_LAYERS } from '../layeringContracts/canonicalLayeringConstants.mjs'
import { escapeRegex } from '../qaPlanGrammar/regexEscape.mjs'
import { detectMarkerByDepth, locateSection, parseSectionTree } from '../scenarioOps/sectionLocator.mjs'

export { escapeRegex }

function renderScenarioBlock(s, indent = 8, marker = '*') {
  const priority = s.priority || 'P2'
  const pad = ' '.repeat(indent)
  return `${pad}${marker} ${priority} ${s.title}\n${' '.repeat(indent + 2)}${(s.body || '').replace(/\n/g, `\n${' '.repeat(indent + 2)}`)}`
}

function categoryNode(tree, category) {
  return tree.find((node) => node.title === category)
}

function blockForSection(lines, tree, category, scenarios) {
  const node = categoryNode(tree, category)
  const section = locateSection(tree, { category })
  const markers = detectMarkerByDepth(lines)
  const indent = node.kind === 'heading' ? 8 : section.childIndent + 4
  const marker = node.kind === 'heading' ? '*' : (markers[indent / 4] || section.childMarker)
  return scenarios.map((scenario) => renderScenarioBlock(scenario, indent, marker)).join('\n')
}

function insertAtLine(lines, line, block) {
  const blockLines = Array.isArray(block) ? block : block.split('\n')
  return [...lines.slice(0, line), ...blockLines, ...lines.slice(line)].join('\n')
}

function findCanonicalAnchor(tree, category, direction) {
  const index = CANONICAL_TOP_LAYERS.indexOf(category)
  const candidates = direction === 'previous'
    ? CANONICAL_TOP_LAYERS.slice(0, index).reverse()
    : CANONICAL_TOP_LAYERS.slice(index + 1)
  return candidates.map((name) => categoryNode(tree, name)).find(Boolean)
}

function renderNewSection(category, anchor, lines, block) {
  if (!anchor || anchor.kind === 'heading') return `## ${category}\n\n${block}`
  const markerByDepth = detectMarkerByDepth(lines)
  const categoryIndent = anchor.childIndent - 4
  const categoryMarker = markerByDepth[categoryIndent / 4] || '-'
  return `${' '.repeat(categoryIndent)}${categoryMarker} ${category}\n${block}`
}

/**
 * AC-TRANSFORM-7: Merge scenarios into the matching canonical layer.
 * Skips entries with target_category === 'cross-cut AC' (handled elsewhere).
 */
export function mergeInjections(draftMarkdown, scenariosByCategory) {
  return Object.entries(scenariosByCategory).reduce((result, [category, scenarios]) => {
    if (category === 'cross-cut AC' || !scenarios || scenarios.length === 0) return result
    const lines = result.split('\n')
    const tree = parseSectionTree(lines)
    const section = locateSection(tree, { category })
    if (section.tier !== 'none') return insertAtLine(lines, section.insertAt, blockForSection(lines, tree, category, scenarios))
    return insertCanonicalSection(result, category, scenarios.map((scenario) => renderScenarioBlock(scenario)).join('\n'))
  }, draftMarkdown)
}

export function insertCanonicalSection(draft, category, block) {
  const lines = draft.split('\n')
  const tree = parseSectionTree(lines)
  const previous = findCanonicalAnchor(tree, category, 'previous')
  if (previous) {
    const section = locateSection(tree, { category: previous.title })
    return insertAtLine(lines, section.insertAt, ['', renderNewSection(category, previous, lines, block), ''])
  }
  const next = findCanonicalAnchor(tree, category, 'next')
  if (next) return insertAtLine(lines, next.start, `${renderNewSection(category, next, lines, block)}\n`)
  return `${draft}\n## ${category}\n\n${block}`
}
