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
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { normalizeAttempt } from '../../../../../lib/cost-tracker/lifecycle.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'

const LIFECYCLE_KINDS = new Set(['start', 'end'])

// A SECOND, read-only reader for events.jsonl, and the duplication is
// deliberate. eventsLogger owns writing the file and its reader is async
// because it composes with the commit lock; several converted B3 sites are
// SYNCHRONOUS and must stay that way — promoting a best-effort cleanup to a
// promise changes caller behaviour, the one thing instrumentation may not do.
// Parsing is line-per-JSON with bad lines skipped, exactly as there.
function readEventsSync(runDir) {
  let text
  try {
    text = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
  } catch {
    return []
  }
  return text.split('\n').flatMap((line) => {
    if (!line.trim()) return []
    try { return [JSON.parse(line)] } catch { return [] }
  })
}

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
 * Pure: the stage that has a `start` and no matching `end`, or null.
 *
 * Latest open wins. A cross-cutting utility — a session close, a lock release —
 * has no stage of its own, and a step record needs one (schema.mjs requires a
 * non-empty stage). Reading it off the same file the gate reads is the only
 * answer that is not a guess; when nothing is open, the answer is null and the
 * caller says so explicitly rather than picking the last stage that ran.
 */
export function openStageFrom(events) {
  const rows = Array.isArray(events) ? events : []
  const open = []
  for (const event of rows) {
    if (!event || !event.stage || !LIFECYCLE_KINDS.has(event.kind)) continue
    const key = `${event.stage}::${normalizeAttempt(event.attempt)}`
    if (event.kind === 'start') open.push({ key, stage: event.stage })
    if (event.kind === 'end') {
      const index = open.findIndex((entry) => entry.key === key)
      if (index !== -1) open.splice(index, 1)
    }
  }
  return open.length > 0 ? open[open.length - 1].stage : null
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

/** I/O: the currently-open stage, or null. Never throws, for the same reason. */
export async function resolveOpenStage(runDir) {
  try {
    return openStageFrom(await readEvents(runDir))
  } catch {
    return null
  }
}

/** Synchronous twins, for the sync converted sites. Same answers, same guarantees. */
export const resolveStageAttemptSync = (runDir, stage) => stageAttemptFrom(readEventsSync(runDir), stage)
export const resolveOpenStageSync = (runDir) => openStageFrom(readEventsSync(runDir))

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
