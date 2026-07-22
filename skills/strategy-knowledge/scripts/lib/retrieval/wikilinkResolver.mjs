// Pure module: resolve [[wikilinks]] in article body text against the catalog.
// Returns which links resolve to known articles and which are broken.

/**
 * Find all [[wikilink]] references in a body of text and classify them
 * against the current catalog.
 *
 * @param {string} body - Markdown body text containing [[wikilinks]]
 * @param {{ entries: Array<{ slug: string }> }} catalog
 * @returns {{ resolved: string[], broken: string[] }}
 *   resolved — slugs that exist in the catalog
 *   broken   — slugs that do not exist
 */
export function resolveWikilinks(body, catalog) {
  const slugSet = new Set((catalog.entries || []).map(e => e.slug))
  const matches = [...String(body || '').matchAll(/\[\[([^\]]+)\]\]/g)]

  const resolved = []
  const broken = []

  for (const match of matches) {
    const slug = match[1].trim()
    if (slugSet.has(slug)) {
      resolved.push(slug)
    } else {
      broken.push(slug)
    }
  }

  return { resolved, broken }
}
