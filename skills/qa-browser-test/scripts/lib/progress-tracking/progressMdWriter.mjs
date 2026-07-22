// Pure + I/O: helpers for in-place updates to test_progress.md.
//
// Stage 4 (subagent) writes the initial test_progress.md with deterministic section anchors.
// Stages 6 and 7 update specific rows/sections in place using these helpers.

import { readFile, writeFile } from 'node:fs/promises'

// Anchor patterns used for in-place updates.
// Stage 4 must write these exact section headers so downstream stages can find them.
const PREREQ_ANCHOR_STANDALONE = '### Standalone Files'
const PREREQ_ANCHOR_STRATEGY = '### Strategy Objects'
const SCENARIO_ANCHOR_PREFIX = '### scenario-'

/**
 * Pure: update a standalone file row's Created column.
 * Finds the row by name and replaces ⏳ with ✅.
 *
 * @param {string} md   - Full test_progress.md content
 * @param {string} name - File name (e.g., "test_prompt_3col.csv")
 * @returns {string} Updated markdown
 */
export function updateStandaloneFileStatus(md, name) {
  // Match table row: | name | path | ⏳ |
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(`(\\| ${escaped} \\| [^|]+ \\|) ⏳ (\\|)`, 'm')
  return md.replace(pattern, '$1 ✅ $2')
}

/**
 * Pure: update a strategy object row's Created column.
 * Finds the row by name and replaces ⏳ with ✅.
 *
 * @param {string} md   - Full test_progress.md content
 * @param {string} name - Object name (e.g., "QA-AttrQual-Category-Dashboard")
 * @returns {string} Updated markdown
 */
export function updateStrategyObjectStatus(md, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Strategy objects table: | name | type | env | ⏳ |
  const pattern = new RegExp(`(\\| ${escaped} \\| [^|]+ \\| [^|]+ \\|) ⏳ (\\|)`, 'm')
  return md.replace(pattern, '$1 ✅ $2')
}

/**
 * Pure: update a scenario's status line.
 * Finds the **Status:** line under the scenario anchor and replaces it.
 *
 * @param {string} md         - Full test_progress.md content
 * @param {string} scenarioId - Scenario ID (e.g., "scenario-01")
 * @param {string} status     - New status emoji + text (e.g., "✅ Pass")
 * @returns {string} Updated markdown
 */
export function updateScenarioStatus(md, scenarioId, status) {
  // Find the scenario anchor and update the **Status:** line after it.
  const anchor = `${SCENARIO_ANCHOR_PREFIX}${scenarioId.replace('scenario-', '')}`
  const anchorIdx = md.indexOf(anchor)
  if (anchorIdx === -1) return md

  const statusPattern = /\*\*Status:\*\* .+/
  const afterAnchor = md.slice(anchorIdx)
  const updated = afterAnchor.replace(statusPattern, `**Status:** ${status}`)
  return md.slice(0, anchorIdx) + updated
}

const STEP_BOX_PATTERN = /^(\s*\d+\.\s)\[\s\](\s.*)$/

const STEP_GLYPH = {
  pass: '[x]',
  fail: '[!]',
  blocked: '[~]',
}

/**
 * Pure: tick step-level checkboxes for one scenario block.
 *
 * Scope: changes apply only between the scenario's anchor and the next anchor
 *   `\n### scenario-` (or end of file). Other scenarios are not touched.
 *
 * Rules (driven by scenario_result_<id>.json fields):
 *   status='pass'    → first stepsPass boxes become [x] (= stepsTotal in practice)
 *   status='fail'    → first stepsPass boxes [x], next step [!], rest left [ ]
 *   status='blocked' → first stepsPass boxes [x], next step [~], rest left [ ]
 *
 * @param {string} md
 * @param {string} scenarioId           e.g. 'scenario-04'
 * @param {{ status: 'pass'|'fail'|'blocked', stepsTotal: number, stepsPass: number }} opts
 * @returns {string}
 */
