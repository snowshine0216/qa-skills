// Pure: parse a structured test_progress.md (produced by qa-test-planner) into
// scenarios with title, priority, status, uses, steps, expected, notes.
//
// Why this exists: qa-browser-test's old execution path called parseQaPlan.mjs
// against the raw Jira input plan, which silently truncates scenarios that
// don't conform to strict 4-space indentation. test_progress.md is the
// reviewed-by-user, structured artefact — it is the contract, not the wishlist.

const HEADER_RE = /^### (scenario-\d+) — (.+?)(?:\s*\((P[123])\))?\s*$/
const STEP_RE = /^\s*(\d+)\.\s*\[(.)\]\s*(.+)$/
// Stable machine anchor: <!-- sid: scenario-NNN --> placed above each header.
// Exported as a pattern source (not a RegExp) so callers can build their own
// fresh RegExp — including a `/gm` counting variant — without sharing lastIndex.
export const SID_LINE_PATTERN = '^<!--\\s*sid:\\s*(scenario-\\d+)\\s*-->$'
const SID_RE = new RegExp(SID_LINE_PATTERN)

/**
 * Pure: extract the scenario id from an HTML sid comment line.
 * Returns the id string (e.g. "scenario-042") or null.
 */
export function parseSidFromLine(line) {
  const m = line.trim().match(SID_RE)
  return m ? m[1] : null
}

const STATUS_GLYPHS = [
  { re: /⏳\s*Pending/i, status: 'pending' },
  { re: /🔄\s*In Progress/i, status: 'in_progress' },
  { re: /✅\s*Pass(ed)?/i, status: 'pass' },
  { re: /❌\s*Fail(ed)?/i, status: 'fail' },
  { re: /⛔\s*Blocked/i, status: 'blocked' },
  { re: /⏭️?\s*Skipped/i, status: 'skipped' },
  { re: /⚠️\s*Degraded/i, status: 'degraded' },
  { re: /📝\s*Reference/i, status: 'reference' },
]

const SECTION_KEYS = ['Status', 'Uses', 'Steps', 'Expected', 'Notes']

function isScenarioHeader(line) {
  return HEADER_RE.test(line)
}

function isSidComment(line) {
  return SID_RE.test(line.trim())
}

function isSectionHeader(line) {
  for (const key of SECTION_KEYS) {
    if (line.startsWith(`**${key}:**`)) return key
  }
  return null
}

function parseStatusLine(body) {
  for (const { re, status } of STATUS_GLYPHS) {
    if (re.test(body)) return status
  }
  return 'pending'
}

function parseUsesBlock(body) {
  const lines = body.split('\n').map(l => l.trim()).filter(Boolean)
  if (lines.length === 0) return []
  if (lines.length === 1 && !lines[0].startsWith('-') && !lines[0].startsWith('*')) {
    return [lines[0]]
  }
  return lines
    .filter(l => l.startsWith('-') || l.startsWith('*'))
    .map(l => l.replace(/^[-*]\s*/, '').trim())
    .filter(Boolean)
}

function parseStepsBlock(body) {
  if (/\(none\)/i.test(body.trim())) return []
  const steps = []
  for (const line of body.split('\n')) {
    const m = line.match(STEP_RE)
    if (!m) continue
    const [, , box, action] = m
    steps.push({ action: action.trim(), done: box === 'x' || box === 'X' })
  }
  return steps
}

function buildScenario(headerLine, sectionMap, sidOverride = null) {
  const header = headerLine.match(HEADER_RE)
  const id = sidOverride ?? header[1]
  const title = header[2].trim()
  const priority = header[3] || 'P2'

  const usesRaw = sectionMap.Uses || ''
  const stepsRaw = sectionMap.Steps || ''
  const isReferenceOnly = /\(none\)/i.test(stepsRaw.trim())
  const explicitStatus = sectionMap.Status ? parseStatusLine(sectionMap.Status) : 'pending'

  const status = isReferenceOnly ? 'skipped' : explicitStatus

  return {
    id,
    title,
    priority,
    status,
    uses: parseUsesBlock(usesRaw),
    steps: parseStepsBlock(stepsRaw),
    expected: (sectionMap.Expected || '').trim(),
    notes: (sectionMap.Notes || '').trim(),
    ...(isReferenceOnly ? { skipped_reason: 'reference-only' } : {}),
  }
}

export function parseTestProgress(markdownText) {
  const text = markdownText || ''
  const lines = text.split('\n')
  const raw = []

  let i = 0
  let pendingSid = null
  while (i < lines.length) {
    if (isSidComment(lines[i])) {
      pendingSid = parseSidFromLine(lines[i])
      i += 1
      continue
    }
    if (!isScenarioHeader(lines[i])) { pendingSid = null; i += 1; continue }

    const headerLine = lines[i]
    const sidOverride = pendingSid
    pendingSid = null
    const sectionMap = {}
    i += 1

    let currentSection = null
    let currentBuf = []

    const flush = () => {
      if (currentSection !== null) {
        sectionMap[currentSection] = currentBuf.join('\n').replace(/^\s+|\s+$/g, '')
      }
      currentSection = null
      currentBuf = []
    }

    while (i < lines.length && !isScenarioHeader(lines[i]) && !isSidComment(lines[i])) {
      const sectionKey = isSectionHeader(lines[i])
      if (sectionKey) {
        flush()
        currentSection = sectionKey
        const inline = lines[i].replace(`**${sectionKey}:**`, '').trim()
        if (inline) currentBuf.push(inline)
      } else if (currentSection) {
        currentBuf.push(lines[i])
      }
      i += 1
    }
    flush()

    raw.push(buildScenario(headerLine, sectionMap, sidOverride))
  }

  // Deduplicate by id — last entry wins (handles duplicate H3 headers from malformed planner output)
  const byId = new Map()
  for (const s of raw) byId.set(s.id, s)
  const scenarios = [...byId.values()]

  return {
    scenarios,
    status_summary: summarize(scenarios),
  }
}

function summarize(scenarios) {
  const out = { total: scenarios.length, completed: 0, failed: 0, blocked: 0, skipped: 0, pending: 0 }
  for (const s of scenarios) {
    if (s.status === 'pass') out.completed += 1
    else if (s.status === 'fail' || s.status === 'degraded') out.failed += 1
    else if (s.status === 'blocked') out.blocked += 1
    else if (s.status === 'skipped' || s.status === 'reference') out.skipped += 1
    else out.pending += 1
  }
  return out
}

const TERMINAL = new Set(['pass', 'fail', 'blocked', 'skipped', 'degraded'])

// Pure: combine the freshly-parsed scenarios with the persisted task.scenarios
// so terminal statuses survive re-parse. Returns a new array sorted by parsed order;
// task entries with no matching parsed id are dropped.
export function reconcileScenariosWithTask(parsedScenarios, taskScenarios = []) {
  const taskById = new Map(taskScenarios.map(s => [s.id, s]))
  return parsedScenarios.map(parsed => {
    const taskEntry = taskById.get(parsed.id)
    if (!taskEntry) return parsed
    if (TERMINAL.has(taskEntry.status)) {
      return { ...parsed, status: taskEntry.status }
    }
    return parsed
  })
}
