// The three narrowly approved finding classes whose non-obviousness is measured
// against Git HEAD instead of a dirty destination file. Classification is pure and
// intentionally ignores destination/evidence metadata.

function findingText(finding) {
  return [finding?.finding, finding?.snippet, finding?.why]
    .filter((value) => typeof value === 'string')
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

export function forcePromotionClass(finding) {
  const text = findingText(finding)
  const iserverOverlay = text.includes('intelligence server is not connected')
    && (text.includes('#loginform') || text.includes('/auth/login'))
  if (iserverOverlay) return 'iserver-overlay'

  const deadSpaPaint = text.includes('already-open')
    && /\bspa\b/.test(text)
    && /\bpainting\b/.test(text)
  if (deadSpaPaint) return 'dead-spa-paint'

  const reseedSaveIn = /\breseed\b/.test(text) && /\bsave\s+in\b/.test(text)
  const lastSavedFolder = /\blast-saved\s+folder\b/.test(text)
  if (reseedSaveIn || lastSavedFolder) return 'save-as-folder-reseed'

  return null
}
