import { projectedAuthoredStepFailures } from '../spine/spineValueProductLanguage.mjs'
import { coordinateKey } from './spineProjectionCoordinates.mjs'

const ANNOTATION = /^(?:Evidence|Sources?|Trace|Traceability|Mapping|Iterates|Applies to|Risk|Note|Rationale)\s*:/i
const parts = value => String(value ?? '').split(/\s*\|\s*|\n/)
const annotation = value => parts(value).some(line => ANNOTATION.test(line.trim()))

// Remove complete annotation subtrees before the unchanged execution parser runs.
export function stripProjectionAnnotations(planText) {
  const lines = String(planText).split('\n')
  const result = []
  let blockedIndent = null
  for (const line of lines) {
    const match = line.match(/^(\s*)[-*]\s+(.*)$/)
    if (!match) { if (blockedIndent === null) result.push(line); continue }
    const indent = match[1].length
    if (blockedIndent !== null && indent > blockedIndent) continue
    blockedIndent = null
    const isCoordinateDeclaration = indent === 12 && /^Applies to\s*:/i.test(match[2])
    if (ANNOTATION.test(match[2]) && !isCoordinateDeclaration) { blockedIndent = indent; continue }
    result.push(line)
  }
  return result.join('\n')
}

export function genuineProjectionSteps(scenario) {
  const firstMetadata = (scenario.steps ?? []).findIndex(step => annotation(step.action))
  const steps = firstMetadata < 0 ? scenario.steps ?? [] : scenario.steps.slice(0, firstMetadata)
  return steps.map((step, originalIndex) => ({ originalIndex, metadataFiltered: annotation(step.expected), action: String(step.action ?? ''), expected: parts(step.expected).reduce((state, text) => state.blocked || ANNOTATION.test(text.trim())
    ? { ...state, blocked: true } : { ...state, values: [...state.values, text] }, { blocked: false, values: [] }).values.join(' | ') }))
}

function witnessProof(witness, steps, matrix) {
  const failures = []
  if (!witness.coordinates.every(coordinate => matrix.has(coordinateKey(coordinate)))) failures.push('witness coordinate missing')
  const indices = witness.action_fragments.reduce((found, fragment) => {
    const start = found.length ? found.at(-1) : 0
    if (start < 0) return [...found, -1]
    const next = steps.findIndex((step, index) => index >= start && step.action.includes(fragment))
    return [...found, next]
  }, [])
  if (indices.some(index => index < 0)) failures.push('ordered action fragment missing')
  const expectedIndex = steps.findIndex((step, index) => index >= indices.at(-1) && step.expected.includes(witness.oracle.text))
  if (expectedIndex < 0) failures.push('typed expected oracle missing after action')
  return { witness_id: witness.witness_id, ok: failures.length === 0, failures, action_indices: indices.map(index => steps[index]?.originalIndex ?? index), expected_index: steps[expectedIndex]?.originalIndex ?? expectedIndex, coordinates: witness.coordinates }
}

function excludedExecutionFailures(row, scenarios, requiredCoordinates, alternativeGroups) {
  const retained = new Set([...requiredCoordinates, ...alternativeGroups.flatMap(group => group.coordinates)].map(coordinateKey))
  const excluded = new Set((row.coordinate_exclusions ?? []).flatMap(item => item.coordinates.map(coordinateKey))
    .filter(coordinate => !retained.has(coordinate)))
  return scenarios.flatMap(scenario => (scenario.matrix ?? [])
    .filter(coordinate => excluded.has(coordinateKey(coordinate)))
    .map(coordinate => `excluded execution coordinate ${coordinateKey(coordinate)} in mapped scenario: ${scenario.title}`))
}

export function proveProjectedSpineRow({ row, mappedScenarios, requiredCoordinates = [], alternativeGroups = [], supportingStepIndexesByScenarioTitle = new Map() }) {
  const contract = row?.contract
  if (!mappedScenarios?.length || !contract?.witnesses?.length) return { ok: false, failures: ['missing checked executable contract/scenarios'], witnessAssignments: [], usedScenarioTitles: [], unusedScenarioTitles: [] }
  const witnessAssignments = contract.witnesses.flatMap(witness => mappedScenarios.flatMap(scenario => {
    const matrix = new Set((scenario.matrix ?? []).map(coordinateKey))
    const excluded = supportingStepIndexesByScenarioTitle.get(scenario.title) ?? []
    const steps = genuineProjectionSteps(scenario).filter(step => !excluded.includes(step.originalIndex))
    const language = projectedAuthoredStepFailures(steps)
    const proof = language.length ? { ok: false } : witnessProof(witness, steps, matrix)
    return proof.ok ? [{ witness_id: witness.witness_id, scenario_title: scenario.title, action_step_indexes: proof.action_indices, expected_step_index: proof.expected_index, coordinates: proof.coordinates }] : []
  }))
  const failures = [
    ...excludedExecutionFailures(row, mappedScenarios, requiredCoordinates, alternativeGroups),
    ...contract.witnesses.filter(witness => !witnessAssignments.some(assignment => assignment.witness_id === witness.witness_id)).map(witness => `${witness.witness_id}: no mapped scenario proves complete ordered action and typed oracle witness`),
  ]
  const coverage = new Set(witnessAssignments.flatMap(assignment => assignment.coordinates.map(coordinateKey)))
  if (requiredCoordinates.some(coordinate => !coverage.has(coordinateKey(coordinate)))) failures.push('required coordinate has no proved witness')
  if (alternativeGroups.some(group => group.coordinates.length && !group.coordinates.some(coordinate => coverage.has(coordinateKey(coordinate))))) failures.push('client alternative group has no proved witness')
  const usedScenarioTitles = [...new Set(witnessAssignments.map(assignment => assignment.scenario_title))]
  const unusedScenarioTitles = mappedScenarios.map(scenario => scenario.title).filter(title => !usedScenarioTitles.includes(title))
  failures.push(...unusedScenarioTitles.map(title => `unused mapped scenario: ${title}`))
  return { ok: failures.length === 0, failures, witnessAssignments, usedScenarioTitles, unusedScenarioTitles }
}
