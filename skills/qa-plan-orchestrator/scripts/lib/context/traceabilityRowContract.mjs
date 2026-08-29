// Pure contract for the phase-1 GitHub traceability table's row shape.
//
// BCIN-8194 backtest fix 1. The phase-1 contract says "one row per matched
// change" with `change_id` written "exactly as it appears in GitHub". The
// backtest's artifact held a single cell reading `PR-16224 + PR-16279`, which
// satisfies neither: `parseTraceabilityChangeIds` reads the whole cell as ONE
// id, so both real ids went missing from the frozen evidence inventory. The
// spine cited `PR-16224` legitimately, the fixture-feasibility gate could not
// resolve it, and phase 5a failed THREE PHASES LATER naming the spine value
// rather than the traceability row. This module is the check that fires at
// phase 1 instead, where the cause is still on screen.
//
// `parseFirstTableCells` lives here (rather than in postValidate/phase3RiskGate.mjs,
// its previous home) so the phase-1 validator and the phase-3 risk gate read
// the same column with the same parser instead of two drifting copies.

const TABLE_ROW_RE = /^\|(.+)\|\s*$/
const SEPARATOR_CELL_RE = /^:?-{3,}:?$/

export const TRACEABILITY_COLUMNS = Object.freeze([
  'change_id',
  'source',
  'state',
  'component',
  'changed_condition',
  'shared_consumers',
  'state_transition',
  'boundary',
  'surfaces',
  'regression_oracle',
])

const CHANGE_SOURCES = new Set(['pull_request', 'commit'])
const RISK_SHAPE_COLUMNS = ['changed_condition', 'shared_consumers', 'state_transition', 'boundary', 'surfaces']
const PLACEHOLDERS = new Set(['', '—', '-', 'n/a', 'na', 'none', 'null'])

const tableCells = (line) => line.match(TABLE_ROW_RE)?.[1].split('|').map((cell) => cell.trim()) ?? null
const meaningful = (value) => !PLACEHOLDERS.has(String(value ?? '').trim().toLowerCase())

export function exactTraceabilityTable(text) {
  const rows = String(text ?? '').split('\n').map(tableCells).filter(Boolean)
  const headerIndex = rows.findIndex((cells) => cells.includes('change_id'))
  if (headerIndex < 0) return null
  const header = rows[headerIndex]
  const data = rows.slice(headerIndex + 1).filter((cells) => !cells.every((cell) => SEPARATOR_CELL_RE.test(cell)))
  return { header, rows: data }
}

const sameColumns = (actual) => actual.length === TRACEABILITY_COLUMNS.length
  && actual.every((name, index) => name === TRACEABILITY_COLUMNS[index])

/** Pure: the exact phase-1 risk table contract, enforced before later phases can consume it. */
export function validateTraceabilityTableContract(text) {
  const table = exactTraceabilityTable(text)
  if (!table) return { failures: [] }
  if (!sameColumns(table.header)) {
    return { failures: [`GitHub traceability table must use the exact columns in this order: ${TRACEABILITY_COLUMNS.join(' | ')}. Found: ${table.header.join(' | ') || '(empty)'}.`] }
  }
  if (table.rows.length === 0) return { failures: [] }

  const failures = []
  table.rows.forEach((cells, index) => {
    const row = Object.fromEntries(TRACEABILITY_COLUMNS.map((name, column) => [name, cells[column] ?? '']))
    const id = row.change_id || `row ${index + 1}`
    if (cells.length !== TRACEABILITY_COLUMNS.length) {
      failures.push(`GitHub traceability row \`${id}\` has ${cells.length} cells; expected exactly ${TRACEABILITY_COLUMNS.length}.`)
    }
    if (!CHANGE_SOURCES.has(row.source)) {
      failures.push(`GitHub traceability row \`${id}\` carries source \`${row.source || '(empty)'}\`; source must be pull_request or commit.`)
    }
    if (!meaningful(row.regression_oracle)) {
      failures.push(`GitHub traceability row \`${id}\` needs a concrete regression_oracle; a blank or placeholder cannot tell QA what observable would catch the regression.`)
    }
    if (String(row.state).toLowerCase() === 'merged' && !RISK_SHAPE_COLUMNS.some((name) => meaningful(row[name]))) {
      failures.push(`GitHub traceability row \`${id}\` is merged but has no diff-grounded risk shape. Populate at least one of ${RISK_SHAPE_COLUMNS.join(', ')} from the change itself.`)
    }
  })
  return { failures }
}

