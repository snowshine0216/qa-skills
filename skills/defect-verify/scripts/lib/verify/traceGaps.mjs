// Pure: what a run's trace is missing (SPEC-verify-metrics V4). A stage counts as present when the trace
// has any window for it, whatever its status (ok, failed, skipped, or still open).
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'
import { NO_ENV, SKIPPED } from './taskMetrics.mjs'

const FULL = Object.freeze(['read-ticket', 'build-inclusion', 'case-list', 'approve-cases', 'browser-confirm', 'verdict', 'approve-verdict', 'comment', 'apply'])
// An auto-mode run has no human gate (auto-mode A1): no approve-cases or approve-verdict. Any other mode
// (interactive, or a legacy run without mode.json) expects them. A NOT_TESTABLE run expects the same stages as
// the other verdicts (V3.5); browser-confirm may be recorded as skipped. A NO_ENV run (V5) expects what SKIPPED does.
const HUMAN_GATES = Object.freeze(['approve-cases', 'approve-verdict'])
const AUTO = Object.freeze(FULL.filter((s) => !HUMAN_GATES.includes(s)))
const SKIPPED_STAGES = Object.freeze(['read-ticket', 'build-inclusion'])

// Each artifact and the stage that writes it, in warning order.
const ARTIFACT_STAGES = Object.freeze([
  ['comment.json', 'comment'], ['comment-receipt.json', 'comment'], ['apply.json', 'apply'],
  ['cases.json', 'case-list'], ['inclusion.json', 'build-inclusion'],
])
const SCREENSHOTS = Object.freeze({ file: 'screenshots/', stage: 'browser-confirm' })

/** The stages a run with this agent_verdict, in this mode (auto | interactive), should have traced. */
export const expectedStages = (verdict, mode) => {
  if (verdict === SKIPPED || verdict === NO_ENV) return [...SKIPPED_STAGES]
  return [...(mode === 'auto' ? AUTO : FULL)]
}

const presentStages = (trace) => new Set(stepsFromTrace(trace ?? []).map((s) => s.name))

/** trace, verdict, mode → { trace_complete: 0|1, stages_missing: count } for the record context. */
export const traceGaps = ({ trace, verdict, mode }) => {
  const present = presentStages(trace)
  const missing = expectedStages(verdict, mode).filter((name) => !present.has(name)).length
  return { trace_complete: missing === 0 ? 1 : 0, stages_missing: missing }
}

/** trace, files (names present in the run folder), screenshots (image count) → [{ file, stage }] without a stage. */
export const artifactGaps = ({ trace, files, screenshots }) => {
  const present = presentStages(trace)
  const named = new Set(files)
  const gaps = ARTIFACT_STAGES.filter(([file, stage]) => named.has(file) && !present.has(stage)).map(([file, stage]) => ({ file, stage }))
  return screenshots > 0 && !present.has(SCREENSHOTS.stage) ? [...gaps, { ...SCREENSHOTS }] : gaps
}

export const renderGapWarning = ({ file, stage }) => `defect-verify warning: ${file} exists but no ${stage} step was recorded\n`
