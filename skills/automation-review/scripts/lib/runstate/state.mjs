// Pure run state machine (SPEC-review-run "Run folder and state"). Each
// transition returns a new run object; illegal transitions are rejected.

export const RUN_API_VERSION = 'automation-review/v1'

export const STATES = Object.freeze([
  'created', 'gathered', 'extracted', 'decided-by-rules', 'awaiting-judgment', 'awaiting-repair', 'judged',
  'awaiting-synthesis', 'synthesized', 'rendered', 'handed-off', 'awaiting-hand', 'hand-done', 're-rendered',
])

// Linear order: every state may only advance to the next one.
const NEXT = Object.freeze(Object.fromEntries(STATES.slice(0, -1).map((s, i) => [s, STATES[i + 1]])))

// Render straight after the rules, skipping judgment. Legal only for `run --no-judge`
// and for a run whose rules left nothing pending; every other run passes through
// awaiting-judgment (execute.mjs decides which).
const SKIP_JUDGMENT_EDGES = Object.freeze([['decided-by-rules', 'rendered']])

// Judgment (T12): awaiting-judgment → awaiting-repair → judged is the one repair round
// (linear above); when every judge output is valid, the run goes straight to judged.
const ALL_VALID_EDGES = Object.freeze([['awaiting-judgment', 'judged']])

// Synthesis (T13) is linear above: judged → awaiting-synthesis → synthesized → rendered. A
// missing or invalid synth output still reaches synthesized (pattern notes unavailable); a
// rules-only run (skip-judgment edge) has no synthesis.

const EXTRA_EDGES = Object.freeze([...SKIP_JUDGMENT_EDGES, ...ALL_VALID_EDGES])

const isExtraEdge = (from, to) => EXTRA_EDGES.some(([a, b]) => a === from && b === to)

export const canTransition = (from, to) => NEXT[from] === to || isExtraEdge(from, to)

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
