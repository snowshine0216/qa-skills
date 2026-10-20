import { resolveCheckpointRows } from './checkpointResolution.mjs'
import { checkpointError, PRESENTATION_MARKER } from '../test-plan/checkpointPresentation.mjs'
// Pure: parse a structured test_progress.md (produced by qa-test-planner) into
// scenarios with title, priority, status, uses, steps, expected, notes.
//
// Why this exists: qa-browser-test's old execution path called parseQaPlan.mjs
// against the raw Jira input plan, which silently truncates scenarios that
// don't conform to strict 4-space indentation. test_progress.md is the
// reviewed-by-user, structured artefact — it is the contract, not the wishlist.

import { summarizeProgressStatuses } from './progressStatus.mjs'
import { parseStatusLine, resolveStatus } from './progressStatusParsing.mjs'
export { UNKNOWN_STATUS } from './progressStatusParsing.mjs'
import { redactParsedPlanAccess } from '../test-plan/planAccessRedaction.mjs'
import { V1_HEADER_RE as HEADER_RE, V2_HEADER_RE, V2_SECTION_KEYS, V2_MARKER_RE,
  isFenceDelimiter, isBlockTerminator, isSectionHeader } from './progressGrammar.mjs'
export { V2_MARKER_RE } from './progressGrammar.mjs'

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

function isScenarioHeader(line) {
  return HEADER_RE.test(line)
}

function isSidComment(line) {
  return SID_RE.test(line.trim())
}

// Fold a freshly-read section body into the section map. Prose Checks must be
// unique. Other fields are last-wins except Status: the FIRST glyph-bearing value
// is authoritative because executors
// append their own **Status:** lines inside a block, and last-wins lets that noise
// outvote what the author wrote.
function foldSection(sectionMap, key, value, rejectDuplicateChecks = false) {
  if (rejectDuplicateChecks && key === 'Checks' && Object.hasOwn(sectionMap, 'Checks')) {
    throw checkpointError('CHECKPOINT_CHECKS_SECTION_DUPLICATE')
  }
  const statusAlreadyAuthored = key === 'Status'
    && sectionMap.Status !== undefined
    && parseStatusLine(sectionMap.Status) !== null
  if (statusAlreadyAuthored) return
  sectionMap[key] = value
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

// ── Task 4 — v2 section parsing (coverage-contract v2) ──────────────────────
//
// Activates ONLY when the document carries the `coverage_contract_version: 2`
// marker (written by testPlanBuilder.mjs's buildTestPlanPromptV2 as an HTML
// comment near the top of the file). Everything below is a wholly separate
// code path from the v1 branch above — V1_SECTION_KEYS and the v1 loop in
// parseTestProgress are never touched by it.

// A check line: `- [ ] \`<check_id>\` ...` — the backtick-quoted check_id is the
// stable anchor updateCheckBoxById (progressMdWriter.mjs) matches on.
const CHECK_LINE_RE = /^\s*-\s*\[(.)\]\s*`([^`]+)`/
const CHECK_GLYPH_STATUS = { ' ': 'pending', x: 'pass', X: 'pass', '!': 'fail', '~': 'blocked' }

/**
 * Pure: does this document declare coverage-contract v2? Detected from the
 * document content alone (never from caller-supplied options) so a v1 file
 * that happens to mention "checks" in prose never accidentally activates v2.
 * Exported (fix A2, Task 3) for the same reason V2_MARKER_RE is.
 */
export function isV2Document(text) {
  return V2_MARKER_RE.test(text)
}

function isScenarioHeaderV2(line) {
  return V2_HEADER_RE.test(line)
}

// Pure: extract `- [ ] \`<check_id>\` ...` lines from a **Checks:** block body.
function parseChecksBlock(body) {
  if (!body || /\(none\)/i.test(body.trim())) return []
  const checks = []
  for (const line of body.split('\n')) {
    const m = line.match(CHECK_LINE_RE)
    if (!m) continue
    const [, box, checkId] = m
    const status = CHECK_GLYPH_STATUS[box] ?? 'pending'
    checks.push({ check_id: checkId, status, done: status === 'pass' })
  }
  return checks
}

function buildScenarioV2(headerLine, sectionMap, onUnknownStatus, options) {
  const header = headerLine.match(V2_HEADER_RE)
  const id = header[1]
  const title = header[2].trim()
  const status = resolveStatus(sectionMap.Status, id, onUnknownStatus)

  return {
    id,
    title,
    status,
    coverage_depth: (sectionMap['Coverage depth'] || '').trim(),
    fixture: (sectionMap.Fixture || '').trim(),
    depends_on: (sectionMap['Depends on'] || '').trim(),
    uses: parseUsesBlock(sectionMap.Uses || ''),
    setup_steps: parseStepsBlock(sectionMap.Setup || ''),
    checks: options.checkpointPresentation ? resolveCheckpointRows({ unitId: id, lines: (sectionMap.Checks || '').split('\n'), presentation: options.checkpointPresentation, expectedCheckIds: options.coverageManifest.checks.filter((c) => c.unit_id === id).map((c) => c.check_id) }) : parseChecksBlock(sectionMap.Checks || ''),
    expected: (sectionMap.Expected || '').trim(),
    notes: (sectionMap.Notes || '').trim(),
  }
}

