/**
 * Pure helpers for parsing review-style verdict blocks.
 *
 * Mirrors runPhase.mjs:extractDisposition / extractReturnToPhase but does not
 * import from the production module — keeping per-phase evaluators free of
 * cross-coupling means they can be moved or tested independently.
 */

const ACCEPT_OR_RETURN_RE = /^- (accept|return phase5a|return phase5b|return phase4a|return phase4b)\s*$/im

/**
 * Extract the contents of a `## <heading>` section, up to the next `## `
 * heading or end of file. Returns '' when the heading is absent.
 */
export function extractSection(content, heading) {
  const text = String(content || '').replace(/\r\n/g, '\n')
  const start = text.indexOf(`${heading}\n`)
  if (start === -1) return ''
  const rest = text.slice(start + heading.length + 1)
  const nextHeadingOffset = rest.search(/\n##\s+/)
  if (nextHeadingOffset === -1) return rest.trim()
  return rest.slice(0, nextHeadingOffset).trim()
}

/**
 * Find the first matching disposition under any of the given headings.
 * Returns one of 'accept', 'return phase4a', 'return phase4b', 'return phase5a',
 * 'return phase5b', or '' when no recognised disposition is present.
 *
 * Supports two formats:
 *   - "- accept" / "- return phaseXX" bullet form (matches runPhase.mjs)
 *   - "**accept**" or "accept" plain form (matches what some prompts emit)
 */
export function extractVerdict(content, headings = []) {
  for (const heading of headings) {
    const section = extractSection(content, heading)
    if (!section) continue
    const bulletMatch = section.match(ACCEPT_OR_RETURN_RE)
    if (bulletMatch) return bulletMatch[1].toLowerCase()
    const plainMatch = section.match(/\b(accept|return\s+(?:phase4a|phase4b|phase5a|phase5b)|promotion-ready)\b/i)
    if (plainMatch) {
      const v = plainMatch[1].toLowerCase().replace(/\s+/g, ' ')
      return v === 'promotion-ready' ? 'accept' : v
    }
  }
  return ''
}

/**
 * Count how many distinct draft sections (`## Foo`) the review notes cite.
 * A "citation" is a backtick or quote-wrapped section name appearing in the
 * notes body. Used as a proxy for review-note specificity — a note that names
 * specific sections by reference is more actionable than a vague one.
 */
export function countSectionCitations(content) {
  const text = String(content || '')
  const matches = text.match(/`[^`]+`|"[A-Z][^"]+"/g) || []
  return matches.length
}

/**
 * Count the number of `## ` headings present in a markdown body — used as a
 * coarse "completeness" signal for review notes / audits.
 */
export function countTopLevelSections(content) {
  const matches = String(content || '').match(/^##\s+.+$/gm) || []
  return matches.length
}
