// Step windows from a run's trace.jsonl records — PURE.
//
// Each 'open' pairs with the next close/fail/skip of the same stage; a step
// opened again after it closed gets a second window. A close with no open and a
// repeated open of a step that is already open are ignored.

const CLOSED_STATUS = Object.freeze({ close: 'ok', fail: 'failed', skip: 'skipped' })

const isStageRecord = (r) => r?.kind === 'stage' && typeof r.stage === 'string' && typeof r.ts === 'string'

const openStep = (state, r) => {
  if (Object.hasOwn(state.openAt, r.stage)) return state
  const step = { name: r.stage, openedAt: r.ts, closedAt: null, status: 'open' }
  return { steps: [...state.steps, step], openAt: { ...state.openAt, [r.stage]: state.steps.length } }
}

const closeStep = (state, r, status) => {
  if (!Object.hasOwn(state.openAt, r.stage)) return state
  const at = state.openAt[r.stage]
  const { [r.stage]: _closed, ...stillOpen } = state.openAt
  const steps = state.steps.map((s, i) => (i === at ? { ...s, closedAt: r.ts, status } : s))
  return { steps, openAt: stillOpen }
}

const apply = (state, r) => {
  if (!isStageRecord(r)) return state
  if (r.lifecycle === 'open') return openStep(state, r)
  const status = CLOSED_STATUS[r.lifecycle]
  return status ? closeStep(state, r, status) : state
}

export const stepsFromTrace = (records) => records.reduce(apply, { steps: [], openAt: {} }).steps
