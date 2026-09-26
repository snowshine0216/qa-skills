import { hasEvidence, isSafeCausalText, isSubstantive } from './ledger-evidence.mjs'

const CONTROL_METHODS = Object.freeze(['controlled-comparison', 'observational-trace'])
const REQUIRED_ARRAYS = Object.freeze([
  'changedVariables', 'heldConstants', 'initialState', 'unresolvedConfounders',
])
const CANONICAL_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

function isRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
}

function unsafeText(values) {
  return values.some((value) => value !== undefined && (
    typeof value !== 'string'
      || /[\u0000-\u001f\u007f]/.test(value)
      || /^\s*#{1,6}(?:\s|$)/.test(value)
  ))
}

function duplicateIdentities(rows, field) {
  const names = rows.map((row) => row?.[field]).filter((value) => isSubstantive(value))
  return new Set(names).size !== names.length
}

function rowShapeErrors(rows, { field, label, textFields }) {
  if (rows.some((row) => !isRecord(row))) return [`controls.${label} entries must be objects`]
  return [
    ...(unsafeText(rows.flatMap((row) => textFields.map((name) => row[name])))
      ? [`controls.${label} text must be single-line strings without heading or control injection`]
      : []),
    ...(rows.some((row) => isSubstantive(row[field]) && !CANONICAL_NAME.test(row[field]))
      ? [`controls.${label} ${field} must use canonical lowercase hyphenated grammar`]
      : []),
    ...(duplicateIdentities(rows, field) ? [`controls.${label} ${field} values must be unique`] : []),
  ]
}

function initialStateErrors(rows) {
  return [
    ...rowShapeErrors(rows, {
      field: 'dimension',
      label: 'initialState',
      textFields: ['dimension', 'applicability', 'baseline', 'comparison', 'reason'],
    }),
    ...(rows.some((row) => isRecord(row)
      && isSubstantive(row.applicability)
      && !['relevant', 'not-applicable'].includes(row.applicability))
      ? ['controls.initialState applicability must be relevant or not-applicable']
      : []),
  ]
}

export function validateControlShape(test) {
  if (test?.controls === undefined) return []
  const controls = test.controls
  if (!isRecord(controls)) return ['discriminating test controls must be an object']
  const requiredTypesValid = typeof controls.method === 'string'
    && REQUIRED_ARRAYS.every((field) => Array.isArray(controls[field]))
  if (!requiredTypesValid) return ['controls method and required control collections must use the documented types']
  return [
    ...(unsafeText([controls.method])
      ? ['controls.method must be single-line text without heading or control injection']
      : []),
    ...(isSubstantive(controls.method) && !CONTROL_METHODS.includes(controls.method)
      ? ['controls.method must be controlled-comparison or observational-trace']
      : []),
    ...(unsafeText([controls.rationale])
      ? ['controls.rationale must be single-line text without heading or control injection']
      : []),
    ...(controls.traceEvidence !== undefined && !Array.isArray(controls.traceEvidence)
      ? ['controls.traceEvidence must be an evidence-locator array when present']
      : []),
    ...rowShapeErrors(controls.changedVariables, {
      field: 'name', label: 'changedVariables', textFields: ['name', 'baseline', 'comparison'],
    }),
    ...rowShapeErrors(controls.heldConstants, {
      field: 'name', label: 'heldConstants', textFields: ['name', 'value'],
    }),
    ...initialStateErrors(controls.initialState),
    ...rowShapeErrors(controls.unresolvedConfounders, {
      field: 'name', label: 'unresolvedConfounders', textFields: ['name', 'reason'],
    }),
  ]
}

function substantiveRow(row, fields) {
  return fields.every((field) => isSafeCausalText(row?.[field])) && hasEvidence(row?.evidence)
}

function changedStateConflict(row, changedVariable) {
  if (!changedVariable) return false
  const fields = ['baseline', 'comparison']
  if (!fields.every((field) => (
    isSubstantive(row[field]) && isSubstantive(changedVariable[field])
  ))) return false
  return fields.some((field) => row[field].trim() !== changedVariable[field].trim())
}

