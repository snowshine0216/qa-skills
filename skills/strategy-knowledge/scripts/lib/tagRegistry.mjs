// Pure module: canonical tag registry for strategy-knowledge wiki articles.
// Tags are derived from the product domain (BI tool features and testing areas).

export const CANONICAL_TAGS = new Set([
  'report',
  'workstation',
  'webstation',
  'bi-web',
  'library',
  'prompt',
  'attribute-editor',
  'metric-editor',
  'dashboard',
  'template',
  'import',
  'export',
  'consumption',
  'contextual-link',
  'view-filter',
  'report-filter',
  'authoring',
  'save',
  'i18n',
  'sdk',
  'login',
  'navigation',
  'session',
  'selector',
  'environment',
  'api',
  'regression',
  'performance',
  'security',
  'accessibility',
  'test',
])

/**
 * Check whether a tag is in the canonical registry.
 *
 * @param {string} tag
 * @returns {boolean}
 */
export function isValidTag(tag) {
  return CANONICAL_TAGS.has(String(tag).toLowerCase().trim())
}

/**
 * Normalize a raw tags value into a clean string array.
 * Handles arrays and comma/space-separated strings.
 *
 * @param {string | string[] | null | undefined} tags
 * @returns {string[]}
 */
export function normalizeTags(tags) {
  if (!tags) return []
  if (Array.isArray(tags)) {
    return tags.map(t => String(t).toLowerCase().trim()).filter(Boolean)
  }
  // Handle YAML inline array string: "[login, session]"
  if (typeof tags === 'string') {
    const stripped = tags.replace(/^\[|\]$/g, '')
    return stripped.split(',').map(t => t.trim().toLowerCase()).filter(Boolean)
  }
  return []
}
