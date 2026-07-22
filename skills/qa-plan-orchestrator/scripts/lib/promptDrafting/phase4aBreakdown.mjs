/**
 * Pure function: build per-subcategory timing metrics for a Phase 4a draft.
 *
 * Estimation formula: estimated_duration_ms for each subcategory is proportional
 * to its scenario_count relative to the total scenario count across all subcategories.
 * Uses the largest-remainder method so that sum(estimated_duration_ms) === totalDurationMs
 * exactly, with no floating-point accumulation error.
 *
 * Accuracy caveat: assumes uniform time-per-scenario. Does not account for
 * scenario complexity, step depth, or agent think-time variation. Intended
 * for relative comparison and bottleneck triage, not as a precise per-subcategory SLA.
 *
 * @param {string} draft          - Raw text of the Phase 4a output draft
 * @param {number} totalDurationMs - Measured Phase 4a wall-clock duration in ms
 * @returns {Array<{subcategory: string, scenario_count: number, line_count: number,
 *                  byte_count: number, estimated_duration_ms: number}>}
 */

import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { findLatestPhaseDraftPath } from '../draftPaths/draftPathResolver.mjs'

function bulletIndent(line) {
  return (line.match(/^\s*/) || [''])[0].length
}

/**
 * Distribute `totalMs` across `weights` using the largest-remainder method.
 * Guarantees sum(result) === totalMs exactly.
 * When all weights are zero, distributes evenly (floor(totalMs/n) each, +1
 * to the first `totalMs % n` buckets).
 * When totalDurationMs === 0, returns all zeros regardless of weights.
 */
function distributeMs(weights, totalMs) {
  const total = weights.reduce((s, w) => s + w, 0)
  if (total === 0) {
    const n = weights.length
    const base = Math.floor(totalMs / n)
    const rem = totalMs - base * n
    return weights.map((_, i) => base + (i < rem ? 1 : 0))
  }
  const fracs = weights.map(w => (w / total) * totalMs)
  const floors = fracs.map(Math.floor)
  const remainder = totalMs - floors.reduce((a, b) => a + b, 0)
  const order = fracs
    .map((f, i) => ({ i, frac: f - Math.floor(f) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i)
  for (let k = 0; k < remainder; k++) floors[order[k].i]++
  return floors
}

export function buildPhase4aBreakdown(draft, totalDurationMs) {
  if (!draft || typeof draft !== 'string') return []

  const lines = draft.split('\n')
  const blocks = []
  let current = null

  for (const line of lines) {
    if (!/^\s*[-*] /.test(line)) continue
    const indent = bulletIndent(line)
    if (indent === 0) {
      const title = line.replace(/^\s*[-*]\s+/, '').trim()
      current = { title, lines: [] }
      blocks.push(current)
    } else if (current) {
      current.lines.push(line)
    }
  }

  if (blocks.length === 0) return []

  // Scenario lines sit at indent 4 within the subcategory block.
  // Phase 4a uses a two-level structure: subcategory (indent 0) → scenario (indent 4).
  // Convention: the LLM is instructed to use 4-space indentation for scenario bullets.
  // If the draft uses a different indent unit (2-space, tab), scenario_count will be 0.
  const rows = blocks.map(({ title, lines: blockLines }) => {
    const scenarioCount = blockLines.filter(l => bulletIndent(l) === 4).length
    const blockText = blockLines.join('\n')
    return {
      subcategory: title,
      scenario_count: scenarioCount,
      line_count: blockLines.length,
      byte_count: Buffer.byteLength(blockText, 'utf8'),
    }
  })

  const durations = distributeMs(rows.map(r => r.scenario_count), totalDurationMs)
  return rows.map((row, i) => ({ ...row, estimated_duration_ms: durations[i] }))
}

// Moved from runPhase.mjs (batch-8, postValidate domain seam) — the sole I/O
// wrapper around buildPhase4aBreakdown, natural fit alongside it. Exported so
// tests and post-phase hooks can write the Phase 4a subcategory breakdown.
// Reads the latest phase4a draft from runDir, computes per-subcategory metrics,
// and writes phase4a_subcategory_breakdown.json. No-ops silently when the
// draft is missing.
export async function writePhase4aBreakdown(_featureId, runDir, totalDurationMs) {
  const draftPath = await findLatestPhaseDraftPath(runDir, 'phase4a')
  if (!draftPath) return
  const draft = await readFile(draftPath, 'utf8').catch(() => '')
  if (!draft) return
  const breakdown = buildPhase4aBreakdown(draft, totalDurationMs)
  await writeFile(join(runDir, 'phase4a_subcategory_breakdown.json'), JSON.stringify(breakdown, null, 2), 'utf8')
}
