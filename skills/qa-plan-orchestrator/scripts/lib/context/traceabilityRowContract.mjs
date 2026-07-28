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
// The SHA alternative requires at least one digit, so an ordinary English word
// that happens to be spelled from [a-f] ("defaced") is not read as a change id.
const CHANGE_ID_TOKEN_RE = /PR[-#\s]?\d+|#\d+|\b(?=[0-9a-f]{7,40}\b)[0-9a-f]*\d[0-9a-f]*\b/gi

export function splitChangeIdTokens(cell) {
  return String(cell ?? '').match(CHANGE_ID_TOKEN_RE) ?? []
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
    .map((cell) => ({ cell, tokens: splitChangeIdTokens(cell) }))
    .filter(({ tokens }) => tokens.length > 1)
    .map(({ cell, tokens }) => `GitHub traceability row carries ${tokens.length} change ids in one \`change_id\` cell (\`${cell}\` -> ${tokens.join(', ')}). A row must carry exactly one change id, written exactly as it appears in GitHub — split this into ${tokens.length} rows, one per change, or both ids stay unresolvable against the frozen evidence inventory.`)
  return { failures }
}
