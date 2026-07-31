// Pure pre-dispatch enforcement of the phase-4c merge licence. Similar titles are only
// candidates when they share a subcategory, surface, and executable shape modulo the value
// named by their common Iterates dimension.

function metadataValue(block, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = String(block || '').match(new RegExp(`^\\s*[-*]\\s*${escaped}:\\s*(.+)$`, 'im'))
  return match ? match[1].trim() : ''
}

function iteratedValues(entry) {
  const value = metadataValue(entry?.block, 'Iterates')
  const [dimension = '', rawValues = ''] = value.split(/\s*=\s*/, 2)
  return {
    dimension: dimension.trim().toLowerCase(),
    values: rawValues.split(';').map((item) => item.trim().toLowerCase()).filter(Boolean),
  }
}

function replaceValues(text, values) {
  return values.reduce((normalized, value) => {
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return normalized.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '<iterated-value>')
  }, text)
}

function executableShape(entry) {
  const iteration = iteratedValues(entry)
  const lines = String(entry?.block || '').split('\n').slice(1)
    .filter((line) => !/^\s*[-*]\s*(Applies to|Iterates):/i.test(line))
  return replaceValues(lines.join('\n').toLowerCase(), iteration.values)
    .replace(/\s+/g, ' ')
    .trim()
}

function sameMergeLicence(left, right) {
  const leftIteration = iteratedValues(left)
  const rightIteration = iteratedValues(right)
  if (!leftIteration.dimension || leftIteration.dimension !== rightIteration.dimension) return false
  if ((left?.ancestors || []).join(' > ') !== (right?.ancestors || []).join(' > ')) return false
  if (metadataValue(left?.block, 'Applies to') !== metadataValue(right?.block, 'Applies to')) return false
  return executableShape(left) === executableShape(right)
}

export function filterCompressEligiblePairs(pairs = [], scenarios = []) {
  const byTitle = new Map(scenarios.map((scenario) => [scenario.title, scenario]))
  return pairs.filter(({ a, b }) => {
    const left = byTitle.get(a)
    const right = byTitle.get(b)
    return Boolean(left && right && sameMergeLicence(left, right))
  })
}
