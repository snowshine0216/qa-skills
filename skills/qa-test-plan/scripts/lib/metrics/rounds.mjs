// qa-test-plan round windows from trace.jsonl records (SPEC-plan-run-metrics M2) — PURE.
//
// A plan round is one owner-review cycle. Round 1 is all work up to the first
// owner-review gate close; each later round runs from the previous gate's close
// to the next gate's close, so a round's window is (start, end] with start null
// (open-ended) for round 1. Any closing lifecycle (close, fail, skip) ends a
// round. A gate still open, or never opened after the last close, means the
// round is in progress and it is NOT returned.
//
// Per round: `stage` is 'detailed' when a 'detailed' window opened inside the
// round, else 'skeleton'. `decision`/`reason` come from the `decision` field and
// the reason of the first owner-decision step record (lib/run-trace/cli/stage.mjs)
// that follows the gate close record (ts >= its closedAt) before the next stage
// record in trace order; null/null when absent. `minutes` is parsed
// from the gate close reason "owner-minutes:<n>", else null (never 0 for
// unknown). `stageWindows` are the stage windows overlapping the round, clipped
// to it, including the gate window. Times compare by Date.parse.

import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'

const GATE = 'owner-review'
const CLOSING = new Set(['close', 'fail', 'skip'])
const MINUTES = /^owner-minutes:(\d+(?:\.\d+)?)$/

const ms = (iso) => Date.parse(iso)
const isStageRecord = (r) => r?.kind === 'stage' && typeof r.stage === 'string' && typeof r.ts === 'string'
const isDecision = (r) => r?.kind === 'step' && r.stage === GATE && r.name === 'owner-decision'

const isGateClose = (gate) => (r) =>
  isStageRecord(r) && r.stage === GATE && CLOSING.has(r.lifecycle) && r.ts === gate.closedAt

const parseMinutes = (reason) => {
  const match = typeof reason === 'string' ? MINUTES.exec(reason) : null
  return match ? Number(match[1]) : null
}

const decisionAfter = (records, closeAt, closedAt) => {
  const rest = records.slice(closeAt + 1)
  const stop = rest.findIndex(isStageRecord)
  const scope = stop === -1 ? rest : rest.slice(0, stop)
  const step = scope.find((r) => isDecision(r) && typeof r.ts === 'string' && ms(r.ts) >= ms(closedAt))
  return step ? { decision: step.decision ?? null, reason: step.reason ?? null } : { decision: null, reason: null }
}

const overlaps = (start, end) => (w) =>
  ms(w.openedAt) <= ms(end) && (w.closedAt === null || start === null || ms(w.closedAt) > ms(start))

const clip = (start, end) => (w) => ({
  name: w.name,
  openedAt: start !== null && ms(w.openedAt) < ms(start) ? start : w.openedAt,
  closedAt: w.closedAt === null || ms(w.closedAt) > ms(end) ? end : w.closedAt,
  status: w.status,
})

const openedInside = (start, end) => (w) =>
  (start === null || ms(w.openedAt) > ms(start)) && ms(w.openedAt) <= ms(end)

const buildRound = (records, windows) => (gate, i, gates) => {
  const start = i === 0 ? null : gates[i - 1].closedAt
  const end = gate.closedAt
  const closeAt = records.findIndex(isGateClose(gate))
  const inRound = windows.filter(overlaps(start, end))
  return {
    n: i + 1,
    start,
    end,
    gate: { openedAt: gate.openedAt, closedAt: gate.closedAt, status: gate.status },
    stage: inRound.some((w) => w.name === 'detailed' && openedInside(start, end)(w)) ? 'detailed' : 'skeleton',
    ...decisionAfter(records, closeAt, end),
    minutes: parseMinutes(records[closeAt]?.reason),
    stageWindows: inRound.map(clip(start, end)),
  }
}

export const planRounds = (traceRecords) => {
  const records = Array.isArray(traceRecords) ? traceRecords : []
  const windows = stepsFromTrace(records)
  const gates = windows.filter((w) => w.name === GATE && w.closedAt !== null)
  return gates.map(buildRound(records, windows))
}

export const roundIndexAt = (rounds, isoTs) => {
  const t = ms(isoTs)
  const round = rounds.find((r) => (r.start === null || t > ms(r.start)) && t <= ms(r.end))
  return round ? round.n : null
}
