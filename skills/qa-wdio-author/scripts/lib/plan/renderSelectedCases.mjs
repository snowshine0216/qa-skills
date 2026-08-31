// PURE: selected-case and coverage-reconciliation projection. No I/O.
import { CONTRACT_SCHEMA_VERSION_V2 } from '../contract/schema.mjs'

const present = (value) => String(value ?? '').trim()

const listed = (value) => (Array.isArray(value) ? value : [])

const pipeRow = (cells) => `| ${cells.join(' | ')} |`

function objectsCell(objects) {
  const names = listed(objects).map((name) => String(name).trim()).filter(Boolean)
  return names.length === 0 ? 'none' : names.join(', ')
}

function backticks(values) {
  const cells = listed(values).map((value) => present(value)).filter(Boolean)
    .map((value) => `\`${value}\``)
  return cells.join(', ')
}

function bullets(items, wrap = (item) => item) {
  const rows = listed(items).map((item) => present(item)).filter(Boolean)
    .map((item) => `- ${wrap(item)}`)
  return rows.length === 0 ? '- none' : rows.join('\n')
}

export function renderCaseIndex(contract) {
  const rows = listed(contract.selected_cases).map((item) => pipeRow([
    `\`${item.id}\``,
    present(item.purpose),
    objectsCell(item.objects),
    `\`${item.spec_path}\``,
  ]))
  return [
    '## Selected cases',
    '',
    '| id | purpose | objects | spec_path |',
    '|---|---|---|---|',
    ...rows,
  ].join('\n')
}

function renderSteps(steps) {
  const rows = listed(steps)
  if (rows.length === 0) return '- none'
  return rows.map((step, index) => [
    `${index + 1}. Action: ${present(step?.action)}`,
    `   Expected: ${present(step?.expected)}`,
  ].join('\n')).join('\n')
}

function renderCaseSection(item) {
  const procedure = item?.procedure || {}
  return [
    `### \`${present(item.id)}\` — ${present(item.purpose)}`,
    '',
    `Modes: ${backticks(item.modes) || 'none'}`,
    '',
    `Fixtures: ${backticks(item.objects) || 'none'}`,
    '',
    'Preconditions:',
    '',
    bullets(procedure.preconditions),
    '',
    'Steps:',
    '',
    renderSteps(procedure.steps),
    '',
    'Cleanup:',
    '',
    bullets(procedure.cleanup),
    '',
    'Oracle references:',
    '',
    bullets(procedure.oracle_refs, (ref) => `\`${ref}\``),
  ].join('\n')
}

export function renderSelectedCases(contract) {
  const index = renderCaseIndex(contract)
  if (contract?.version !== CONTRACT_SCHEMA_VERSION_V2) return index
  return [index, ...listed(contract.selected_cases).map(renderCaseSection)].join('\n\n')
}

function evidenceCell(row) {
  const refs = listed(row?.evidence_refs).map(present).filter(Boolean)
  const rationale = present(row?.rationale)
  return [...refs, rationale].filter(Boolean).join('; ')
}

function caseIdsCell(row) {
  const ids = listed(row?.case_ids).map(present).filter(Boolean)
  return ids.map((id) => `\`${id}\``).join(', ')
}

export function renderCoverageReconciliation(contract) {
  if (contract?.version !== CONTRACT_SCHEMA_VERSION_V2) return null
  const rows = listed(contract.coverage_map).map((row) => pipeRow([
    `\`${present(row.requirement_id)}\``,
    `\`${present(row.disposition)}\``,
    caseIdsCell(row),
    evidenceCell(row),
  ]))
  return [
    '## Coverage reconciliation',
    '',
    '| requirement_id | disposition | case_ids | evidence_refs / rationale |',
    '|---|---|---|---|',
    ...rows,
  ].join('\n')
}
