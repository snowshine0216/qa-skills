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
