// PURE: the full set of Jira keys a GitHub change search must cover, read out
// of the phase-1 Jira artifact rather than out of the agent's memory.
//
// BCIN-8194's real implementation was keyed to child STORIES — BCIN-7815,
// BCIN-9107, BCDA-10608, BCDS-3814 — not to defects. The old prompt asked for
// the feature key plus "any linked child-DEFECT keys", so the 2026-07-28 pilot
// found the real change set only because the agent expanded to the child keys
// on its own initiative and said so in its output. Correct behaviour by luck is
// not a contract, and the next run has no reason to get lucky again.
//
// Why parse the artifact instead of listing the keys in the prompt: the prompt
// is built before the search runs but AFTER the Jira leg wrote its artifact, so
// the artifact is the only place the true key set exists at prompt time. It is
// also auditable — a key in the rendered prompt can be traced to the table row
// it came from.
//
// The scan is deliberately NOT a bare regex over the document. `TC-4`,
// `AC-2` and `11.6.0800.00197` all match a naive key pattern, and a prompt that
// tells an agent to search GitHub for "TC-4" spends a search on noise and
// invites a false traceability row. Keys are read from the `key` COLUMN of a
// markdown table, which is a structure the artifact contract mandates.

// A Jira project key: two or more uppercase alphanumerics starting with a
// letter, a hyphen, then digits. Two-letter minimum is what excludes `AC1`-style
// ids without excluding real short projects like `DE-1234`.
const KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}-\d+$/

const ABSENT_CELLS = new Set(['', '_none_', '—', '-', 'n/a', 'none'])

const splitRow = (line) => line
  .replace(/^\s*\|/, '')
  .replace(/\|\s*$/, '')
  .split('|')
  .map((cell) => cell.trim())

const isRuleRow = (cells) => cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell))

// Table rows arrive as a flat line list; a table is a header row, a rule row,
// then body rows. Anything else in between ends the table.
function* tables(markdown) {
  const lines = String(markdown || '').split('\n')
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].includes('|')) continue
    const header = splitRow(lines[i])
    if (i + 1 >= lines.length || !isRuleRow(splitRow(lines[i + 1]))) continue
    const body = []
    let j = i + 2
    for (; j < lines.length && lines[j].includes('|'); j += 1) body.push(splitRow(lines[j]))
    yield { header, body }
    i = j - 1
  }
}

const keyColumnIndex = (header) => header.findIndex((cell) => cell.toLowerCase() === 'key')

export function parseStructuredKeyRows(markdown) {
  const rows = []
  for (const { header, body } of tables(markdown)) {
    const normalizedHeader = header.map((cell) => cell.toLowerCase())
    const at = keyColumnIndex(header)
    if (at === -1) continue
    for (const cells of body) {
      const key = (cells[at] ?? '').replace(/`/g, '').trim()
      if (!KEY_PATTERN.test(key)) continue
      rows.push(Object.fromEntries(normalizedHeader.map((name, index) => [name, cells[index] ?? ''])))
    }
  }
  return rows
}

/**
 * Pure: every Jira key named in a `key` column of `markdown`, in document
 * order, deduplicated, with `featureId` first when supplied.
 *
 * Returns `[featureId]` (or `[]`) when the artifact has no key table — an empty
 * result is honest, and is what makes the caller's fallback visible in the
 * rendered prompt instead of silently narrowing the search.
 */
export function extractLinkedKeys(markdown, featureId = '') {
  const feature = String(featureId || '').trim()
  const found = parseStructuredKeyRows(markdown)
    .map(({ key }) => key)
    .filter((key) => !ABSENT_CELLS.has(key.toLowerCase()))
  const ordered = [...(feature ? [feature] : []), ...found]
  return [...new Set(ordered)]
}

/** Pure: the search clause's key list, rendered for a prompt. */
export function renderKeySearchList(keys) {
  return keys.length === 0 ? '(none resolved)' : keys.map((key) => `"${key}"`).join(', ')
}
