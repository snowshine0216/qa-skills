#!/usr/bin/env node
// I/O CLI boundary for qa-plan-orchestrator cost tracking.
// Subcommands: open, close, fail (lifecycle), start, end, aggregate, suggest, file-issues.
// Fire-and-forget: any failure logs a warning and exits 0 to never fail the
// parent run.sh flow.

import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  buildStartEvent,
  buildEndEvent,
  aggregateEvents,
} from '../../../../../lib/cost-tracker/index.mjs'
import {
  buildCloseEvent,
  buildFailEvent,
  buildOpenEvent,
  shouldRecordClose,
  shouldRecordOpen,
} from '../../../../../lib/cost-tracker/lifecycle.mjs'
import { renderReportMarkdown } from '../../../../../lib/cost-tracker/reportBuilder.mjs'
import { collectUsageReportsWithFallback } from '../../../../../lib/cost-tracker/usageParser.mjs'
import { estimateTokensFromText } from '../../../../../lib/cost-tracker/tokenEstimator.mjs'
import { buildSuggestionManifest } from '../../../../../lib/cost-tracker/suggestionManifest.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { runGithubIssuesStage } from '../../../../../lib/github-issue-creator/stageRunner.mjs'
import { buildStageFileMap } from './costHookBridge.mjs'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { hasSuggestionCompletion, suggestionArtifactReadiness, tracePhase7Output } from './suggestionArtifactTrace.mjs'
import { OrchestratorSpawnSignal, runSingleAgent } from '../spawnAgents.mjs'
import {
  readTask,
  readEvents,
  appendEvent,
  readPhase4aBreakdown,
  readRunUsage,
  parseRunId,
} from './costTrackerHookRunDir.mjs'

async function cmdLifecycle(kind, runDir, stage, attemptArg, message = '') {
  if (!stage) return
  const attempt = Number(attemptArg || 1) || 1
  const timestamp = new Date().toISOString()
  const events = await readEvents(runDir)

  if (kind === 'open') {
    if (!shouldRecordOpen(events, stage, attempt)) return
    await appendEvent(runDir, buildOpenEvent({ stage, attempt, timestamp }))
    return
  }

  if (kind === 'close') {
    if (!shouldRecordClose(events, stage, attempt)) return
    await appendEvent(runDir, buildCloseEvent({ stage, attempt, timestamp }))
    return
  }

  if (kind === 'fail') {
    if (!shouldRecordClose(events, stage, attempt)) return
    await appendEvent(runDir, buildFailEvent({ stage, attempt, timestamp, error: message }))
  }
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
  const runUsage = await readRunUsage(runDir)
  const report = aggregateEvents({ runId: runId || featureId, events, usageReports, runUsage, phase4aBreakdown: await readPhase4aBreakdown(runDir) })
  await writeFile(join(runDir, 'cost_report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8')
  await writeFile(join(runDir, 'cost_report.md'), renderReportMarkdown(report), 'utf8')
}

async function cmdSuggest(runDir, runId) {
  // Idempotent: if the suggester has already written its output, don't
  // re-emit SPAWN_MANIFEST — otherwise run.sh would loop forever on resume.
  const suggestionsPath = join(runDir, 'improvement_suggestions.md')
  const readiness = await suggestionArtifactReadiness(runDir, suggestionsPath)
  if (readiness === 'unreadable') return

  const manifest = buildSuggestionManifest({
    skillName: 'qa-plan-orchestrator',
    runId: runId || 'unknown',
    costReportRelPath: 'cost_report.json',
    finalReportRelPath: 'qa_plan_final.md',
    outputRelPath: 'improvement_suggestions.md',
  })
  const request = dispatchOf(manifest.requests[0])
  const prompt = `${request.args.task}\n\nRun directory: ${runDir}\nResolve every relative input path against this directory and write the final output to ${suggestionsPath}.`
  if (readiness === 'present') {
    if (!await hasSuggestionCompletion(runDir, suggestionsPath)) {
      await runSingleAgent('improvement-suggester', prompt, suggestionsPath, {
        phaseId: 'phase7', runDir, agentName: request.agentName,
      })
    }
    await tracePhase7Output(runDir, suggestionsPath)
    process.stdout.write(`SUGGESTIONS_READY: ${suggestionsPath}\n`)
    return
  }

  const manifestPath = join(runDir, 'suggestion_manifest.json')
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8')
  await tracePhase7Output(runDir, manifestPath)
  await runSingleAgent('improvement-suggester', prompt, suggestionsPath, {
    phaseId: 'phase7', runDir, agentName: request.agentName,
  })
}

async function cmdFileIssues(runDir, runId, { dryRun }) {
  const envVars = {
    skip: 'FQPO_AUTO_SKIP_ISSUES',
    force: 'FQPO_FORCE_FILE_ISSUES',
    selection: 'FQPO_GH_ISSUE_SELECTION',
  }
  await runGithubIssuesStage({
    runId: runId || 'unknown',
    runDir,
    runReportRelPath: 'qa_plan_final.md',
    dryRun,
    envVars,
    selectionInput: undefined, // use env/TTY prompt
  })
}

async function main() {
  try {
    const [sub, runDir, ...rest] = process.argv.slice(2)
    if (!sub || !runDir) return
    if (sub === 'open' || sub === 'close' || sub === 'fail') {
      await cmdLifecycle(sub, runDir, rest[0], rest[1], rest.slice(2).join(' '))
      return
    }
    if (sub === 'start' || sub === 'end') {
      await cmdStartEnd(sub, runDir, rest[0], rest[1])
      return
    }
    if (sub === 'aggregate') {
      await cmdAggregate(runDir, parseRunId(rest))
      return
    }
    if (sub === 'suggest') {
      await cmdSuggest(runDir, parseRunId(rest))
      return
    }
    if (sub === 'file-issues') {
      await cmdFileIssues(runDir, parseRunId(rest), { dryRun: rest.includes('--dry-run') })
      return
    }
  } catch (err) {
    if (err instanceof OrchestratorSpawnSignal) {
      process.stdout.write(`SPAWN_MANIFEST: ${err.manifestPath}\n`)
      return
    }
    console.warn(`[cost-tracker] non-fatal warning: ${err.message}`)
  }
}

if (isMainModule(import.meta.url)) {
  main()
}

export { cmdAggregate, cmdStartEnd, cmdSuggest, cmdFileIssues, cmdLifecycle }