// Pure: first-cell values of a Markdown table, skipping header + separator rows.
export function parseFirstTableCells(text, headerCell) {
  const cells = []
  for (const line of String(text || '').split('\n')) {
    const match = line.match(TABLE_ROW_RE)
    if (!match) continue
    const first = match[1].split('|')[0].trim()
    if (!first || first === headerCell || SEPARATOR_CELL_RE.test(first) || first === '—') continue
    cells.push(first)
  }
  return cells
}

// Pure: every change-id token in one cell. Three shapes, tried in this order so
// a PR reference is consumed whole rather than half-matched as a bare SHA:
//   PR-1234 / PR#1234 / PR 1234   — pull request
//   #1234                          — bare PR reference
//   a1b2c3d..                      — commit SHA, short or full
//
// Adversarial review (A3): the SHA alternative requires at least one hex LETTER
// rather than merely one digit. `PR-16224 merged 20260714` and `(build 20260714.1)`
// are real artifact spellings, and an all-digit run read as a SHA rejected both —
// halting a healthy run at phase 1, which costs more than the miss it prevents.
// The price is an all-numeric short SHA (~4% of 7-char SHAs) going unseen here;
// that is a missed detection, not a false halt, and the phase-5a gate still catches it.
// Requiring a letter also keeps an English word spelled from [a-f] ("defaced")
// out, which is why the digit requirement existed in the first place.
const CHANGE_ID_TOKEN_RE = /PR[-#\s]?\d+|#\d+|\b(?=[0-9a-f]{7,40}\b)[0-9a-f]*[a-f][0-9a-f]*\b/gi

export function splitChangeIdTokens(cell) {
  return String(cell ?? '').match(CHANGE_ID_TOKEN_RE) ?? []
}

// Pure: normalize a token for identity comparison — `PR-16224`, `PR 16224` and
// `pr#16224` are the same pull request.
function normalizeToken(token) {
  const pr = String(token).match(/^PR[-#\s]?(\d+)$/i) ?? String(token).match(/^#(\d+)$/)
  return pr ? `pr-${pr[1]}` : String(token).toLowerCase()
}

// Pure: collapse tokens that name the SAME change. Two rules, both from the
// adversarial review:
//   * an id repeated in the cell (`PR-16224, backport PR-16224`) is one change;
//   * a short SHA and the full SHA it prefixes (GitHub renders links as
//     `[a1b2c3d](…/commit/a1b2c3d4e5…)`) are one commit.
export function distinctChangeIds(tokens) {
  const normalized = [...new Set(tokens.map(normalizeToken))]
  const shas = normalized.filter((t) => /^[0-9a-f]{7,40}$/.test(t))
  return normalized.filter((token) => !shas.some((other) => other !== token && other.startsWith(token)))
}

// A URL carries path segments and a repeated SHA that are not separate changes.
const URL_RE = /https?:\/\/\S+/gi
// The separators an author actually uses to join two ids in one cell.
const SEGMENT_SPLIT_RE = /\s*(?:\+|,|;|&|\||\/|\sand\s)\s*/i
// Pre-landing review (P1, false negative): a second id is often written bare —
// `PR-16224 + 16279`. Recognised ONLY as a whole segment, never mid-text, so a
// trailing date (`PR-16224 merged 20260714`, no separator) stays one id.
const BARE_NUMERIC_ID_RE = /^\(?#?(\d{2,})\)?$/

function segmentChangeIds(segment) {
  const tokens = splitChangeIdTokens(segment)
  if (tokens.length > 0) return tokens
  const bare = segment.trim().match(BARE_NUMERIC_ID_RE)
  return bare ? [`#${bare[1]}`] : []
}

// Pure: the distinct changes one `change_id` cell names.
export function changeIdsInCell(cell) {
  const segments = String(cell ?? '').replace(URL_RE, ' ').split(SEGMENT_SPLIT_RE)
  return distinctChangeIds(segments.flatMap(segmentChangeIds))
}

export function parseTraceabilityChangeIds(text) {
  return parseFirstTableCells(text, 'change_id')
}

// A `change_id` cell naming more than one change is rejected: it is one row
// standing in for two, and every id in it is unresolvable downstream. An
// empty artifact, a header-only artifact, and a `—` placeholder are all silent
// — this rule is about combined ids, not about missing ones.
export function validateTraceabilityChangeIdCells(text) {
  const failures = parseTraceabilityChangeIds(text)
    .map((cell) => ({ cell, ids: changeIdsInCell(cell) }))
    .filter(({ ids }) => ids.length > 1)
    .map(({ cell, ids }) => `GitHub traceability row carries ${ids.length} change ids in one \`change_id\` cell (\`${cell}\` -> ${ids.join(', ')}). A row must carry exactly one change id, written exactly as it appears in GitHub — give each change its own row, or none of these ids resolves against the frozen evidence inventory (the whole cell is read as a single literal id).`)
  return { failures }
}
