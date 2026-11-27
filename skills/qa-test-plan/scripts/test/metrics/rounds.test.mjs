// qa-test-plan round windows (SPEC-plan-run-metrics M2): one round per owner-review cycle.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readTraceFile } from '../../../../../lib/run-trace/reportIo.mjs'
import { planRounds, roundIndexAt } from '../../lib/metrics/rounds.mjs'
import { main as stageCli } from '../../stage.mjs'

const at = (minute) => `2026-11-24T10:${String(minute).padStart(2, '0')}:00.000Z`
const stage = (minute, name, lifecycle, reason = null) =>
  ({ schema_version: 1, kind: 'stage', ts: at(minute), stage: name, lifecycle, reason, error: null })
// The shape lib/run-trace/cli/stage.mjs writes: status ok, the decision in its own field.
const decision = (minute, value, reason = null) =>
  ({ kind: 'step', ts: at(minute), stage: 'owner-review', name: 'owner-decision', status: 'ok', reason, decision: value })
const window = (name, opened, closed, status = 'ok') =>
  ({ name, openedAt: at(opened), closedAt: closed === null ? null : at(closed), status })

const oneRound = [
  stage(1, 'sources', 'open'), stage(2, 'sources', 'close'),
  stage(3, 'draft', 'open'), stage(4, 'draft', 'close'),
  stage(5, 'owner-review', 'open'), stage(9, 'owner-review', 'close', 'owner-minutes:7'),
]

const threeCycles = [
  stage(1, 'draft', 'open'), stage(2, 'draft', 'close'),
  stage(3, 'owner-review', 'open'), stage(4, 'owner-review', 'close'),
  decision(4, 'changes-requested', 'tighten AC-3'),
  stage(5, 'draft', 'open'), stage(6, 'draft', 'close'),
  stage(7, 'owner-review', 'open'), stage(8, 'owner-review', 'close', 'owner-minutes:2.5'),
  decision(8, 'approved'),
  stage(10, 'detailed', 'open'), stage(12, 'detailed', 'close'),
  stage(13, 'owner-review', 'open'), stage(15, 'owner-review', 'fail'),
]

