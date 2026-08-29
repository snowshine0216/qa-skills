// PURE: parse Coverage Draft `* <P#>` leaves for Change-impact scoring.
const TITLE_RE = /^\s+\* <P[0-3]> (.+?)\s*$/
const OOS_REASONS = Object.freeze([
  'not-this-feature', 'unsupported-execution-unit', 'operator-override',
])
const OOS_LAYER = 'Out of Scope / Assumptions'

function layerAt(lines, index) {
  for (let cursor = index; cursor >= 0; cursor -= 1) {
    if (/^- [^\s]/.test(lines[cursor])) return lines[cursor].slice(2).trim()
  }
  return ''
}

function bodyLinesAfter(lines, index) {
  const collected = []
  for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
    const line = lines[cursor]
    if (TITLE_RE.test(line) || /^## /.test(line) || /^- [^\s]/.test(line)) break
    collected.push(line)
  }
  return collected
}

function firstDash(bodyLines, skip) {
  return bodyLines.find((line) => {
    const text = line.trim()
    if (!text.startsWith('- ')) return false
    return !skip.some((prefix) => text.startsWith(prefix))
  }) ?? ''
}

export function parsePlanScenarios(planText) {
  const lines = String(planText ?? '').split('\n')
  return lines.flatMap((line, index) => {
    const match = line.match(TITLE_RE)
    if (!match) return []
    const bodyLines = bodyLinesAfter(lines, index)
    const body = bodyLines.join('\n')
    const appliesTo = (body.match(/Applies to:\s*(.+)/) || [])[1]?.trim() ?? ''
    const oosReason = OOS_REASONS.find((reason) => body.includes(reason)) ?? ''
    const actionLine = firstDash(bodyLines, ['- Applies to:', '- Iterates:', ...OOS_REASONS.map((reason) => `- ${reason}`)])
    const action = actionLine.trim().replace(/^- /, '')
    const expected = bodyLines
      .slice(bodyLines.indexOf(actionLine) + 1)
      .filter((row) => row.trim().startsWith('- '))
      .map((row) => row.trim().replace(/^- /, ''))
      .join('\n')
    return [{
      title: match[1],
      layer: layerAt(lines, index),
      appliesTo,
      action,
      expected,
      body,
      oosReason,
      oos: layerAt(lines, index) === OOS_LAYER,
    }]
  })
}

export { OOS_LAYER, OOS_REASONS }
