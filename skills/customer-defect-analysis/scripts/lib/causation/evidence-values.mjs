const PLACEHOLDER_PREFIX = /^(?:unknown|unproven|unavailable|missing|tbd|tbc|tba|todo|pending|awaiting|to be determined|not determined|not known|not (?:yet )?available|not provided|no evidence|n\/a|n a|none)(?:\b|$)/i

function normalizeEvidenceValue(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[.!?,;:'"`()\[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function isSubstantiveEvidenceValue(value) {
  if (typeof value !== 'string' || /^[-–—]+$/.test(value.trim())) return false
  const normalized = normalizeEvidenceValue(value)
  return normalized.length > 0 && !PLACEHOLDER_PREFIX.test(normalized)
}

export function hasSubstantiveEvidence(value) {
  return Array.isArray(value) && value.some(isSubstantiveEvidenceValue)
}

const ARTIFACT_LOCATOR = /^(?:\.{0,2}\/|\/)?(?:[a-z0-9_@.-]+\/)*(?:[a-z0-9_@.-]+\.[a-z0-9]+(?::\d+(?:-\d+)?|#[a-z0-9_.-]+)?|[a-z0-9_@.-]+(?::\d+(?:-\d+)?|#[a-z0-9_.-]+))$/i

export function isEvidenceLocator(value) {
  if (!isSubstantiveEvidenceValue(value)) return false
  const trimmed = value.trim()
  return /^https?:\/\/\S+$/i.test(trimmed) || ARTIFACT_LOCATOR.test(trimmed)
}

export function hasEvidenceLocator(value) {
  return Array.isArray(value) && value.some(isEvidenceLocator)
}
