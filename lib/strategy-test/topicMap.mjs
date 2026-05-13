// lib/strategy-test/topicMap.mjs
const SECTION_HEADERS = {
  'By workflow': '### By workflow',
  'By surface': '### By surface',
  'By cross-surface rule': '### By cross-surface rule',
  'By UI mechanic': '### By UI mechanic',
  'Benchmarks': '### Benchmarks',
}

function topicError(code, extra = {}) {
  const err = new Error(code)
  err.code = code
  Object.assign(err, extra)
  return err
}

export function classifyTopicMapSection(fragment) {
  if (fragment.startsWith('workflows/')) return 'By workflow'
  if (fragment.startsWith('domain-skills/_shared/')) return 'By cross-surface rule'
  if (/^domain-skills\/[^/]+\/README\.md$/.test(fragment)) return 'By surface'
  if (fragment.startsWith('domain-skills/')) return 'By UI mechanic'
  if (fragment.startsWith('interaction-skills/')) return 'By UI mechanic'
  if (fragment.startsWith('benchmarks/')) return 'Benchmarks'
  return null
}

export function formatTopicMapEntry(fragment, summary) {
  return `- \`${fragment}\` — ${summary}`
}

function findSectionBounds(lines, header) {
  // Accept either an exact-match header line OR a descriptive header that begins
  // with the sentinel followed by a space (e.g. "### By workflow (cross-surface — …)").
  // SKILL.md authors conventionally annotate Topic Map headers with parentheticals
  // to give readers context; the matcher should not require them to be stripped.
  const start = lines.findIndex((l) => {
    const trimmed = l.trim()
    return trimmed === header || trimmed.startsWith(header + ' ')
  })
  if (start === -1) return null
  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) {
    if (/^### /.test(lines[i])) { end = i; break }
  }
  return { start, end }
}

function pathTokenMatches(line, fragment) {
  const match = line.match(/^-\s+`([^`]+)`\s+—\s+/)
  return match ? match[1] === fragment : false
}

export function upsertTopicMapEntry(content, { fragment, summary }) {
  const section = classifyTopicMapSection(fragment)
  if (!section) throw topicError('TOPIC_MAP_UNKNOWN_SECTION', { fragment })
  const header = SECTION_HEADERS[section]
  const lines = content.split('\n')
  const bounds = findSectionBounds(lines, header)
  if (!bounds) throw topicError('TOPIC_MAP_SECTION_MISSING', { section })

  for (let i = bounds.start + 1; i < bounds.end; i++) {
    if (pathTokenMatches(lines[i], fragment)) return content
  }

  let insertAt = bounds.end
  while (insertAt > bounds.start + 1 && lines[insertAt - 1].trim() === '') insertAt--

  const entry = formatTopicMapEntry(fragment, summary)
  const next = [...lines.slice(0, insertAt), entry, ...lines.slice(insertAt)]
  return next.join('\n')
}

export function updateTopicMapPathForGrowth(content, { oldFragment, newFragment }) {
  const lines = content.split('\n')
  const next = lines.map((line) => {
    const match = line.match(/^(-\s+`)([^`]+)(`\s+—\s+.*)$/)
    if (!match || match[2] !== oldFragment) return line
    return `${match[1]}${newFragment}${match[3]}`
  })
  return next.join('\n')
}
