// PURE: spine dimension values must be user-visible product language.
import { IMPLEMENTATION_TOKENS } from '../reviewContracts/executableStepsWordingLists.mjs'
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

export function implementationTokenSpineValueFailures(spine) {
  const dimensions = Array.isArray(spine?.dimensions) ? spine.dimensions : []
  return dimensions.flatMap(failuresForDimension)
}
