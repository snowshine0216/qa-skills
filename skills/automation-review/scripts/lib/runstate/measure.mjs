// Phase timings (SPEC-review-run "Measurement"): one run-trace stage record when a phase opens
// and one when it closes (or fails, or is skipped), appended to <runDir>/trace/trace.jsonl through
// lib/run-trace's writer. The record times are the run.json phase times, so the trace and
// review-summary.json `phases` agree. judge and synth open when their manifest is written and
// close in the resume that reads the outputs (they span the dispatch). publish is traced only:
// it runs after the summary is written and is not a summary phase name. handoff (T15) runs after
// publish: it is recorded in run.json phases and the trace, not in review-summary.json. hand
// (T17/T18) opens at `hand` and closes in the `hand-resume` that records the results (it spans the
// dispatch, like judge); the re-render after it is another `render` record.
// The trace lives in its own folder: the writer's loss flag (a run.json beside the trace) then
// never touches the run's own run.json. Tracing never throws and never changes the run.
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildStageRecord } from '../../../../../lib/run-trace/events.mjs'
import { TRACE_FILENAME, appendTraceSync } from '../../../../../lib/run-trace/writer.mjs'

export const TRACE_DIR = 'trace'
export const MEASURED_PHASES = Object.freeze(['gather', 'extract', 'rules', 'judge', 'synth', 'render', 'publish', 'handoff', 'hand'])

export const traceFile = (runDir) => join(runDir, TRACE_DIR, TRACE_FILENAME)

const parseLine = (line) => {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

/** Pure: the stage records of a trace file's text (other kinds and broken lines skipped). */
export const stageRecordsOf = (text) => String(text).split('\n').map(parseLine).filter((r) => r?.kind === 'stage')

/** Pure: an open is the next attempt of its stage; close / fail / skip belong to the latest open. */
export const attemptFor = (records, stage, lifecycle) => {
  const opens = records.filter((r) => r.stage === stage && r.lifecycle === 'open').length
  return lifecycle === 'open' ? opens + 1 : Math.max(opens, 1)
}

/** Pure: the stage record for one phase event. */
export const phaseRecord = ({ runId, stage, lifecycle, at, attempt, reason }) =>
  buildStageRecord({ runId, stage, attempt, timestamp: at, lifecycle, reason })

const readTrace = (runDir) => {
  try {
    return readFileSync(traceFile(runDir), 'utf8')
  } catch {
    return ''
  }
}

/**
 * Append one phase event. I/O edge; never throws.
 * @param {string} runDir
 * @param {{ runId, stage, lifecycle: 'open'|'close'|'fail'|'skip', at: string, reason?: string }} event
 * @returns {{ written: boolean, errors: string[] }}
 */
export const tracePhase = (runDir, event) => {
  try {
    const dir = join(runDir, TRACE_DIR)
    mkdirSync(dir, { recursive: true })
    const attempt = attemptFor(stageRecordsOf(readTrace(runDir)), event.stage, event.lifecycle)
    return appendTraceSync(dir, phaseRecord({ ...event, attempt }))
  } catch (error) {
    return { written: false, errors: [error.message] }
  }
}

/** `(stage, lifecycle, at, reason?) => void` for one run: the phase modules' one-line hook. */
export const phaseTracer = (runDir, runId) => (stage, lifecycle, at, reason) => { tracePhase(runDir, { runId, stage, lifecycle, at, reason }) }
