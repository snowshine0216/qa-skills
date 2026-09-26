import { controlProofGaps } from './control-validation.mjs'
import { isSubstantive } from './ledger-evidence.mjs'

function value(value) {
  return isSubstantive(value) ? value.trim() : '<incomplete>'
}

function evidence(entries = []) {
  return entries.length > 0 ? entries.map((entry) => `\`${entry}\``).join(', ') : '<incomplete>'
}

function rows(title, items, render) {
  return items.length > 0
    ? [`    - ${title}:`, ...items.map((item) => `      - ${render(item)}`)]
    : [`    - ${title}: none recorded.`]
}

function stateRow(row) {
  if (row.applicability === 'not-applicable') {
    return `\`${value(row.dimension)}\` not applicable — reason: ${value(row.reason)}`
  }
  return `\`${value(row.dimension)}\` baseline: ${value(row.baseline)}; comparison: ${value(row.comparison)}; evidence: ${evidence(row.evidence)}`
}

function traceEvidenceLine(controls) {
  if (controls.method === 'controlled-comparison' && (controls.traceEvidence ?? []).length === 0) {
    return '    - Trace evidence: none required for controlled comparison.'
  }
  return `    - Trace evidence: ${evidence(controls.traceEvidence)}`
}

export function renderControlEvidence(test) {
  const controls = test?.controls
  if (!controls || typeof controls !== 'object' || Array.isArray(controls)) {
    return ['    - Causal controls: incomplete (no controls recorded).']
  }
  const gaps = controlProofGaps(test)
  return [
    `    - Control method: \`${value(controls.method)}\`.`,
    ...rows('Changed variables', controls.changedVariables ?? [], (row) => (
      `\`${value(row.name)}\` baseline: ${value(row.baseline)}; comparison: ${value(row.comparison)}; evidence: ${evidence(row.evidence)}`
    )),
    ...rows('Held constants', controls.heldConstants ?? [], (row) => (
      `\`${value(row.name)}\`: ${value(row.value)} — evidence: ${evidence(row.evidence)}`
    )),
    ...rows('Initial state', controls.initialState ?? [], stateRow),
    ...rows('Unresolved confounders', controls.unresolvedConfounders ?? [], (row) => (
      `\`${value(row.name)}\`: ${value(row.reason)}`
    )),
    `    - Control rationale: ${value(controls.rationale)}`,
    traceEvidenceLine(controls),
    ...(gaps.length > 0
      ? ['    - Control proof gaps:', ...gaps.map((gap) => `      - ${gap}`)]
      : ['    - Control proof gaps: none.']),
  ]
}
