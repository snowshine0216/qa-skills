// Facts from a subagent transcript's lines for run-cost attribution (SPEC §4.8). Pure.
// Only the first timestamp and the run folders the first user message names leave this module;
// the message text itself is read in place and never returned.

const parse = (line) => {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

const textOf = (content) => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('\n')
}

// Stops at the first match, so a long transcript is not parsed past it.
const firstRecord = (lines, keep) => {
  for (const line of lines) {
    const record = parse(line)
    if (keep(record)) return record
  }
  return null
}

const firstUserText = (lines) => {
  const first = firstRecord(lines, (r) => r?.type === 'user')
  return first ? textOf(first.message?.content) : ''
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// A run folder counts only as whole path segments: `.../r1` does not name `.../r10`.
const names = (text, runDir) => new RegExp(`(^|[^\\w.-])${escapeRe(runDir)}(?![\\w.-])`).test(text)

export const namedRunDirs = (lines, runDirs) => {
  const text = firstUserText(lines)
  return text ? runDirs.filter((d) => names(text, d)) : []
}

export const firstTimestamp = (lines) => {
  const record = firstRecord(lines, (r) => typeof r?.timestamp === 'string' && !Number.isNaN(Date.parse(r.timestamp)))
  return record ? record.timestamp : null
}
