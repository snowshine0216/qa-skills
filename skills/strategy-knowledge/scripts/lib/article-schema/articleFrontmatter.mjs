// Pure module: YAML frontmatter parser and serializer.
// Handles the subset of YAML used in strategy-knowledge wiki articles:
//   - string scalars (bare and double-quoted)
//   - inline arrays: [item, item]
//   - ISO date strings
// No external dependencies — keeps the module importable in any environment.

/**
 * Parse a markdown document that starts with YAML frontmatter.
 *
 * @param {string} markdown
 * @returns {{ frontmatter: object|null, body: string }}
 */
export function parse(markdown) {
  if (typeof markdown !== 'string') return { frontmatter: null, body: '' }

  // Must start with ---\n
  if (!markdown.startsWith('---\n') && !markdown.startsWith('---\r\n')) {
    return { frontmatter: null, body: markdown }
  }

  // Find closing ---
  const afterOpen = markdown.indexOf('\n', 3) + 1
  const closeIdx = markdown.indexOf('\n---', afterOpen)
  if (closeIdx === -1) return { frontmatter: null, body: markdown }

  const yamlBlock = markdown.slice(afterOpen, closeIdx)
  // body starts after \n---\n (or \n---\r\n on Windows)
  let bodyStart = closeIdx + 4  // \n--- = 4 chars
  if (markdown[bodyStart] === '\r') bodyStart++  // skip stray \r from CRLF line endings
  const body = markdown.slice(bodyStart)

  const frontmatter = parseYamlBlock(yamlBlock)
  return { frontmatter, body }
}

/**
 * Serialize frontmatter object + body back to a complete markdown document.
 *
 * @param {object} frontmatter
 * @param {string} body
 * @returns {string}
 */
export function serialize(frontmatter, body) {
  const lines = ['---']
  for (const [key, val] of Object.entries(frontmatter)) {
    lines.push(`${key}: ${serializeValue(val)}`)
  }
  lines.push('---')
  return lines.join('\n') + '\n' + (body ?? '')
}

// --- Internal helpers ---

/**
 * Parse a YAML block (between the --- delimiters) into an object.
 * Handles simple key: value pairs only (no nesting, no multi-line strings).
 */
function parseYamlBlock(yaml) {
  const result = {}
  for (const rawLine of yaml.split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue

    const colonIdx = line.indexOf(':')
    if (colonIdx === -1) continue

    const key = line.slice(0, colonIdx).trim()
    const rawVal = line.slice(colonIdx + 1).trim()
    if (!key) continue

    result[key] = parseValue(rawVal)
  }
  return Object.keys(result).length > 0 ? result : null
}

/**
 * Parse a single YAML scalar value.
 *
 * @param {string} raw  - raw value string after "key: "
 * @returns {string | string[]}
 */
function parseValue(raw) {
  const v = raw.trim()

  // Inline array: [a, b, c] or []
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim()
    if (!inner) return []
    return inner.split(',').map(item => unquote(item.trim())).filter(s => s !== '')
  }

  // Double-quoted string
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
    return v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\')
  }

  // Single-quoted string
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) {
    return v.slice(1, -1)
  }

  return v
}

/**
 * Strip surrounding quotes from a string (used for array elements).
 */
function unquote(s) {
  if (s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1)
  if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1)
  return s
}

/**
 * Serialize a value to a YAML-safe string.
 * Arrays → inline bracket style.
 * Strings → quoted if they contain YAML special chars, else bare.
 */
function serializeValue(val) {
  if (Array.isArray(val)) {
    if (val.length === 0) return '[]'
    const items = val.map(item => {
      const s = String(item)
      return needsQuoting(s) ? `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : s
    })
    return `[${items.join(', ')}]`
  }
  if (typeof val === 'string') {
    return needsQuoting(val) ? `"${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : val
  }
  return String(val)
}

/**
 * Determine whether a string value needs double-quoting in YAML.
 * Conservative: quote any string with YAML-sensitive characters.
 */
function needsQuoting(s) {
  if (s === '') return true
  // Contains colon-space (key-value separator lookalike) or hash (comment)
  if (s.includes(': ') || s.startsWith('#')) return true
  // Contains structural YAML chars
  if (/[{}\[\]|>&*!]/.test(s)) return true
  // Looks like a boolean/null in YAML
  if (/^(true|false|yes|no|null|~)$/i.test(s)) return true
  // Leading/trailing whitespace
  if (s !== s.trim()) return true
  return false
}

/**
 * Canonical list of supported article types. Frozen — consumers must not mutate.
 * Source of truth for the catalog builder's scan order and the compile-target validator.
 */
export const ARTICLE_TYPES = Object.freeze(['domain', 'operational', 'cross_functional'])

/**
 * Pure predicate: is value one of the supported article types?
 * Returns false for undefined / null / unknown strings without throwing.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidArticleType(value) {
  return ARTICLE_TYPES.includes(value)
}
