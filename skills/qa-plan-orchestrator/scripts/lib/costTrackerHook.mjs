#!/usr/bin/env node
// I/O CLI boundary for qa-plan-orchestrator cost tracking.
// Subcommands: start, end, aggregate, suggest, file-issues.
// Fire-and-forget: any failure logs a warning and exits 0 to never fail the
// parent run.sh flow.

import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildStartEvent,
  buildEndEvent,
  aggregateEvents,
} from '../../../../lib/cost-tracker/index.mjs'
import { renderReportMarkdown } from '../../../../lib/cost-tracker/reportBuilder.mjs'
import { collectUsageReportsWithFallback } from '../../../../lib/cost-tracker/usageParser.mjs'
import { estimateTokensFromText } from '../../../../lib/cost-tracker/tokenEstimator.mjs'
import { buildStageFileMap } from './costHookBridge.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

async function readTask(runDir) {
  try {
    const raw = await readFile(join(runDir, 'task.json'), 'utf8')
    return JSON.parse(raw)
  } catch { return {} }
}

async function cmdStartEnd(kind, runDir, stage, attemptArg) {
  if (!stage) return
  const attempt = Number(attemptArg || 1) || 1
  await mkdir(runDir, { recursive: true })
  const path = join(runDir, 'cost_events.jsonl')
  const ts = new Date().toISOString()
  const builder = kind === 'start' ? buildStartEvent : buildEndEvent
  await appendFile(path, JSON.stringify(builder({ stage, attempt, timestamp: ts })) + '\n', 'utf8')
}

async function cmdAggregate(runDir, runId) {
  await mkdir(runDir, { recursive: true })
  const eventsPath = join(runDir, 'cost_events.jsonl')
  let raw = ''
  try { raw = await readFile(eventsPath, 'utf8') } catch { /* empty */ }
  const events = raw.trim().split('\n').filter(Boolean).flatMap((line, idx) => {
    try { return [JSON.parse(line)] }
    catch { console.warn(`[cost-tracker] skipping corrupt events line ${idx + 1}`); return [] }
  })
  const task = await readTask(runDir)
  const featureId = task.feature_id || runId || 'unknown'
  const stageFileMap = buildStageFileMap({ featureId, task })
  const usageReports = await collectUsageReportsWithFallback(runDir, {
    stageFiles: stageFileMap,
    estimator: estimateTokensFromText,
  })
  const report = aggregateEvents({ runId: runId || featureId, events, usageReports })
  await writeFile(join(runDir, 'cost_report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8')
  await writeFile(join(runDir, 'cost_report.md'), renderReportMarkdown(report), 'utf8')
}

async function main() {
  try {
    const [sub, runDir, ...rest] = process.argv.slice(2)
    if (!sub || !runDir) return
    if (sub === 'start' || sub === 'end') {
      await cmdStartEnd(sub, runDir, rest[0], rest[1])
      return
    }
    if (sub === 'aggregate') {
      const runIdIdx = rest.indexOf('--run-id')
      const runId = runIdIdx !== -1 ? rest[runIdIdx + 1] : undefined
      await cmdAggregate(runDir, runId)
      return
    }
    // suggest + file-issues are added in the next task.
  } catch (err) {
    console.warn(`[cost-tracker] non-fatal warning: ${err.message}`)
  }
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main()
}

export { cmdAggregate, cmdStartEnd } // for testability if we add Node-level tests later
