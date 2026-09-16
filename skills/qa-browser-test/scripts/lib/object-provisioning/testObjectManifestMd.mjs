// skills/qa-browser-test/scripts/lib/object-provisioning/testObjectManifestMd.mjs
// Pure render of a qbt-test-objects-manifest/v1 document as the operator-facing
// test_objects_manifest.md, and the fail-closed parse of its Decision column
// back into qbt-test-objects-decisions/v1. The .md is the ONLY artifact an
// operator edits by hand; every malformed edit throws
// TEST_OBJECTS_DECISION_INVALID naming the alias so Stage 4.5 blocks instead of
// guessing. No I/O here — S1.3 writes the .md, S1.4 reads it back.
import { KNOWN_DECISIONS, testObjectManifestDigest } from './testObjectManifest.mjs'

export const TEST_OBJECTS_DECISION_INVALID = 'TEST_OBJECTS_DECISION_INVALID'
const COLUMNS = Object.freeze(['Alias', 'Kind', 'Type', 'Access', 'Isolation', 'Scenarios', 'Current', 'Candidates', 'Decision', 'Note'])
const SCENARIO_ID_LIMIT = 8
const OID_TOKEN = /\boid=(\S+)/
const OID_HEX = /^[0-9a-fA-F]{32}$/
const FOLDER_TOKEN = /\bfolder=(.+?)(?=\s+\w+=|$)/

const decisionError = (message) => Object.assign(new Error(message), { code: TEST_OBJECTS_DECISION_INVALID })
const escapeCell = (text) => String(text ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
const unescapeCell = (text) => text.replace(/\\\|/g, '|').trim()
const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(unescapeCell)
const tableLine = (cells) => `| ${cells.map(escapeCell).join(' | ')} |`
const distinct = (values) => [...new Set(values)]

const scenariosCell = (row) => {
  const ids = distinct((row.bound_units ?? []).map((unit) => unit.source_scenario_id))
  const shown = ids.slice(0, SCENARIO_ID_LIMIT).join(', ')
  const tail = ids.length > SCENARIO_ID_LIMIT ? ', …' : ''
  const noun = ids.length === 1 && row.kind === 'clone' ? 'scenario' : 'scenarios'
  return `${ids.length} ${noun} (${row.mutating_scenario_count ?? 0} mutating)${ids.length ? `: ${shown}${tail}` : ''}`
}

const currentCell = (current) => (current
  ? `${current.status ?? 'unknown'} · ${current.object_id ?? 'no oid'} · ${current.folder_path ?? 'no folder'}`
  : '—')

const candidatesCell = (candidates) => (candidates?.length
  ? `${candidates.length}: ${candidates.map((c) => `${c.object_id ?? '?'} (${c.reuse_eligible ? 'eligible' : 'ineligible'})`).join(', ')}`
  : 'none')

/** Pure: one markdown table row for a manifest row; Decision is the literal token in backticks. */
export function renderRow(row) {
  return tableLine([
    row.alias, row.kind, row.object_type ?? '—', row.access, row.isolation, scenariosCell(row),
    currentCell(row.current), candidatesCell(row.candidates), `\`${row.decision}\``, '',
  ])
}

const renderWarnings = (warnings) => (warnings?.length
  ? warnings.map((w) => `- \`${w.code}\`${w.alias ? ` ${w.alias}` : ''}: ${w.detail ?? ''}`).join('\n')
  : '(none)')

const renderSummary = (summary) => ['rows', 'reuse_inventory', 'create_new', 'unresolved', 'mutating']
  .map((key) => `${key}: ${summary?.[key] ?? 0}`).join(' · ')

const DIVERSITY_COLUMNS = Object.freeze(['Base', 'Mutating scenarios', 'Clones minted', 'Shared readers', 'Forced shared'])

/** Pure: Fixture diversity summary + per-base counts between Warnings and the table. */
export function renderDiversitySection(diversity) {
  const cell = (base) => tableLine([
    base.alias, String((base.clone_count ?? 0) + (base.forced_shared_mutators ?? 0)),
    String(base.clone_count ?? 0), String(base.shared_reader_count ?? 0), String(base.forced_shared_mutators ?? 0),
  ])
  return [
    '## Fixture diversity', '',
    `${diversity?.clone_count ?? 0} clones minted · ${diversity?.mutating_scenario_count ?? 0} mutating scenarios`,
    '', tableLine(DIVERSITY_COLUMNS), `|${DIVERSITY_COLUMNS.map(() => '---').join('|')}|`,
    ...(diversity?.bases ?? []).map(cell),
  ].join('\n')
}

/** Pure: the operator-facing markdown for a qbt-test-objects-manifest/v1 document. */
export function renderTestObjectManifestMd(manifest) {
  return [
    `# Test object manifest — ${manifest.run_id ?? '(no run id)'}`,
    '',
    `- generated_at: ${manifest.generated_at ?? '(unknown)'}`,
    `- summary: ${renderSummary(manifest.summary)}`,
    `- objects_sha256: ${manifest.source?.objects_sha256 ?? 'null'}`,
    `- inventory_reuse_sha256: ${manifest.source?.inventory_reuse_sha256 ?? 'null'}`,
    `- scenarios_sha256: ${manifest.source?.scenarios_sha256 ?? 'null'}`,
    '',
    '## Warnings',
    '',
    renderWarnings(manifest.warnings),
    '',
    renderDiversitySection(manifest.diversity),
    '',
    '## Test objects',
    '',
    tableLine(COLUMNS),
    `|${COLUMNS.map(() => '---').join('|')}|`,
    ...(manifest.rows ?? []).map(renderRow),
    '',
    '## How to decide',
    '',
    `- Edit the Decision column to one of: ${KNOWN_DECISIONS.map((d) => `\`${d}\``).join(', ')}.`,
    '- `unresolved` blocks Stage 4.5 approval until it is changed; `--skip-confirm` does not bypass it.',
    '- Note syntax: `oid=<32hex> folder=<path>` — required for `operator_provided`, optional override for `reuse_inventory`.',
    '- Regenerating the manifest changes its digest and invalidates decisions made against the previous one.',
    '',
  ].join('\n')
}

const isSeparator = (cells) => cells.every((cell) => /^:?-+:?$/.test(cell))

const extractTable = (markdownText) => {
  const lines = markdownText.split('\n')
  const headerIndex = lines.findIndex((line) => line.trim().startsWith('|') && splitRow(line).join('|') === COLUMNS.join('|'))
  if (headerIndex < 0) return null
  const body = lines.slice(headerIndex + 1)
  const end = body.findIndex((line) => !line.trim().startsWith('|'))
  const rows = (end < 0 ? body : body.slice(0, end)).map(splitRow).filter((cells) => !isSeparator(cells))
  return { columns: Object.fromEntries(COLUMNS.map((name, index) => [name, index])), rows }
}

const parseNote = (alias, note) => {
  const oidMatch = note.match(OID_TOKEN)
  if (oidMatch && !OID_HEX.test(oidMatch[1])) throw decisionError(`${alias}: oid= must be a 32-hex object id, got '${oidMatch[1]}'`)
  const folderMatch = note.match(FOLDER_TOKEN)
  const free = note.replace(OID_TOKEN, '').replace(FOLDER_TOKEN, '').replace(/\s+/g, ' ').trim()
  return {
    ...(oidMatch ? { object_id: oidMatch[1] } : {}),
    ...(folderMatch ? { folder_path: folderMatch[1].trim() } : {}),
    ...(free ? { note: free } : {}),
  }
}

/** Pure: one table row → { alias, decision, object_id?, folder_path?, note? }; throws on an invalid edit. */
export function parseDecisionRow(cells, columns) {
  const alias = cells[columns.Alias] ?? ''
  const decision = (cells[columns.Decision] ?? '').replace(/`/g, '').trim()
  if (!KNOWN_DECISIONS.includes(decision)) {
    throw decisionError(`${alias}: decision '${decision}' is not one of ${KNOWN_DECISIONS.join(', ')}`)
  }
  const noted = parseNote(alias, cells[columns.Note] ?? '')
  if (decision === 'operator_provided' && !noted.object_id) {
    throw decisionError(`${alias}: operator_provided requires a Note of the form oid=<32hex> folder=<path>`)
  }
  return { alias, decision, ...noted }
}

