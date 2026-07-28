// Pure: parse a structured test_progress.md (produced by qa-test-planner) into
// scenarios with title, priority, status, uses, steps, expected, notes.
//
// Why this exists: qa-browser-test's old execution path called parseQaPlan.mjs
// against the raw Jira input plan, which silently truncates scenarios that
// don't conform to strict 4-space indentation. test_progress.md is the
// reviewed-by-user, structured artefact — it is the contract, not the wishlist.

import { summarizeProgressStatuses } from './progressStatus.mjs'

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

// A glyph is required: the planner authors statuses with one, while an executor's
// appended log writes bare `**Status:** PASS`. The glyph is what separates an
// authored verdict from noise, so matching on the word alone would let the noise win.
//
// Anchored at the START of the body (`^`). The body absorbs the lines under it and
// those lines name other statuses in prose, so matching anywhere let a mentioned
// glyph outrank the authored one. Position alone is not enough either — a retest
// note naturally names the OLD verdict first ("Was ✅ Pass on 783; now ❌ Fail on
// 784"), which reads as a pass. The verdict is what the body OPENS with; a body
// opening with prose has no authored verdict and is rejected, never guessed at.
//
// `️?` on every glyph: the emoji variation selector is invisible, and the
// macOS picker emits it. Requiring it on ⚠️ while omitting it from ⛔ meant a
// hand-edited `⛔️ Blocked` or a plain `⚠ Degraded` would wedge a run.
const STATUS_GLYPHS = [
  { re: /^⏳️?\s*Pending/i, status: 'pending' },
  { re: /^🔄️?\s*In Progress/i, status: 'in_progress' },
  { re: /^✅️?\s*Pass(ed)?/i, status: 'pass' },
  { re: /^❌️?\s*Fail(ed)?/i, status: 'fail' },
  // Three glyphs have been authored for Blocked over time: ⛔ by the planner, 🚫 by
  // progressReconciler.mjs's STATUS_LABEL, 🚧 by hand in retest notes. All mean blocked.
  { re: /^⛔️?\s*Blocked/i, status: 'blocked' },
  { re: /^🚫️?\s*Blocked/i, status: 'blocked' },
  { re: /^🚧️?\s*Blocked/i, status: 'blocked' },
  { re: /^⏭️?\s*Skipped/i, status: 'skipped' },
  { re: /^⚠️?\s*Degraded/i, status: 'degraded' },
  { re: /^🟡️?\s*Partial/i, status: 'degraded' },
  { re: /^📝️?\s*Reference/i, status: 'reference' },
  { re: /^⚪️?\s*No Result/i, status: 'no-result' },
]

