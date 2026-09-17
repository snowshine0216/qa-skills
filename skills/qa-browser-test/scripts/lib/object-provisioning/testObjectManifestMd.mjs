// skills/qa-browser-test/scripts/lib/object-provisioning/testObjectManifestMd.mjs
// Pure render of a qbt-test-objects-manifest/v1 document as the operator-facing
// test_objects_manifest.md. Decision-column parse lives in
// testObjectDecisionsMd.mjs and is re-exported so callers keep this import.
import { KNOWN_DECISIONS } from './testObjectManifest.mjs'

export {
  TEST_OBJECTS_DECISION_INVALID,
  decisionsDifferFromDefaults,
  parseDecisionRow,
  parseTestObjectDecisions,
  validateDecisionForRow,
} from './testObjectDecisionsMd.mjs'

const COLUMNS = Object.freeze([
  'Alias', 'Kind', 'Scope', 'Type', 'Access', 'Isolation', 'Scenarios', 'Current', 'Candidates', 'Decision', 'Note',
])
const SCENARIO_ID_LIMIT = 8
const DIVERSITY_COLUMNS = Object.freeze(['Base', 'Mutating scenarios', 'Clones minted', 'Shared readers', 'Forced shared'])

const escapeCell = (text) => String(text ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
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

/** Pure: one markdown table row; Decision is the literal token in backticks. */
export function renderRow(row) {
  return tableLine([
    row.alias, row.kind, row.scope ?? 'selected', row.object_type ?? '—', row.access, row.isolation,
    scenariosCell(row), currentCell(row.current), candidatesCell(row.candidates), `\`${row.decision}\``, '',
  ])
}

const renderWarnings = (warnings) => (warnings?.length
  ? warnings.map((w) => `- \`${w.code}\`${w.alias ? ` ${w.alias}` : ''}: ${w.detail ?? ''}`).join('\n')
  : '(none)')

const renderSummary = (summary) => ['rows', 'reuse_inventory', 'create_new', 'unresolved', 'mutating']
  .map((key) => `${key}: ${summary?.[key] ?? 0}`).join(' · ')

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
