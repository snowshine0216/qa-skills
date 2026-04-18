// I/O: replay step-tick + status-summary updates against an existing test_progress.md
// using the on-disk scenario_result_<id>.json artifacts. Used by --reconcile-progress
// to bring already-completed runs (e.g. BCIN-2681) up to date with the new schema.

import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { updateScenarioStepBoxes, updateScenarioStatus, updateStatusSummary, hasNonPendingStepBox } from './progressMdWriter.mjs'

const STATUS_LABEL = {
  pass: '✅ Pass',
  fail: '❌ Fail',
  blocked: '🚫 Blocked',
}

export async function reconcileProgress(runDir) {
  const progressPath = join(runDir, 'test_progress.md')
  let md
  try { md = await readFile(progressPath, 'utf8') } catch { return { scenariosUpdated: 0, reason: 'no-progress-md' } }

  const entries = await readdir(runDir)
  const resultFiles = entries.filter(f => /^scenario_result_scenario-\d+\.json$/.test(f)).sort()

  const counts = { pass: 0, fail: 0, blocked: 0, pending: 0 }
  let scenariosUpdated = 0

  for (const file of resultFiles) {
    const result = JSON.parse(await readFile(join(runDir, file), 'utf8'))
    if (!result.scenario_id) continue
    if (hasNonPendingStepBox(md, result.scenario_id)) {
      // Already reconciled — count toward totals but don't re-tick boxes.
      const status = ['pass', 'fail', 'blocked'].includes(result.status) ? result.status : 'blocked'
      counts[status] = (counts[status] || 0) + 1
      scenariosUpdated += 1
      continue
    }
    // Unknown statuses (degraded/error/typos) map to `blocked` — preserves the
    // "did not pass" signal without silently claiming success. Matches HANDOFF
    // Next Step #2 (don't coerce unknown → pass).
    const status = ['pass', 'fail', 'blocked'].includes(result.status) ? result.status : 'blocked'
    counts[status] = (counts[status] || 0) + 1
    md = updateScenarioStepBoxes(md, result.scenario_id, {
      status,
      stepsTotal: result.steps_total ?? 0,
      stepsPass: result.steps_pass ?? 0,
    })
    md = updateScenarioStatus(md, result.scenario_id, STATUS_LABEL[status])
    scenariosUpdated += 1
  }

  // Pending = total scenarios in the file minus those we just updated.
  const totalAnchors = (md.match(/^### scenario-\d+\b/gm) || []).length
  counts.pending = Math.max(0, totalAnchors - scenariosUpdated)

  md = updateStatusSummary(md, {
    total: totalAnchors,
    completed: counts.pass,
    failed: counts.fail,
    blocked: counts.blocked,
    pending: counts.pending,
  })

  await writeFile(progressPath, md, 'utf8')
  return { scenariosUpdated, counts }
}
