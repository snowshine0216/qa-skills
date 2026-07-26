const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*\s*$/
const BULLET_RE = /^( *)([-*+])\s+(.+)$/

const titleOfHeading = (line) => line.match(HEADING_RE)
const titleOfBullet = (line) => line.match(BULLET_RE)

function majorityMarker(markers) {
  const counts = markers.reduce((acc, marker) => ({ ...acc, [marker]: (acc[marker] || 0) + 1 }), {})
  return Object.keys(counts).reduce((winner, marker) => (counts[marker] > counts[winner] ? marker : winner), Object.keys(counts)[0])
}

export function detectMarkerByDepth(lines) {
  const markers = lines.reduce((acc, line) => {
    const match = titleOfBullet(line)
    if (!match) return acc
    const depth = match[1].length / 4
    return { ...acc, [depth]: [...(acc[depth] || []), match[2]] }
  }, {})
  return Object.fromEntries(Object.entries(markers).map(([depth, values]) => [depth, majorityMarker(values)]))
}

function parseNode(line, start) {
  const heading = titleOfHeading(line)
  if (heading) return { kind: 'heading', depth: heading[1].length, title: heading[2].trim(), start, marker: null, indent: null }
  const bullet = titleOfBullet(line)
  if (!bullet) return null
  return { kind: 'bullet', depth: bullet[1].length / 4, title: bullet[3].trim(), start, marker: bullet[2], indent: bullet[1].length }
}

function endsAt(node, later) {
  if (later.kind === 'heading') return node.kind === 'bullet' || later.depth <= node.depth
  if (node.kind === 'heading') return later.indent === 0
  return later.indent <= node.indent
}

function childOf(node, candidate) {
  if (candidate.start <= node.start || candidate.start >= node.end) return false
  if (node.kind === 'heading') return candidate.kind === 'heading'
    ? candidate.depth === node.depth + 1
    : !candidate.precedingBullet
  return candidate.kind === 'bullet' && candidate.indent === node.indent + 4
}

export function parseSectionTree(lines) {
  const parsed = lines.map(parseNode).filter(Boolean)
  const nodes = parsed.map((node, index) => {
    const later = parsed.slice(index + 1).find((candidate) => endsAt(node, candidate))
    return { ...node, end: later ? later.start : lines.length }
  })
  const markers = detectMarkerByDepth(lines)
  return nodes.map((node) => {
    const child = nodes.find((candidate) => childOf(node, candidate))
    const fallbackDepth = node.kind === 'bullet' ? node.depth + 1 : 0
    const fallbackIndent = node.kind === 'bullet' ? node.indent + 4 : 0
    return {
      kind: node.kind,
      depth: node.depth,
      title: node.title,
      start: node.start,
      end: node.end,
      childIndent: child?.kind === 'bullet' ? child.indent : fallbackIndent,
      childMarker: child?.kind === 'bullet' ? child.marker : (markers[fallbackDepth] || '-'),
    }
  })
}

function matchingCategory(tree, category) {
  return tree.find((node) => node.title === category)
}

function matchingSubcategory(tree, category, subcategory) {
  return tree.find((node) => node.title === subcategory && node.start > category.start && node.end <= category.end)
}

export function locateSection(tree, { category, subcategory }) {
  const categoryNode = matchingCategory(tree, category)
  if (!categoryNode) return { tier: 'none', insertAt: null, childIndent: null, childMarker: null }
  const exact = matchingSubcategory(tree, categoryNode, subcategory)
  if (exact) return { tier: 'exact', insertAt: exact.end, childIndent: exact.childIndent, childMarker: exact.childMarker }
  return {
    tier: 'category',
    insertAt: categoryNode.end,
    childIndent: categoryNode.childIndent,
    childMarker: categoryNode.childMarker,
  }
}
