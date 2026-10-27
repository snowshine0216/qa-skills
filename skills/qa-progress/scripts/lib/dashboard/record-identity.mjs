function hasUnpairedSurrogate(value) {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code >= 0xdc00 && code <= 0xdfff) return true
    if (code < 0xd800 || code > 0xdbff) continue
    if (index + 1 >= value.length) return true
    const next = value.charCodeAt(index + 1)
    if (next < 0xdc00 || next > 0xdfff) return true
    index += 1
  }
  return false
}

export function isLosslessTextIdentity(value) {
  return typeof value === 'string' && !value.includes(String.fromCharCode(0)) && !hasUnpairedSurrogate(value)
}

export function providerIdentityValue(value) {
  if (typeof value === 'string') return value.trim() && isLosslessTextIdentity(value) ? value : null
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}
