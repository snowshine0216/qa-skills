import { detectMarkerByDepth, parseSectionTree } from '../scenarioOps/sectionLocator.mjs'

const BULLET_RE = /^( *)([-*+])\s+(.+)$/
const PRIORITY_RE = /(^|\s)<P\d+>(\s|$)/i

function topLevelNodes(tree) {
  const headingDepths = tree.filter((node) => node.kind === 'heading').map((node) => node.depth)
  const minimumHeadingDepth = Math.min(...headingDepths)
  const sectionHeadingDepth = minimumHeadingDepth === 1 ? 2 : minimumHeadingDepth
  return tree.filter((node) => node.kind === 'bullet'
    ? node.depth === 0
    : node.depth === sectionHeadingDepth)
}

export function findDuplicateTopLevelSections(tree) {
  const seen = new Set()
  return topLevelNodes(tree)
    .filter((node) => (seen.has(node.title) ? true : (seen.add(node.title), false)))
}

function duplicateTopLevelFailures(tree) {
  return findDuplicateTopLevelSections(tree).map((node) => `Duplicate top-level section "${node.title}"`)
}

function scenarioNodes(lines, tree) {
  return tree.filter((node) => {
    const match = lines[node.start].match(BULLET_RE)
    return match && PRIORITY_RE.test(match[3])
  })
}

function scenarioFailures(lines, tree) {
  const markers = detectMarkerByDepth(lines)
  return scenarioNodes(lines, tree).flatMap((node) => {
    const match = lines[node.start].match(BULLET_RE)
    const expectedMarker = markers[node.depth]
    const hasStep = lines.slice(node.start + 1, node.end).some((line) => {
      const child = line.match(BULLET_RE)
      return child && child[1].length === match[1].length + 4 && !PRIORITY_RE.test(child[3])
    })
    return [
      ...(match[2] === expectedMarker ? [] : [`Scenario marker "${match[2]}" disagrees with majority "${expectedMarker}" at depth ${node.depth}: ${node.title}`]),
      ...(hasStep ? [] : [`Scenario has no step children: ${node.title}`]),
    ]
  })
}

export function lintRefinedPlan(markdown) {
  const lines = String(markdown || '').split('\n')
  const tree = parseSectionTree(lines)
  const failures = [...duplicateTopLevelFailures(tree), ...scenarioFailures(lines, tree)]
  return { ok: failures.length === 0, failures }
}
