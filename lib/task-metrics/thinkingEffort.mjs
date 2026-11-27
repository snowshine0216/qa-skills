// The thinking effort a session ran at (SPEC-nft-tab-layout L5). Pure: transcript lines in, a level string out.
// Claude Code: `api-request` lines carry params.effort (today's logs nest it as params.output_config.effort).
// Codex: `turn_context` lines carry payload.effort, else payload.collaboration_mode.settings.reasoning_effort.
// Only a value matching LEVEL is ever returned; nothing else from a line leaves this module.

const LEVEL = /^[a-z]{2,10}$/
const MARKERS = ['"api-request"', '"turn_context"']

/** One level, or distinct levels joined by '/': the attempt's thinking_effort value. */
export const THINKING_EFFORT = /^[a-z]{2,10}(?:\/[a-z]{2,10})*$/

const levelOrNull = (v) => (typeof v === 'string' && LEVEL.test(v) ? v : null)

const parsed = (line) => {
  if (typeof line !== 'string' || !MARKERS.some((m) => line.includes(m))) return null
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

const claudeLevel = (params) => levelOrNull(params?.effort) ?? levelOrNull(params?.output_config?.effort)
const codexLevel = (payload) => levelOrNull(payload?.effort) ?? levelOrNull(payload?.collaboration_mode?.settings?.reasoning_effort)

const levelOfLine = (line) => {
  const entry = parsed(line)
  if (entry?.type === 'api-request') return claudeLevel(entry.params)
  if (entry?.type === 'turn_context') return codexLevel(entry.payload)
  return null
}

const joinedOrNull = (levels) => {
  const distinct = [...new Set(levels.filter(Boolean))]
  return distinct.length > 0 ? distinct.join('/') : null
}

/** → 'high' | 'high/xhigh' | null: the distinct levels of the lines, in first-seen order. */
export const thinkingEffortOf = (lines) => joinedOrNull((Array.isArray(lines) ? lines : []).map(levelOfLine))

/** Merges effort strings (each one level or 'a/b') into one, keeping first-seen order; null when none. */
export const joinEfforts = (efforts) => joinedOrNull(efforts.filter((e) => typeof e === 'string' && THINKING_EFFORT.test(e)).flatMap((e) => e.split('/')))

/** attempt, effort → a new attempt carrying thinking_effort when the effort is known; else the same attempt (key absent). */
export const withThinkingEffort = (attempt, effort) => (typeof effort === 'string' && THINKING_EFFORT.test(effort) ? { ...attempt, thinking_effort: effort } : attempt)