function stateGaps(controls, { requireMatched }) {
  const relevant = controls.initialState.filter((row) => row.applicability === 'relevant')
  const changed = new Map(controls.changedVariables.map((row) => [row.name, row]))
  const constants = new Map(controls.heldConstants.map((row) => [row.name, row.value]))
  const incomplete = controls.initialState.some((row) => (
    !isSafeCausalText(row.dimension)
      || (row.applicability === 'relevant'
        ? !substantiveRow(row, ['baseline', 'comparison'])
        : row.applicability !== 'not-applicable' || !isSafeCausalText(row.reason))
  ))
  const comparable = (row) => isSubstantive(row.baseline) && isSubstantive(row.comparison)
  const unmatched = requireMatched && relevant.some((row) => (
    comparable(row) && !changed.has(row.dimension) && row.baseline.trim() !== row.comparison.trim()
  ))
  const conflicts = relevant.some((row) => comparable(row) && constants.has(row.dimension) && (
    row.baseline.trim() !== constants.get(row.dimension).trim()
      || row.comparison.trim() !== constants.get(row.dimension).trim()
  ))
  const changedConflicts = relevant.some((row) => (
    changedStateConflict(row, changed.get(row.dimension))
  ))
  return [
    ...(relevant.length === 0 ? ['at least one relevant evidenced initial-state row is required'] : []),
    ...(incomplete ? ['initial-state rows are incomplete'] : []),
    ...(unmatched ? ['relevant initial state must match outside the deliberate changed variable'] : []),
    ...(conflicts ? ['initial state conflicts with a declared held constant'] : []),
    ...(changedConflicts ? ['initial state conflicts with a declared changed variable'] : []),
  ]
}

function commonGaps(controls) {
  const overlap = controls.changedVariables.some((row) => (
    controls.heldConstants.some((constant) => constant.name === row.name)
  ))
  return [
    ...(!isSafeCausalText(controls.rationale) ? ['a substantive control rationale is required'] : []),
    ...(controls.unresolvedConfounders.length > 0 ? ['unresolved confounders remain'] : []),
    ...(overlap ? ['a variable cannot be both changed and held constant'] : []),
  ]
}

export function controlProofGaps(test) {
  const controls = test?.controls
  if (!isRecord(controls) || REQUIRED_ARRAYS.some((field) => !Array.isArray(controls[field]))) {
    return ['controls are missing or malformed']
  }
  const common = commonGaps(controls)
  if (controls.method === 'controlled-comparison') {
    const changedComplete = controls.changedVariables.length === 1
      && substantiveRow(controls.changedVariables[0], ['name', 'baseline', 'comparison'])
      && controls.changedVariables[0].baseline.trim() !== controls.changedVariables[0].comparison.trim()
    const constantsComplete = controls.heldConstants.length > 0
      && controls.heldConstants.every((row) => substantiveRow(row, ['name', 'value']))
    return [
      ...common,
      ...(!changedComplete ? ['controlled-comparison requires exactly one evidenced differing changed variable'] : []),
      ...(!constantsComplete ? ['controlled-comparison requires evidenced held constants'] : []),
      ...stateGaps(controls, { requireMatched: true }),
    ]
  }
  if (controls.method === 'observational-trace') {
    const constantsComplete = controls.heldConstants.every((row) => substantiveRow(row, ['name', 'value']))
    return [
      ...common,
      ...(controls.changedVariables.length > 0 ? ['observational-trace cannot claim an intervention'] : []),
      ...(!constantsComplete ? ['observational-trace held constants are incomplete'] : []),
      ...stateGaps(controls, { requireMatched: false }),
      ...(!hasEvidence(controls.traceEvidence) ? ['observational-trace requires trace evidence'] : []),
    ]
  }
  return [...common, 'a recognized control method is required']
}

export function qualifiesControlledProof(test) {
  return validateControlShape(test).length === 0 && controlProofGaps(test).length === 0
}
