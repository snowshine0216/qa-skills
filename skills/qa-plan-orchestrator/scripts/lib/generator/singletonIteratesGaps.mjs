// PURE: line-scan simplified-plan drafts for one-value Iterates: stamps.
const ITERATES_LINE_RE = /^\s*[-*]\s*Iterates:\s*(.+?)\s*=\s*(.+)$/

function valuesOf(rhs) {
  return rhs.split(';').map((value) => value.trim()).filter((value) => value.length > 0)
}

function uniqueFirstSeen(values) {
  return values.filter((value, index) => values.indexOf(value) === index)
}

function gapForMatch(dimension, rhs) {
  const values = uniqueFirstSeen(valuesOf(rhs))
  if (values.length >= 2) return []
  return [`singleton Iterates: ${dimension} = ${values[0] ?? ''}`]
}

export function singletonIteratesGaps(text) {
  return String(text ?? '').split('\n').flatMap((line) => {
    const match = line.match(ITERATES_LINE_RE)
    if (!match) return []
    return gapForMatch(match[1].trim(), match[2])
  })
}
