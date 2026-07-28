#!/usr/bin/env node
// The attempt a trace record is keyed on, derived from events.jsonl.
//
// NOT invented here. The completeness gate joins its two independent channels —
// the pipeline and events.jsonl — on `<stage>::<attempt>`, so a trace that
// numbered its own attempts would report every stage as untraced on a run where
// nothing went wrong. This is qa-browser-test's counterpart to
// qa-plan-orchestrator's resolveTraceAttempt, and it answers off the same file
// the gate reads.
//
// ONLY `start` and `end` count. events.jsonl also carries `spawn`,
// `scenario_start`, `progress`, `review_dispatched` and more, and their
// `attempt` fields mean different things — `review_dispatched.attempt` counts
// dispatch rounds PER DIGEST. Reading one of those as a stage attempt invents an
// attempt that never ran.
//
// Also a CLI, because run.sh names its per-stage log `<stage>-r<attempt>.log`
// and a log filed under a different number than the trace record cannot be
// joined to it.
import { normalizeAttempt } from '../../../../../lib/cost-tracker/lifecycle.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'

const LIFECYCLE_KINDS = new Set(['start', 'end'])

/** Pure: the highest lifecycle attempt recorded for `stage`, or 1. */
export function stageAttemptFrom(events, stage) {
  const rows = Array.isArray(events) ? events : []
  let highest = 1
  for (const event of rows) {
    if (!event || event.stage !== stage || !LIFECYCLE_KINDS.has(event.kind)) continue
    const attempt = normalizeAttempt(event.attempt)
    if (attempt > highest) highest = attempt
  }
  return highest
}

/**
 * I/O: the same answer, read off `<runDir>/events.jsonl`.
 *
 * Never throws. Instrumentation that fails a stage is worse than instrumentation
 * that is missing, so an absent, unreadable or corrupt events file answers 1 —
 * which is also the attempt every such run actually has.
 */
export async function resolveStageAttempt(runDir, stage) {
  try {
    return stageAttemptFrom(await readEvents(runDir), stage)
  } catch {
    return 1
  }
}

async function main(argv = process.argv.slice(2)) {
  const [runDir, stage] = argv
  if (!runDir || !stage) {
    console.error('Usage: stageAttempt.mjs <run-dir> <stage>')
    process.exit(1)
  }
  process.stdout.write(String(await resolveStageAttempt(runDir, stage)))
}

if (isMainModule(import.meta.url)) {
  main()
}
