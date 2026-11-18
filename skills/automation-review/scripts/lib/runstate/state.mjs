// Pure run state machine (SPEC-review-run "Run folder and state"). Each
// transition returns a new run object; illegal transitions are rejected.

export const RUN_API_VERSION = 'automation-review/v1'

export const STATES = Object.freeze([
  'created', 'gathered', 'extracted', 'decided-by-rules', 'awaiting-judgment', 'judged',
  'synthesized', 'rendered', 'handed-off', 'awaiting-hand', 'hand-done', 're-rendered',
])

// Linear order: every state may only advance to the next one.
const NEXT = Object.freeze(Object.fromEntries(STATES.slice(0, -1).map((s, i) => [s, STATES[i + 1]])))

// TRACER-ONLY (T5): render straight after extract. Replace when rules and judgment
// land (T6/T11) so every run passes through decided-by-rules … synthesized again.
const TRACER_EDGES = Object.freeze([['extracted', 'rendered']])

const isTracerEdge = (from, to) => TRACER_EDGES.some(([a, b]) => a === from && b === to)

export const canTransition = (from, to) => NEXT[from] === to || isTracerEdge(from, to)

export const newRun = ({ runId, profile, reviewDate, timeZone, at }) => Object.freeze({
  apiVersion: RUN_API_VERSION,
  runId,
  profile,
  reviewDate,
  timeZone,
  state: 'created',
  history: [{ state: 'created', at }],
  phases: [],
  versions: { contract: 'qa-review/v1' },
  lock: null,
  errors: [],
})

/** @returns {{ ok: true, run } | { ok: false, error: string }} */
export const transition = (run, to, at) => {
  if (!canTransition(run.state, to)) return { ok: false, error: `illegal transition ${run.state} → ${to}` }
  return { ok: true, run: Object.freeze({ ...run, state: to, history: [...run.history, { state: to, at }] }) }
}

/** New run with extra fields merged (phases, errors, gather records). */
export const withFields = (run, fields) => Object.freeze({ ...run, ...fields })

export const addPhase = (run, phase) => withFields(run, { phases: [...run.phases, phase] })

export const addErrors = (run, errors) => withFields(run, { errors: [...run.errors, ...errors] })