export function updateScenarioStepBoxes(md, scenarioId, opts) {
  const num = scenarioId.replace('scenario-', '').padStart(2, '0')
  const anchorRegex = new RegExp(`^### scenario-${num}\\b`, 'm')
  const anchorMatch = md.match(anchorRegex)
  if (!anchorMatch) return md
  const startIdx = anchorMatch.index
  const nextAnchor = md.slice(startIdx + anchorMatch[0].length).search(/\n### scenario-/)
  const endIdx = nextAnchor === -1 ? md.length : startIdx + anchorMatch[0].length + nextAnchor
  const before = md.slice(0, startIdx)
  const block = md.slice(startIdx, endIdx)
  const after = md.slice(endIdx)

  const passGlyph = STEP_GLYPH.pass
  const markerGlyph = opts.status === 'fail' ? STEP_GLYPH.fail
                    : opts.status === 'blocked' ? STEP_GLYPH.blocked
                    : null

  const lines = block.split('\n')
  let stepIdx = 0
  const out = []
  for (const line of lines) {
    const m = line.match(STEP_BOX_PATTERN)
    if (!m) { out.push(line); continue }
    stepIdx += 1
    if (stepIdx <= opts.stepsPass) {
      out.push(`${m[1]}${passGlyph}${m[2]}`)
    } else if (markerGlyph && stepIdx === opts.stepsPass + 1) {
      out.push(`${m[1]}${markerGlyph}${m[2]}`)
    } else {
      out.push(line)
    }
  }
  return before + out.join('\n') + after
}

/**
 * Pure: rewrite the `## Status Summary` block.
 * - Replaces existing `- Total:`, `- Completed:`, `- Failed:`, `- Pending:` lines.
 * - Inserts `- Blocked: N` after `- Failed:` when absent (legacy files).
 * Leaves any other content under the heading untouched.
 */
export function updateStatusSummary(md, counts) {
  const headingIdx = md.indexOf('## Status Summary')
  if (headingIdx === -1) return md
  const nextHeading = md.slice(headingIdx + 1).search(/^## /m)
  const blockEnd = nextHeading === -1 ? md.length : headingIdx + 1 + nextHeading
  const before = md.slice(0, headingIdx)
  let block = md.slice(headingIdx, blockEnd)
  const after = md.slice(blockEnd)

  block = block
    .replace(/^- Total: .*$/m, `- Total: ${counts.total}`)
    .replace(/^- Completed: .*$/m, `- Completed: ${counts.completed}`)
    .replace(/^- Failed: .*$/m, `- Failed: ${counts.failed}`)
    .replace(/^- Pending: .*$/m, `- Pending: ${counts.pending}`)

  if (!/^- Blocked: /m.test(block)) {
    block = block.replace(/^(- Failed: .*$)/m, `$1\n- Blocked: ${counts.blocked}`)
  } else {
    block = block.replace(/^- Blocked: .*$/m, `- Blocked: ${counts.blocked}`)
  }
  return before + block + after
}

/**
 * I/O: update a standalone file's created status in test_progress.md.
 *
 * @param {string} mdPath - Absolute path to test_progress.md
 * @param {string} name   - File name
 */
export async function updatePrereqStatus(mdPath, name) {
  const md = await readFile(mdPath, 'utf8')
  const updated = updateStandaloneFileStatus(md, name)
  await writeFile(mdPath, updated, 'utf8')
}

/**
 * I/O: update a strategy object's created status in test_progress.md.
 *
 * @param {string} mdPath - Absolute path to test_progress.md
 * @param {string} name   - Object name
 */
export async function updateObjectStatus(mdPath, name) {
  const md = await readFile(mdPath, 'utf8')
  const updated = updateStrategyObjectStatus(md, name)
  await writeFile(mdPath, updated, 'utf8')
}

/**
 * I/O: update a scenario's status in test_progress.md.
 *
 * @param {string} mdPath     - Absolute path to test_progress.md
 * @param {string} scenarioId - Scenario ID
 * @param {string} status     - New status text (e.g., "✅ Pass", "❌ Fail")
 */
export async function updateScenarioStatusInFile(mdPath, scenarioId, status) {
  const md = await readFile(mdPath, 'utf8')
  const updated = updateScenarioStatus(md, scenarioId, status)
  await writeFile(mdPath, updated, 'utf8')
}

/**
 * Pure: tick a matrix build-inventory row's Built column by object id.
 * Matches `| <id> | <kind> | <parent> | ⏳ |` and replaces the glyph with ✅.
 * No-op when the id is not present. Legacy prereq-row updaters are untouched.
 */
export function updateMatrixObjectRow(md, objectId) {
  const escaped = objectId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(`(\\| ${escaped} \\| [^|]+ \\| [^|]+ \\|) ⏳ (\\|)`, 'm')
  return md.replace(pattern, '$1 ✅ $2')
}

/**
 * I/O: tick step-level checkboxes for one scenario block in test_progress.md.
 *
 * @param {string} mdPath               - Absolute path to test_progress.md
 * @param {string} scenarioId           - Scenario ID (e.g., "scenario-04")
 * @param {{ status: 'pass'|'fail'|'blocked', stepsTotal: number, stepsPass: number }} opts
 */
export async function updateScenarioStepBoxesInFile(mdPath, scenarioId, opts) {
  const md = await readFile(mdPath, 'utf8')
  await writeFile(mdPath, updateScenarioStepBoxes(md, scenarioId, opts), 'utf8')
}

/**
 * I/O: rewrite the `## Status Summary` block in test_progress.md.
 *
 * @param {string} mdPath - Absolute path to test_progress.md
 * @param {{ total: number, completed: number, failed: number, blocked: number, pending: number }} counts
 */
export async function updateStatusSummaryInFile(mdPath, counts) {
  const md = await readFile(mdPath, 'utf8')
  await writeFile(mdPath, updateStatusSummary(md, counts), 'utf8')
}

// ── Task 4 — check-id-addressed updates (coverage-contract v2) ─────────────

// Same glyph convention as STEP_GLYPH above (pass/fail/blocked -> x/!/~),
// reused here so a check's checkbox state reads identically to a step's.
const CHECK_ID_GLYPH = { pass: 'x', fail: '!', blocked: '~' }

/**
 * Pure: update EXACTLY the `**Checks:**` line carrying `checkId`, by content —
 * never by position (first-N). The check_id is backtick-quoted in the line
 * (`- [ ] \`<checkId>\` ...`), so a target id that happens to be a text prefix
 * of a sibling id (e.g. "abc" vs "abcdef") never cross-matches: the closing
 * backtick bounds the match exactly.
 *
 * @param {string} md
 * @param {string} checkId
 * @param {'pass'|'fail'|'blocked'} status
 * @returns {string} Updated markdown (unchanged when checkId is not found)
 */
export function updateCheckBoxById(md, checkId, status) {
  const escaped = checkId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const glyph = CHECK_ID_GLYPH[status] ?? ' '
  const pattern = new RegExp(`^(\\s*-\\s*)\\[.\\](\\s*\`${escaped}\`.*)$`, 'm')
  return md.replace(pattern, `$1[${glyph}]$2`)
}

/**
 * Pure: does the scenario's block already contain a non-pending step marker?
 * Used by progressReconciler to skip already-reconciled scenarios so a second
 * run is a no-op.
 *
 * @param {string} md
 * @param {string} scenarioId
 * @returns {boolean}
 */
export function hasNonPendingStepBox(md, scenarioId) {
  const num = scenarioId.replace('scenario-', '').padStart(2, '0')
  const anchorRegex = new RegExp(`^### scenario-${num}\\b`, 'm')
  const anchorMatch = md.match(anchorRegex)
  if (!anchorMatch) return false
  const startIdx = anchorMatch.index
  const nextAnchor = md.slice(startIdx + anchorMatch[0].length).search(/\n### scenario-/)
  const endIdx = nextAnchor === -1 ? md.length : startIdx + anchorMatch[0].length + nextAnchor
  const block = md.slice(startIdx, endIdx)
  return /\[[x!~]\]/.test(block)
}
