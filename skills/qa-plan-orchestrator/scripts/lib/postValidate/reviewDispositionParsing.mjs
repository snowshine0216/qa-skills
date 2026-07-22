// Review-disposition markdown parsing, shared by postValidatePhase5a/5b/6,
// extracted out of runPhase.mjs (batch-8, postValidate domain seam). Pure
// text parsing — no I/O.
export function extractReturnToPhase(content, headings = []) {
  const disposition = extractDisposition(content, headings)
  const match = disposition.match(/^return\s+(phase5a|phase5b)$/i)
  return match ? match[1].toLowerCase() : null
}

export function extractDisposition(content, headings = []) {
  for (const heading of headings) {
    const section = extractSection(content, heading)
    if (!section) continue
    const match = section.match(/^- (accept|return phase5a|return phase5b)\s*$/im)
    if (match) return match[1].toLowerCase()
  }
  return ''
}

export function extractSection(content, heading) {
  const text = String(content || '').replace(/\r\n/g, '\n')
  const start = text.indexOf(`${heading}\n`)
  if (start === -1) return ''
  const rest = text.slice(start + heading.length + 1)
  const nextHeadingOffset = rest.search(/\n##\s+/)
  if (nextHeadingOffset === -1) return rest.trim()
  return rest.slice(0, nextHeadingOffset).trim()
}