describe('planRounds', () => {
  it('returns one round ending at the first gate close', () => {
    expect(planRounds(oneRound)).toEqual([{
      n: 1,
      start: null,
      end: at(9),
      gate: { openedAt: at(5), closedAt: at(9), status: 'ok' },
      stage: 'skeleton',
      decision: null,
      reason: null,
      minutes: 7,
      stageWindows: [window('sources', 1, 2), window('draft', 3, 4), window('owner-review', 5, 9)],
    }])
  })

  it('splits three review cycles and marks the cycle with a detailed stage', () => {
    const rounds = planRounds(threeCycles)
    expect(rounds.map(({ n, start, end, stage: s }) => ({ n, start, end, s }))).toEqual([
      { n: 1, start: null, end: at(4), s: 'skeleton' },
      { n: 2, start: at(4), end: at(8), s: 'skeleton' },
      { n: 3, start: at(8), end: at(15), s: 'detailed' },
    ])
    expect(rounds[2].gate).toEqual({ openedAt: at(13), closedAt: at(15), status: 'failed' })
    expect(rounds[2].stageWindows).toEqual([window('detailed', 10, 12), window('owner-review', 13, 15, 'failed')])
  })

  it('reads decision and reason from the owner-decision step after the gate close', () => {
    const rounds = planRounds(threeCycles)
    expect(rounds.map(({ decision: d, reason }) => ({ d, reason }))).toEqual([
      { d: 'changes-requested', reason: 'tighten AC-3' },
      { d: 'approved', reason: null },
      { d: 'failed', reason: null },
    ])
  })

  it('derives decision failed / skipped from a gate that closed with fail / skip and no owner-decision step', () => {
    const skipped = [stage(1, 'owner-review', 'open'), stage(2, 'owner-review', 'skip')]
    expect(planRounds(skipped)[0]).toMatchObject({ decision: 'skipped', reason: null })
    const failed = [stage(1, 'owner-review', 'open'), stage(2, 'owner-review', 'fail')]
    expect(planRounds(failed)[0]).toMatchObject({ decision: 'failed', reason: null })
  })

  it('an explicit owner-decision step after a fail / skip close still wins', () => {
    const explicit = [stage(1, 'owner-review', 'open'), stage(2, 'owner-review', 'fail'), decision(2, 'rejected', 'wrong feature')]
    expect(planRounds(explicit)[0]).toMatchObject({ decision: 'rejected', reason: 'wrong feature' })
  })

  it('keeps decision null for a plain close with no owner-decision step', () => {
    expect(planRounds(oneRound)[0].decision).toBeNull()
  })

  it('ignores an owner-decision step written after the next stage record', () => {
    const late = [...oneRound, stage(10, 'detailed', 'open'), decision(11, 'approved', 'late')]
    expect(planRounds(late)[0]).toMatchObject({ decision: null, reason: null })
  })

  it('reports minutes only from an owner-minutes close reason, else null', () => {
    const rounds = planRounds(threeCycles)
    expect(rounds.map((r) => r.minutes)).toEqual([null, 2.5, null])
    const odd = [stage(1, 'owner-review', 'open'), stage(2, 'owner-review', 'close', 'owner-minutes:abc')]
    expect(planRounds(odd)[0].minutes).toBeNull()
  })

  it('clips a stage window spanning a gate boundary into both rounds', () => {
    const spanning = [
      stage(1, 'model-run', 'open'),
      stage(2, 'owner-review', 'open'), stage(3, 'owner-review', 'skip'),
      stage(4, 'owner-review', 'open'), stage(5, 'model-run', 'close'), stage(6, 'owner-review', 'close'),
    ]
    const [first, second] = planRounds(spanning)
    expect(first.gate.status).toBe('skipped')
    expect(first.stageWindows).toEqual([window('model-run', 1, 3), window('owner-review', 2, 3, 'skipped')])
    expect(second.stageWindows).toEqual([window('model-run', 3, 5), window('owner-review', 4, 6)])
  })

  it('does not return a round whose gate is still open', () => {
    const open = [...oneRound, stage(10, 'detailed', 'open'), stage(11, 'detailed', 'close'), stage(12, 'owner-review', 'open')]
    const rounds = planRounds(open)
    expect(rounds).toHaveLength(1)
    expect(roundIndexAt(rounds, at(11))).toBeNull()
  })

  it('returns no rounds before any gate closes', () => {
    expect(planRounds([stage(1, 'draft', 'open'), stage(2, 'draft', 'close')])).toEqual([])
    expect(planRounds([])).toEqual([])
  })

  it('ignores non-stage records and garbage lines', () => {
    const noisy = [null, 'garbage', 42, {}, { kind: 'usage', ts: at(3) }, { kind: 'stage', stage: 'draft' }, ...oneRound]
    expect(planRounds(noisy)).toEqual(planRounds(oneRound))
  })

  it('does not mutate its input', () => {
    const input = structuredClone(threeCycles)
    planRounds(input)
    expect(input).toEqual(threeCycles)
  })
})

describe('roundIndexAt', () => {
  const rounds = planRounds(threeCycles)

  it('places a timestamp in the round whose (start, end] holds it', () => {
    expect(roundIndexAt(rounds, '2026-01-01T00:00:00.000Z')).toBe(1)
    expect(roundIndexAt(rounds, at(4))).toBe(1)
    expect(roundIndexAt(rounds, '2026-11-24T10:04:00.001Z')).toBe(2)
    expect(roundIndexAt(rounds, at(8))).toBe(2)
    expect(roundIndexAt(rounds, at(14))).toBe(3)
  })

  it('returns null after the last closed round or for no rounds', () => {
    expect(roundIndexAt(rounds, at(16))).toBeNull()
    expect(roundIndexAt([], at(1))).toBeNull()
  })
})

describe('planRounds on a trace written by the stage wrapper', () => {
  it('reads back the decision, the reason and the minutes the CLI wrote', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qtp-rounds-'))
    try {
      expect(stageCli(['--run-dir', dir, '--stage', 'owner-review', '--open'], { now: at(1) }).code).toBe(0)
      const close = ['--stage', 'owner-review', '--close', '--minutes', '5', '--decision', 'changes-requested', '--reason', 'split AC-2 in two']
      expect(stageCli(['--run-dir', dir, ...close], { now: at(6) }).code).toBe(0)
      const [round] = planRounds(readTraceFile(dir).records)
      expect(round).toMatchObject({ n: 1, end: at(6), decision: 'changes-requested', reason: 'split AC-2 in two', minutes: 5 })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
