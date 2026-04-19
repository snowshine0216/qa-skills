#!/usr/bin/env node
// I/O CLI boundary: appends start/end events to cost_events.jsonl and aggregates
// into cost_report.{json,md}. Called from run.sh as
// `node costTrackerHook.mjs {start|end|aggregate} <runDir> [stage|args]`.
// Fire-and-forget: any failure logs a warning and exits 0.

import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  buildStartEvent,
  buildEndEvent,
  aggregateEvents,
} from '../../../../lib/cost-tracker/index.mjs'
import { renderReportMarkdown } from '../../../../lib/cost-tracker/reportBuilder.mjs'
import { collectUsageReportsWithFallback } from '../../../../lib/cost-tracker/usageParser.mjs'
import { estimateTokensFromText } from '../../../../lib/cost-tracker/tokenEstimator.mjs'
import { buildStageFileMap } from './costHookBridge.mjs'

async function readTask(runDir) {
  try {
    const raw = await readFile(join(runDir, 'task.json'), 'utf8')
    return JSON.parse(raw)
  } catch { return {} }
}

async function main() {
  try {
    const [sub, runDir, ...rest] = process.argv.slice(2)
    if (!sub || !runDir) return
    try {
      await mkdir(runDir, { recursive: true })
    } catch {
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
        try { return [JSON.parse(l)] }
        catch { console.warn(`[cost-tracker] skipping corrupt events line ${i + 1}`); return [] }
      })
      const task = await readTask(runDir)
      const stageFiles = buildStageFileMap({ runDir, task })
      const usageReports = await collectUsageReportsWithFallback(runDir, {
        stageFiles,
        estimator: estimateTokensFromText,
      })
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
