// PURE: spine dimension values must be user-visible product language.
import { BANNED_VAGUE_PHRASES, GENERIC_EXPECTED_RESULT_PHRASES, IMPLEMENTATION_TOKENS } from '../reviewContracts/executableStepsWordingLists.mjs'
import { hasCamelCaseImplementationToken } from '../reviewContracts/executableStepsWordingLint.mjs'
import { spineValueString } from './spineValueNormalizers.mjs'

const SET_TEMPLATE_RE = /\bSetTemplate\b/
const EDIT_IN_HOST_RE = /\beditIn(?:LibraryWeb|MstrWeb)\b/

function containsBannedToken(value) {
  const lower = value.toLowerCase()
  return IMPLEMENTATION_TOKENS.some((token) => lower.includes(token))
}

function isImplementationLeak(value) {
  if (!value) return false
  if (containsBannedToken(value)) return true
  if (SET_TEMPLATE_RE.test(value) || EDIT_IN_HOST_RE.test(value)) return true
  return hasCamelCaseImplementationToken(value) && /\s/.test(value)
}

function failuresForDimension(dimension) {
  const values = Array.isArray(dimension?.values) ? dimension.values : []
  return values.flatMap((entry) => {
    const value = spineValueString(entry)
    if (!isImplementationLeak(value)) return []
    return [`implementation-token spine value: ${value}`]
  })
}

export function implementationTokenSpineValueFailures(spine, { projection } = {}) {
  if (projection && projection.mode !== 'legacy') return projection.ok
    ? [...projection.contractsByRowId.values()].flatMap(projectedContractLanguageFailures)
    : projection.failures?.length ? [...projection.failures] : ['missing valid checked projection for product language']
  const dimensions = Array.isArray(spine?.dimensions) ? spine.dimensions : []
  return dimensions.flatMap(failuresForDimension)
}


export function projectedContractLanguageFailures(contract) {
  const fields = [contract.product_label, ...contract.witnesses.flatMap(witness => [
    ...witness.action_fragments, witness.transition.subject, witness.oracle.subject,
    witness.oracle.expected, witness.oracle.text, ...(witness.oracle.comparison_target ? [witness.oracle.comparison_target] : []),
  ])]
  const wording = fields.filter(value => isImplementationLeak(value) || hasCamelCaseImplementationToken(value)
    || [...BANNED_VAGUE_PHRASES, ...GENERIC_EXPECTED_RESULT_PHRASES].some(phrase => value.toLowerCase().includes(phrase)))
  const generic = contract.witnesses.filter(witness => /^(?:success|pass|ok|worked|works|as expected)[.!]?$/i.test(witness.oracle.expected.trim()))
  return [...wording.map(value => `implementation/vague projected UI language: ${value}`),
    ...generic.map(witness => `generic projected oracle: ${witness.witness_id}`)]
}

export function projectedAuthoredStepFailures(steps) {
  return steps.flatMap(step => [step.action, step.expected]).filter(value => isImplementationLeak(value) || hasCamelCaseImplementationToken(value)
    || BANNED_VAGUE_PHRASES.some(phrase => value.toLowerCase().includes(phrase)))
    .map(value => `implementation/vague authored UI step: ${value}`)
}
