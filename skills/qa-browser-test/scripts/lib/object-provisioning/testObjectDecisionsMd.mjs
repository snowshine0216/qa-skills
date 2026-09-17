// Pure parse of the Decision (and Note) column of test_objects_manifest.md
// into qbt-test-objects-decisions/v1. Alias/Decision/Note are required;
// Scope is optional and never read back into a decision (CI-5).
import { KNOWN_DECISIONS, testObjectManifestDigest } from './testObjectManifest.mjs'

export const TEST_OBJECTS_DECISION_INVALID = 'TEST_OBJECTS_DECISION_INVALID'
const REQUIRED_COLUMNS = Object.freeze(['Alias', 'Decision', 'Note'])
const OID_TOKEN = /\boid=(\S+)/
const OID_HEX = /^[0-9a-fA-F]{32}$/
const FOLDER_TOKEN = /\bfolder=(.+?)(?=\s+\w+=|$)/
const CLONE_DECISIONS = Object.freeze(['clone_from_inventory', 'create_new', 'operator_provided', 'unresolved'])
const BASE_DECISIONS = Object.freeze(['reuse_inventory', 'create_new', 'operator_provided', 'unresolved'])

const decisionError = (message) => Object.assign(new Error(message), { code: TEST_OBJECTS_DECISION_INVALID })
const unescapeCell = (text) => text.replace(/\\\|/g, '|').trim()
const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(unescapeCell)
const isSeparator = (cells) => cells.every((cell) => /^:?-+:?$/.test(cell))

function columnsFromHeader(cells) {
  if (!REQUIRED_COLUMNS.every((name) => cells.includes(name))) return null
  return Object.fromEntries(cells.map((name, index) => [name, index]))
}

const extractTable = (markdownText) => {
  const lines = String(markdownText ?? '').split('\n')
  const headerIndex = lines.findIndex((line) => line.trim().startsWith('|') && columnsFromHeader(splitRow(line)))
  if (headerIndex < 0) return null
  const columns = columnsFromHeader(splitRow(lines[headerIndex]))
  const body = lines.slice(headerIndex + 1)
  const end = body.findIndex((line) => !line.trim().startsWith('|'))
  const rows = (end < 0 ? body : body.slice(0, end)).map(splitRow).filter((cells) => !isSeparator(cells))
  return { columns, rows }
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

function validateDecisionMetadata(entry) {
  const hasObjectId = Object.hasOwn(entry ?? {}, 'object_id')
  if (hasObjectId && (typeof entry.object_id !== 'string' || !OID_HEX.test(entry.object_id))) {
    throw decisionError(`${entry?.alias ?? '(no alias)'}: object_id must be a 32-hex object id`)
  }
  if (entry?.decision === 'operator_provided' && !hasObjectId) {
    throw decisionError(`${entry?.alias ?? '(no alias)'}: operator_provided requires a Note of the form oid=<32hex> folder=<path>`)
  }
}

/** Pure: one table row → { alias, decision, object_id?, folder_path?, note? }. */
export function parseDecisionRow(cells, columns) {
  const alias = cells[columns.Alias] ?? ''
  const decision = (cells[columns.Decision] ?? '').replace(/`/g, '').trim()
  if (!KNOWN_DECISIONS.includes(decision)) {
    throw decisionError(`${alias}: decision '${decision}' is not one of ${KNOWN_DECISIONS.join(', ')}`)
  }
  const noted = parseNote(alias, cells[columns.Note] ?? '')
  const parsed = { alias, decision, ...noted }
  validateDecisionMetadata(parsed)
  return parsed
}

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
  const alias = parsed?.alias ?? '(no alias)'
  if (!knownAliases.has(alias)) throw decisionError(`${alias}: alias is not a row of the manifest`)
  if (index.has(alias)) throw decisionError(`${alias}: alias appears more than once in the table`)
  return new Map([...index, [alias, parsed]])
}, new Map())

/** Pure: validate decision rows and require either every or a scoped set of manifest rows. */
export function validateTestObjectDecisionRows(decisions, manifest, { requiredAliases = null } = {}) {
  assertManifest(manifest)
  const aliases = manifest.rows.map((row) => row.alias)
  const byAlias = new Map(manifest.rows.map((row) => [row.alias, row]))
  const parsed = indexParsedRows(decisions?.decisions ?? [], new Set(aliases))
  const required = requiredAliases == null ? aliases : requiredAliases
  for (const alias of required) {
    if (!byAlias.has(alias)) throw decisionError(`${alias}: alias is not a row of the manifest`)
    if (!parsed.has(alias)) throw decisionError(`${alias}: manifest row is missing from the table`)
  }
  return aliases.filter((alias) => parsed.has(alias)).map((alias) => {
    const entry = parsed.get(alias)
    validateDecisionMetadata(entry)
    validateDecisionForRow({ alias, decision: entry.decision, kind: byAlias.get(alias)?.kind })
    return entry
  })
}

/**
 * Pure: read Decision and Note into qbt-test-objects-decisions/v1. Fails closed
 * with TEST_OBJECTS_DECISION_INVALID. Scope is ignored when present.
 */
export function parseTestObjectDecisions(markdownText, manifest, { decidedAt } = {}) {
  assertManifest(manifest)
  const aliases = manifest.rows.map((row) => row.alias)
  const table = extractTable(markdownText)
  if (!table) throw decisionError(`test objects table not found; expected rows for ${aliases.join(', ')}`)
  const decisions = validateTestObjectDecisionRows({
    decisions: table.rows.map((cells) => parseDecisionRow(cells, table.columns)),
  }, manifest)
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
