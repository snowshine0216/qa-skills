// Run-directory read/append adapters for costTrackerHook.mjs (batch-1
// decomposition). Each function reads (or appends to) exactly one of the run
// dir's own artifacts — task.json, cost_events.jsonl,
// phase4a_subcategory_breakdown.json, run_usage.{json,md} — and keeps the
// same "absent/corrupt degrades quietly, does not throw" shape it always had.
// costTrackerHook.mjs's fire-and-forget "always exit 0" contract is enforced
// by ITS OWN top-level catch in main(), not by anything here; these adapters
// are relocated unchanged, not restructured.
import { appendFile, readFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { collectUsageReportsWithFallback } from '../../../../../lib/cost-tracker/usageParser.mjs'

export async function readTask(runDir) {
  try {
    const raw = await readFile(join(runDir, 'task.json'), 'utf8')
    return JSON.parse(raw)
  } catch { return {} }
}

export async function readEvents(runDir) {
  const eventsPath = join(runDir, 'cost_events.jsonl')
  let raw = ''
  try { raw = await readFile(eventsPath, 'utf8') } catch { return [] }
  return raw.trim().split('\n').filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)] } catch { return [] }
  })
}

export async function appendEvent(runDir, event) {
  await mkdir(runDir, { recursive: true })
  await appendFile(join(runDir, 'cost_events.jsonl'), JSON.stringify(event) + '\n', 'utf8')
}

export async function readPhase4aBreakdown(runDir) {
  try {
    const raw = await readFile(join(runDir, 'phase4a_subcategory_breakdown.json'), 'utf8')
    return JSON.parse(raw)
  } catch { return null }
}

// Parse an optional run-level usage capture (run_usage.{json,md}) into the
// { source, tokens } shape aggregateEvents merges into run-level totals. Mirrors
// lib/strategy-test/costRecordingCli.collectRunUsage. Absent file → null, so
// run_usage stays null with no regression for runtimes that emit no run-level
// capture (the prior behavior of every qa-plan-orchestrator run). (BCIN-8324 #1)
export async function readRunUsage(runDir) {
  const reports = await collectUsageReportsWithFallback(runDir, {
    stageFiles: { run_usage: { candidates: ['run_usage.json', 'run_usage.md'], attempt: 1 } },
    allowAgentUsageBlocks: false,
  })
  if (!reports[0]) return null
  return { source: reports[0].source, tokens: reports[0].tokens }
}

export function parseRunId(rest) {
  const idx = rest.indexOf('--run-id')
  return idx !== -1 ? rest[idx + 1] : undefined
}
