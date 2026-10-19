// Pure shared access grammar: whole tokens plus explicit per-line context.
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const before = '(?:^|[\\s`"\'(:=])'
const after = '(?=$|[\\s`"\']|[;,.!?:)](?=\\s|$))'

function tokenMatches(text, value) {
  if (!value) return []
  const pattern = new RegExp(`(${before})${escapeRegex(value)}${after}`, 'g')
  return [...text.matchAll(pattern)].map((match) => ({ start: match.index + match[1].length, end: match.index + match[0].length }))
}

export function hasDeclaredToken(text, value) {
  return tokenMatches(text, value).length > 0
}

// The literal access renderer adds exactly one padding space per cell edge.
function literalPasswordCell(value) {
  return value?.startsWith(' ') && value.endsWith(' ') ? value.slice(1, -1) : value?.trim()
}

export function accessRows(accessHeader) {
  const rows = String(accessHeader).split('\n').filter((line) => line.trim().startsWith('|'))
  const columns = rows.find((line) => /\|\s*Lane\s*\|/.test(line) && /\|\s*Password\s*\|/.test(line))
  if (!columns) return []
  const names = columns.split('|').map((cell) => cell.trim())
  const cell = (line, name) => line.split('|')[names.indexOf(name)]?.trim().replace(/^`(.*)`$/, '$1')
  return rows.filter((line) => /^\|\s*[1-5]\s*\|/.test(line)).map((line) => ({
    laneId: Number(cell(line, 'Lane')),
    url: cell(line, 'Library URL'), user: cell(line, 'User'), password: literalPasswordCell(line.split('|')[names.indexOf('Password')]),
  })).filter((row) => row.password)
}

export function credentialOccurrences(line, rows) {
  return rows.flatMap(({ url, user, password }) => {
    const accessLine = [url, user].some((value) => hasDeclaredToken(line, value))
    return tokenMatches(line, password).filter(({ start, end }) => {
      const quote = line[start - 1]
      const quoted = ['`', '"', "'"].includes(quote) && line[end] === quote
      const labelled = /\bpassword\s*[:=]?\s*[`"']?$/i.test(line.slice(0, start))
      return accessLine || quoted || labelled
    })
  })
}

export function hasCredentialOccurrence(text, row) {
  return text.split('\n').some((line) => credentialOccurrences(line, [row]).length > 0)
}

// Pure projection uses value matching, independently of access-validation grammar.
// References are atomic: neither new replacements nor existing references recurse.
export function lanePasswordReference(laneId) {
  return '${QA_LANE_' + laneId + '_PASS}'
}

export function maskCredentialProse(text, rows) {
  const entries = rows.map((row, index) => ({ ...row, laneId: row.laneId ?? index + 1 }))
    .filter((row) => row.password)
    .sort((a, b) => b.password.length - a.password.length || a.laneId - b.laneId)
  if (!entries.length) return text
  const references = new Map(entries.map((row) => [row.password, lanePasswordReference(row.laneId)]).reverse())
  const pattern = new RegExp('\\$\\{QA_LANE_[1-5]_PASS\\}|' + entries.map((row) => escapeRegex(row.password)).join('|'), 'g')
  return text.replace(pattern, (token) => /^\$\{QA_LANE_[1-5]_PASS\}$/.test(token) ? token : references.get(token))
}
