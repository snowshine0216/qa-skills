export function extractDocumentIds(text) {
  return unique([...String(text ?? '').matchAll(/documentID=([0-9a-f]+)/gi)]
    .map((match) => match[1].toUpperCase()))
}

export function extractAppObjectIds(text) {
  return unique([...String(text ?? '').matchAll(/\/app\/[0-9a-f]+\/([0-9a-f]{32})(?=[/\\?#]|$)/gi)]
    .map((match) => match[1].toUpperCase()))
}

export function extractNumberedSteps(text) {
  return String(text ?? '').split(/\r?\n/).flatMap(stepBody)
}

export function fingerprintOverlap(reconstructionText, relatedText) {
  return {
    documentIds: shared(extractDocumentIds(reconstructionText), extractDocumentIds(relatedText)),
    appObjectIds: shared(extractAppObjectIds(reconstructionText), extractAppObjectIds(relatedText)),
    overlappingSteps: shared(extractNumberedSteps(reconstructionText), extractNumberedSteps(relatedText)),
  }
}

export function borrowedFrom({ reconstructionText, relatedSnapshots }) {
  const entries = Object.entries(relatedSnapshots ?? {}).sort(([left], [right]) => left.localeCompare(right))
  const hit = entries.find(([, snapshot]) => isBorrowedHit(reconstructionText, snapshot))
  return hit?.[0] ?? null
}

function isBorrowedHit(reconstructionText, snapshot) {
  const overlap = fingerprintOverlap(reconstructionText, snapshotText(snapshot))
  return overlap.documentIds.length > 0
    || overlap.appObjectIds.length > 0
    || overlap.overlappingSteps.length >= 3
}

function snapshotText(snapshot) {
  if (typeof snapshot === 'string') return snapshot
  if (!snapshot || typeof snapshot !== 'object') return ''
  return collectStrings(snapshot).join('\n')
}

function collectStrings(value) {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(collectStrings)
  if (!value || typeof value !== 'object') return []
  return Object.values(value).flatMap(collectStrings)
}

function stepBody(line) {
  const match = line.trim().match(/^\d+\.\s+(.+)$/)
  return match ? [match[1].toLowerCase().replace(/\s+/g, ' ').trim()] : []
}

function shared(left, right) {
  const rightSet = new Set(right)
  return left.filter((value) => rightSet.has(value))
}

function unique(values) {
  return [...new Set(values)]
}
