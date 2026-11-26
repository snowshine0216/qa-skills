// Facts from one Claude Code transcript's lines (SPEC D3 "Costing helper"). Pure.
// subagentTaskOf is the text of the first user message: for a subagent, the task its parent sent,
// which names the output_file a skill matches the subagent by. It is message text, so callers keep
// it in memory for matching; the scorecard only tests it for run folders (runCostTranscript.mjs).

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

// → the first user message's text, or null when the transcript has no user message.
export const subagentTaskOf = (lines) => {
  const first = firstRecord(lines, (r) => r?.type === 'user')
  return first ? textOf(first.message?.content) : null
}

const hasTimestamp = (r) => typeof r?.timestamp === 'string' && !Number.isNaN(Date.parse(r.timestamp))

export const firstTimestampOf = (lines) => firstRecord(lines, hasTimestamp)?.timestamp ?? null
