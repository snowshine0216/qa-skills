#!/usr/bin/env node
// I/O CLI boundary: appends start/end events to cost_events.jsonl and aggregates into cost_report.{json,md}.
// Called from run.sh as `node costTrackerHook.mjs {start|end|aggregate} <runDir> [stage|args]`.
// Fire-and-forget: any failure logs a warning and exits 0 to never fail the parent stage.

import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildStartEvent, buildEndEvent, aggregateEvents } from '../../../../lib/cost-tracker/index.mjs'
import { renderReportMarkdown } from '../../../../lib/cost-tracker/reportBuilder.mjs'
import { collectUsageReports } from '../../../../lib/cost-tracker/usageParser.mjs'

// Canonical map of stage → file that might hold its ## Usage block or usage sidecar.
// Missing entries default to "not_reported"; add here as prompts migrate.
const STAGE_USAGE_FILES = {
  dependency_classification: 'dependency_classification.md',
  test_plan: 'test_plan_agent_output.md',
  review: 'review_result.md',
  final_report: 'final_report.md',
}

async function main() {
  try {
    const [sub, runDir, ...rest] = process.argv.slice(2)
    if (!sub || !runDir) return
    try {
      await mkdir(runDir, { recursive: true })
    } catch {
      // If mkdir fails (e.g. unwritable parent), log and exit 0 — fire-and-forget.
      return
    }

    const eventsPath = join(runDir, 'cost_events.jsonl')
    const ts = new Date().toISOString()

    if (sub === 'start') {
      const stage = rest[0]
      if (!stage) return
      await appendFile(eventsPath, JSON.stringify(buildStartEvent({ stage, attempt: 1, timestamp: ts })) + '\n', 'utf8')
      return
    }
    if (sub === 'end') {
      const stage = rest[0]
      if (!stage) return
      await appendFile(eventsPath, JSON.stringify(buildEndEvent({ stage, attempt: 1, timestamp: ts })) + '\n', 'utf8')
      return
    }
    if (sub === 'aggregate') {
      const runIdIdx = rest.indexOf('--run-id')
      const runId = (runIdIdx !== -1 ? rest[runIdIdx + 1] : undefined) || 'unknown'
      let raw = ''
      try { raw = await readFile(eventsPath, 'utf8') } catch { /* empty run */ }
      const events = raw.trim().split('\n').filter(Boolean).flatMap((l, i) => {
        try { return [JSON.parse(l)] } catch { console.warn(`[cost-tracker] skipping corrupt events line ${i + 1}`); return [] }
      })
      const usageReports = await collectUsageReports(runDir, { stageFiles: STAGE_USAGE_FILES })
      const report = aggregateEvents({ runId, events, usageReports })
      await writeFile(join(runDir, 'cost_report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8')
      await writeFile(join(runDir, 'cost_report.md'), renderReportMarkdown(report), 'utf8')
      return
    }
  } catch (err) {
    console.warn(`[cost-tracker] non-fatal warning: ${err.message}`)
  }
}

main()