// A fenced block's contents are sample text, not document structure. An Expected:
// block quoting exported markdown routinely contains a `## Heading`, and treating
// that as a block terminator truncates the scenario — the executor then receives no
// Expected and no Notes and cannot judge it at all.
const FENCE_RE = /^\s*(?:```|~~~)/

function isFenceDelimiter(line) {
  return FENCE_RE.test(line)
}

const SECTION_KEYS = ['Status', 'Uses', 'Steps', 'Expected', 'Notes']

// Any H2/H3 heading closes the current scenario block. Executors append their own
// sections (`## Manual Execution`, `### Appendix`) below the authored scenarios;
// without this the last block runs to EOF and absorbs every line of that log.
// Both scenario headers (v1 `### scenario-NN — …` and v2 `### <unit-id> — …`) are
// themselves H3s, so this subsumes the header checks it replaces.
const BLOCK_TERMINATOR_RE = /^#{2,3}\s/

function isBlockTerminator(line) {
  return BLOCK_TERMINATOR_RE.test(line)
}

function isScenarioHeader(line) {
  return HEADER_RE.test(line)
}

function isSidComment(line) {
  return SID_RE.test(line.trim())
}

function isSectionHeader(line, keys = SECTION_KEYS) {
  for (const key of keys) {
    if (line.startsWith(`**${key}:**`)) return key
  }
  return null
}

// Returns null — not a default — when the body does not OPEN with a known glyph, so
// callers can tell an authored verdict from text this parser must not guess at.
// Every pattern is `^`-anchored, so at most one can match.
//
// Only the FIRST line is the verdict; the lines under it are notes. And the verdict
// word must END the verdict: if a letter or digit follows it, the word is part of a
// longer phrase ("✅ Pass criteria not met — ❌ Fail"), which is prose that happens to
// start with a glyph, not a verdict. Punctuation may follow — real statuses carry
// notes like "🟡 Partial (2026-05-18 retest…)" or "❌ Fail — expected ✅ Pass".
function parseStatusLine(body) {
  if (typeof body !== 'string' || body.length === 0) return null
  const firstLine = body.trimStart().split('\n')[0]
  for (const { re, status } of STATUS_GLYPHS) {
    const match = firstLine.match(re)
    if (!match) continue
    const rest = firstLine.slice(match[0].length).trim()
    return rest.length === 0 || /^[^\p{L}\p{N}]/u.test(rest) ? status : null
  }
  return null
}

const STATUS_VOCABULARY = '⏳ Pending, 🔄 In Progress, ✅ Pass, ❌ Fail, ⛔/🚧 Blocked, ⏭️ Skipped, ⚠️ Degraded, 🟡 Partial, 📝 Reference, ⚪ No Result'

// An unrecognized Status is a defect in the document, not a pending scenario.
// Defaulting it to 'pending' hands the scenario back to a browser lane and re-runs
// work the author already settled — a parse failure silently becoming unplanned
// execution. Reject it by name so the plan gets fixed instead.
//
// `onUnknownStatus: 'degrade'` is for read-only consumers (showStatus,
// reproReportBuilder). They never dispatch, so the harm above cannot occur there,
// and they are exactly what you reach for when a run already looks wrong — crashing
// them on a settled run helps nobody. UNKNOWN_STATUS is deliberately not 'pending',
// so a degraded read can never make a scenario eligible for dispatch.
export const UNKNOWN_STATUS = 'unknown'

function resolveStatus(rawStatus, id, onUnknownStatus) {
  if (!rawStatus) return 'pending'
  const status = parseStatusLine(rawStatus)
  if (status !== null) return status
  if (onUnknownStatus === 'degrade') return UNKNOWN_STATUS
  throw new Error(
    `${id}: unrecognized **Status:** ${JSON.stringify(rawStatus)} — expected one of: ${STATUS_VOCABULARY}`,
  )
}

// Fold a freshly-read section body into the section map. Last-wins for every key
// except Status, where the FIRST glyph-bearing value is authoritative: executors
// append their own **Status:** lines inside a block, and last-wins lets that noise
// outvote what the author wrote.
function foldSection(sectionMap, key, value) {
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
// code path from the v1 branch above — SECTION_KEYS and the v1 loop in
// parseTestProgress are never touched by it.

// Exported (fix A2, Task 3) so the fail-closed v2-manifest guard (executionStage.mjs's
// runExecution entry, progressReconciler.mjs's reconcile entry) can detect the same
// v2 signal this parser detects, without duplicating the marker pattern.
export const V2_MARKER_RE = /coverage_contract_version:\s*2\b/
// Unit-keyed heading: `### <execution_unit_id> — <title>`. Unlike the v1
// HEADER_RE (which anchors on `scenario-\d+` specifically), the v2 unit id is
// `<source-id>--<Surface>--<mode>` (executionUnitId.mjs) — a single
// whitespace-free token, so `\S+` captures it exactly with no ambiguity.
const V2_HEADER_RE = /^### (\S+) — (.+)$/
const V2_SECTION_KEYS = ['Status', 'Uses', 'Coverage depth', 'Fixture', 'Depends on', 'Setup', 'Checks', 'Expected', 'Notes']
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

function buildScenarioV2(headerLine, sectionMap, onUnknownStatus) {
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
    checks: parseChecksBlock(sectionMap.Checks || ''),
    expected: (sectionMap.Expected || '').trim(),
    notes: (sectionMap.Notes || '').trim(),
  }
}

// Pure: parse every v2 unit section in the document. Mirrors the v1 loop's
// shape (header → section-key-bucketed body → flush) but keyed by
// V2_HEADER_RE/V2_SECTION_KEYS so `**Checks:**`/`**Setup:**` are recognized as
// their own buckets and never fall through into `Uses` or any other section.
function parseScenariosV2(lines, onUnknownStatus) {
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
        foldSection(sectionMap, currentSection, currentBuf.join('\n').replace(/^\s+|\s+$/g, ''))
      }
      currentSection = null
      currentBuf = []
    }

    let inFence = false
    while (i < lines.length) {
      const line = lines[i]
      const fence = isFenceDelimiter(line)
      if (!inFence && !fence && isBlockTerminator(line)) break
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

    raw.push(buildScenarioV2(headerLine, sectionMap, onUnknownStatus))
  }

  // Deduplicate by id — last entry wins (mirrors the v1 loop's dedup rule).
  const byId = new Map()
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

export function parseTestProgress(markdownText, { onUnknownStatus = 'throw' } = {}) {
  const text = markdownText || ''

  // v2 branch — wholly separate from the v1 loop below; only taken when the
  // document carries the coverage_contract_version: 2 marker (Task 4).
  if (isV2Document(text)) {
    const scenarios = parseScenariosV2(text.split('\n'), onUnknownStatus)
    return { scenarios, status_summary: summarizeProgressStatuses(scenarios) }
  }

  // v1 branch — UNCHANGED from before Task 4. Every existing test in this
  // file exercises this exact code path (none of the fixtures above carry the
  // v2 marker), which is the regression proof that v1 parsing/output is
  // byte-identical to before v2 support was added.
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
  const scenarios = [...byId.values()]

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
    if (!taskEntry) return parsed
    if (TERMINAL.has(taskEntry.status)) {
      return { ...parsed, status: taskEntry.status }
    }
    return parsed
  })
}
