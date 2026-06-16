export const textPresent = (haystack, needle) =>
  typeof haystack === 'string' && haystack.includes(needle)

export const downloadExists = (stat) => !!stat && stat.size > 0

export const valueEquals = (actual, expected) =>
  String(actual).trim() === String(expected).trim()

export function evalAssert(spec, observed) {
  if ('textPresent' in spec) return textPresent(observed.text, spec.textPresent)
  if ('downloadExists' in spec) return downloadExists(observed.download)
  if ('valueEquals' in spec) return valueEquals(observed.value, spec.valueEquals)
  if ('elementVisible' in spec) return observed.visible === spec.elementVisible
  throw new Error(`Unknown assert spec: ${JSON.stringify(spec)}`)
}