const CLONE_DECISIONS = Object.freeze(['clone_from_inventory', 'create_new', 'operator_provided', 'unresolved'])
const BASE_DECISIONS = Object.freeze(['reuse_inventory', 'create_new', 'operator_provided', 'unresolved'])

/** Pure: clone rows reject reuse_inventory; base rows reject clone_from_inventory. */
export function validateDecisionForRow({ alias, decision, kind }) {
  const allowed = kind === 'clone' ? CLONE_DECISIONS : BASE_DECISIONS
  if (!allowed.includes(decision)) {
    throw decisionError(`${alias}: decision '${decision}' is not valid for kind '${kind}'`)
  }
}

const assertManifest = (manifest) => {
  if (manifest?.schema_version !== 1 || !Array.isArray(manifest.rows)) {
    throw decisionError('manifest is not a qbt-test-objects-manifest/v1 document (schema_version 1 with rows[])')
  }
}

const indexParsedRows = (parsedRows, knownAliases) => parsedRows.reduce((index, parsed) => {
  if (!knownAliases.has(parsed.alias)) throw decisionError(`${parsed.alias}: alias is not a row of the manifest`)
  if (index.has(parsed.alias)) throw decisionError(`${parsed.alias}: alias appears more than once in the table`)
  return new Map([...index, [parsed.alias, parsed]])
}, new Map())

/**
 * Pure: read the Decision (and Note) column of a rendered/edited manifest .md
 * into qbt-test-objects-decisions/v1 with exactly one entry per manifest row,
 * in manifest row order. Fails closed with TEST_OBJECTS_DECISION_INVALID.
 */
export function parseTestObjectDecisions(markdownText, manifest, { decidedAt } = {}) {
  assertManifest(manifest)
  const aliases = manifest.rows.map((row) => row.alias)
  const byAlias = new Map(manifest.rows.map((row) => [row.alias, row]))
  const table = extractTable(String(markdownText ?? ''))
  if (!table) throw decisionError(`test objects table not found; expected rows for ${aliases.join(', ')}`)
  const parsed = indexParsedRows(table.rows.map((cells) => parseDecisionRow(cells, table.columns)), new Set(aliases))
  const decisions = aliases.map((alias) => {
    if (!parsed.has(alias)) throw decisionError(`${alias}: manifest row is missing from the table`)
    const entry = parsed.get(alias)
    validateDecisionForRow({ alias, decision: entry.decision, kind: byAlias.get(alias)?.kind })
    return entry
  })
  return {
    schema_version: 1,
    manifest_sha256: testObjectManifestDigest(manifest),
    decided_by: 'operator',
    decided_at: decidedAt ?? null,
    decisions,
  }
}

/** Pure: true when any alias's decision differs from the manifest row's decision. */
export function decisionsDifferFromDefaults(decisions, manifest) {
  const defaults = new Map((manifest?.rows ?? []).map((row) => [row.alias, row.decision]))
  return (decisions?.decisions ?? []).some((entry) => defaults.get(entry.alias) !== entry.decision)
}
