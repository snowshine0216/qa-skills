// Pure module: renders _index.md from a catalog object.
// Human-readable reference — not used by the retrieval pipeline.

/**
 * Render a markdown index file from a catalog.
 *
 * @param {{ entries: Array<{ slug, title, type, status, tags }> }} catalog
 * @returns {string}
 */
export function renderIndex(catalog) {
  const entries = catalog.entries || []
  const total = entries.length

  const lines = [
    '# Knowledge Index',
    '',
    `${total} articles indexed`,
    '',
    '| Slug | Title | Type | Status | Tags |',
    '|------|-------|------|--------|------|',
  ]

  for (const e of entries) {
    const tags = Array.isArray(e.tags) ? e.tags.join(', ') : ''
    lines.push(`| [[${e.slug}]] | ${e.title} | ${e.type} | ${e.status} | ${tags} |`)
  }

  lines.push('')
  return lines.join('\n')
}