// Pure: parse every v2 unit section in the document. Mirrors the v1 loop's
// shape (header → section-key-bucketed body → flush) but keyed by
// V2_HEADER_RE/V2_SECTION_KEYS so `**Checks:**`/`**Setup:**` are recognized as
// their own buckets and never fall through into `Uses` or any other section.
function parseScenariosV2(lines, onUnknownStatus, options) {
  const raw = []
  let i = 0
  while (i < lines.length) {
    if (!isScenarioHeaderV2(lines[i])) { i += 1; continue }

    const headerLine = lines[i]
    const sectionMap = {}
    i += 1

    let currentSection = null
    let currentBuf = []

    const flush = () => {
      if (currentSection !== null) {
        foldSection(sectionMap, currentSection, options.checkpointPresentation ? currentBuf.join('\n').replace(/^\n+|\n+$/g, '') : currentBuf.join('\n').replace(/^\s+|\s+$/g, ''), Boolean(options.checkpointPresentation))
      }
      currentSection = null
      currentBuf = []
    }

    let inFence = false
    while (i < lines.length) {
      const line = lines[i]
      const fence = isFenceDelimiter(line)
      if (!inFence && !fence && (isBlockTerminator(line) || (options.checkpointPresentation && /^<!-- unit: \S+ -->$/.test(line)))) break
      if (fence) inFence = !inFence
      const sectionKey = inFence || fence ? null : isSectionHeader(line, V2_SECTION_KEYS)
      if (sectionKey) {
        flush()
        currentSection = sectionKey
        const inline = line.replace(`**${sectionKey}:**`, '').trim()
        if (inline) currentBuf.push(inline)
      } else if (currentSection) {
        currentBuf.push(line)
      }
      i += 1
    }
    flush()

    raw.push(buildScenarioV2(headerLine, sectionMap, onUnknownStatus, options))
  }

  // Deduplicate by id — last entry wins (mirrors the v1 loop's dedup rule).
  const byId = new Map()
  if (options.checkpointPresentation && new Set(raw.map((s) => s.id)).size !== raw.length) throw checkpointError('CHECKPOINT_ROW_DUPLICATE')
  for (const s of raw) byId.set(s.id, s)
  return [...byId.values()]
}

function buildScenario(headerLine, sectionMap, sidOverride = null, onUnknownStatus) {
  const header = headerLine.match(HEADER_RE)
  const id = sidOverride ?? header[1]
  const title = header[2].trim()
  const priority = header[3] || 'P2'

  const usesRaw = sectionMap.Uses || ''
  const stepsRaw = sectionMap.Steps || ''
  const isReferenceOnly = /\(none\)/i.test(stepsRaw.trim())
  const explicitStatus = resolveStatus(sectionMap.Status, id, onUnknownStatus)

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

export function parseTestProgress(markdownText, { onUnknownStatus = 'throw', checkpointPresentation, coverageManifest } = {}) {
  const text = markdownText || ''
  const options = { checkpointPresentation, coverageManifest }
  if (text.includes('checkpoint_presentation_format:') && !text.includes(PRESENTATION_MARKER)) throw checkpointError('CHECKPOINT_PRESENTATION_UNSUPPORTED')
  if ((text.includes(PRESENTATION_MARKER) || checkpointPresentation) && (!checkpointPresentation || !coverageManifest)) throw checkpointError('CHECKPOINT_PRESENTATION_REQUIRED')

  // v2 branch — wholly separate from the v1 loop below; only taken when the
  // document carries the coverage_contract_version: 2 marker (Task 4).
  if (isV2Document(text) || checkpointPresentation) {
    const scenarios = redactParsedPlanAccess(parseScenariosV2(text.split('\n'), onUnknownStatus, options), text)
    return { scenarios, status_summary: summarizeProgressStatuses(scenarios) }
  }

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
        foldSection(sectionMap, currentSection, currentBuf.join('\n').replace(/^\s+|\s+$/g, ''))
      }
      currentSection = null
      currentBuf = []
    }

    let inFence = false
    while (i < lines.length) {
      const line = lines[i]
      const fence = isFenceDelimiter(line)
      if (!inFence && !fence && (isBlockTerminator(line) || isSidComment(line))) break
      if (fence) inFence = !inFence
      const sectionKey = inFence || fence ? null : isSectionHeader(line)
      if (sectionKey) {
        flush()
        currentSection = sectionKey
        const inline = line.replace(`**${sectionKey}:**`, '').trim()
        if (inline) currentBuf.push(inline)
      } else if (currentSection) {
        currentBuf.push(line)
      }
      i += 1
    }
    flush()

    raw.push(buildScenario(headerLine, sectionMap, sidOverride, onUnknownStatus))
  }

  // Deduplicate by id — last entry wins (handles duplicate H3 headers from malformed planner output)
  const byId = new Map()
  for (const s of raw) byId.set(s.id, s)
  const scenarios = redactParsedPlanAccess([...byId.values()], text)

  return {
    scenarios,
    status_summary: summarizeProgressStatuses(scenarios),
  }
}

const TERMINAL = new Set(['pass', 'fail', 'blocked', 'skipped', 'degraded', 'no-result'])

// Pure: combine the freshly-parsed scenarios with the persisted task.scenarios
// so terminal statuses survive re-parse. Returns a new array sorted by parsed order;
// task entries with no matching parsed id are dropped.
export function reconcileScenariosWithTask(parsedScenarios, taskScenarios = []) {
  const taskById = new Map(taskScenarios.map(s => [s.id, s]))
  return parsedScenarios.map(parsed => {
    const taskEntry = taskById.get(parsed.id)
    if (!taskEntry || parsed.credit_status !== undefined) return parsed
    if (TERMINAL.has(taskEntry.status)) {
      return { ...parsed, status: taskEntry.status }
    }
    return parsed
  })
}
