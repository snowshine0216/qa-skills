// PURE: consume ### E2e-coverage suggestions. Stricter than QPO parse.
import { semanticIdFor } from '../../../../qa-plan-orchestrator/scripts/lib/risk/semanticId.mjs'
import { splitTableCells } from '../../../../qa-plan-orchestrator/scripts/lib/qaPlanGrammar/qaPlanTableGrammar.mjs'
import { escapeRegex } from '../../../../qa-plan-orchestrator/scripts/lib/qaPlanGrammar/regexEscape.mjs'
import {
  AUTOMATION_HEADING,
  E2E_COLUMNS,
  E2E_HEADING,
  EMPTY_E2E_SENTENCE,
} from '../../../../qa-plan-orchestrator/scripts/lib/automationSuggestions/renderAutomationSuggestions.mjs'

export const E2E_MISSING_HEADING =
  '## Automation suggestions / ### E2e-coverage suggestions is missing from qa_plan_final.md'
export const E2E_UNPARSEABLE = '### E2e-coverage suggestions is unparseable'
export const E2E_ZERO_LIBRARY =
  '0 Library-authorable E2e-coverage suggestions; skip reasons live on qa_plan_final.md ### E2e-coverage suggestions'
export const E2E_EXTRACT_MISSING = 'E2e-coverage suggestions extract is missing'
const WILL_AUTHOR = '—'

const fail = (missing) => ({ ok: false, missing: [missing], extract: null })

function headingBody(text, heading, nextPattern) {
  const match = String(text ?? '').match(new RegExp(`^${escapeRegex(heading)}\\s*$`, 'm'))
  if (!match) return null
  const rest = String(text).slice(match.index + match[0].length)
  const next = rest.search(nextPattern)
  return next >= 0 ? rest.slice(0, next) : rest
}

function pipeCells(line) {
  if (!line.startsWith('|')) return null
  return splitTableCells(line.replace(/^\|/, '').replace(/(?<!\\)\|$/, ''))
}

function isSeparator(cells) {
  return cells.length === E2E_COLUMNS.length && cells.every((cell) => /^:?-{3,}:?$/.test(cell))
}

function sameHeader(cells) {
  return cells.length === E2E_COLUMNS.length && cells.every((name, index) => name === E2E_COLUMNS[index])
}

function namedRow(cells) {
  return Object.fromEntries(E2E_COLUMNS.map((name, index) => [name, String(cells[index] ?? '').trim()]))
}

function parseTable(lines) {
  if (lines.length < 3) return null
  const header = pipeCells(lines[0])
  const separator = pipeCells(lines[1])
  if (!header || !separator || !sameHeader(header) || !isSeparator(separator)) return null
  const rows = []
  for (const line of lines.slice(2)) {
    const cells = pipeCells(line)
    if (!cells || isSeparator(cells) || cells.length !== E2E_COLUMNS.length) return null
    rows.push(namedRow(cells))
  }
  return rows
}

function parseE2eBody(body) {
  if (body === null) return { status: 'missing' }
  const lines = String(body).split('\n').map((line) => line.trim()).filter(Boolean)
  if (lines.length === 1 && lines[0] === EMPTY_E2E_SENTENCE) return { status: 'empty', rows: [] }
  const rows = parseTable(lines)
  if (!rows) return { status: 'unparseable' }
  return { status: 'table', rows }
}

function classify(rows) {
  const library = []
  const skips = []
  const libraryKeys = new Set()
  const skipKeys = new Set()
  for (const row of rows) {
    if (!row.skip) return null
    if (row.skip === WILL_AUTHOR) {
      if (!row.change_id || !row.surface || !row.transition) return null
      const key = [row.surface, row.mode, row.transition, row.oracle, row.sentinel].join('\0')
      if (libraryKeys.has(key)) return null
      libraryKeys.add(key)
      library.push(row)
      continue
    }
    if (!row.change_id || !row.surface) return null
    const key = `${row.change_id}\0${row.surface}`
    if (skipKeys.has(key)) return null
    skipKeys.add(key)
    skips.push(row)
  }
  return { library, skips }
}

export function freezePurpose(row) {
  return `${row.surface} [${row.mode}]: ${row.transition}. Oracle: ${row.oracle}. Sentinel: ${row.sentinel}.`
}

export function freezeObjects(row) {
  return row.fixture_role === WILL_AUTHOR ? [] : [row.fixture_role]
}

function freezeExtract(library, skips) {
  return {
    selected_cases: library.map((row) => ({
      purpose: freezePurpose(row),
      objects: freezeObjects(row),
    })),
    skips: skips.map((row) => ({
      change_id: row.change_id,
      surface: row.surface,
      reason: row.skip,
    })),
  }
}

export function consumeE2eSuggestions(planText) {
  const parent = headingBody(planText, AUTOMATION_HEADING, /\n##\s+/)
  if (parent === null) return fail(E2E_MISSING_HEADING)
  const parsed = parseE2eBody(headingBody(parent, E2E_HEADING, /\n###\s+/))
  if (parsed.status === 'missing') return fail(E2E_MISSING_HEADING)
  if (parsed.status === 'unparseable') return fail(E2E_UNPARSEABLE)
  if (parsed.status === 'empty') return fail(E2E_ZERO_LIBRARY)
  const classified = classify(parsed.rows)
  if (!classified) return fail(E2E_UNPARSEABLE)
  if (classified.library.length === 0) return fail(E2E_ZERO_LIBRARY)
  return {
    ok: true,
    missing: [],
    extract: freezeExtract(classified.library, classified.skips),
  }
}

function sameObjects(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false
  return left.every((item, index) => item === right[index])
}

export function matchSelectedCases(extract, selectedCases) {
  const expected = extract?.selected_cases
  if (!Array.isArray(expected)) return { ok: false, errors: [E2E_EXTRACT_MISSING] }
  const actual = Array.isArray(selectedCases) ? selectedCases : []
  if (actual.length !== expected.length) {
    return {
      ok: false,
      errors: [`selected_cases length ${actual.length} does not match extract length ${expected.length}`],
    }
  }
  const errors = []
  for (let index = 0; index < expected.length; index += 1) {
    if (actual[index]?.purpose !== expected[index].purpose) {
      errors.push(`selected_cases[${index}].purpose does not match extract`)
    }
    if (!sameObjects(actual[index]?.objects, expected[index].objects)) {
      errors.push(`selected_cases[${index}].objects does not match extract`)
    }
  }
  return errors.length === 0 ? { ok: true, errors: [] } : { ok: false, errors }
}

const PURPOSE_TARGET_RE = /^(.+?) \[([^\]]+)\]:/

function targetFromFrozenPurpose(purpose) {
  const match = String(purpose ?? '').match(PURPOSE_TARGET_RE)
  if (!match) return []
  return [{ surface: match[1], mode: match[2] }]
}

function e2eRowToRequirement(row) {
  const purpose = String(row?.purpose ?? '')
  return {
    id: semanticIdFor('req', { purpose }),
    source_kind: 'e2e_table',
    title: purpose,
    priority: 'P2',
    targets: targetFromFrozenPurpose(purpose),
    steps: [],
  }
}

export function adaptE2eExtractToRequirements(extract) {
  const cases = extract?.selected_cases
  if (!Array.isArray(cases) || cases.length === 0) {
    return { ok: false, errors: [E2E_EXTRACT_MISSING], requirements: [] }
  }
  return {
    ok: true,
    errors: [],
    requirements: cases.map(e2eRowToRequirement),
  }
}
