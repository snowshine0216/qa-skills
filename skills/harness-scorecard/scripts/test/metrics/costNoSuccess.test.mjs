// A cost key with no success metric yet (SPEC-verify-areview-cost §4.4: areviewfile, the
// automation-review file stage). Per-run measures work; per-success ones and coverage say why not.
// areviewfile is an adopted key (SPEC D6): it reads the file-kind attempts of task-metric records.
import { describe, expect, it } from 'vitest'
import { METRIC_FUNCTIONS } from '../../lib/metrics/index.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { COST_SKILLS } from '../../lib/metrics/costSkills.mjs'
import { FUNCTIONS } from '../../lib/metrics/functions.mjs'
import { COST_SOURCES } from './costFixtures.mjs'
import { attempt, tm } from './taskMetricFixtures.mjs'

const ctx = { sources: COST_SOURCES, asOf: '2026-11-30' }
const run = (id, rows) => METRIC_FUNCTIONS[id](rows, ctx)
// Two review records, each with a file attempt (kind `file`): 0.6 s over 60 s and 0.4 over 20 s.
const sessions = [
  tm('f1', { attempts: [attempt(1, 'judge', 9, 1), attempt(2, 'file', 0.6, 60)] }),
  tm('f2', { runId: 'grid:2026-11-27', attempts: [attempt(1, 'file', 0.4, 20)] }),
]

describe('areviewfile: the automation-review file stage has cost but no success metric yet', () => {
  it('is a cost key with runSkill automation-review-file and success null, on the Automation review function', () => {
    expect(COST_SKILLS.find((s) => s.key === 'areviewfile')).toMatchObject({ runSkill: 'automation-review-file', success: null })
    expect(FUNCTIONS.find((f) => f.id === 'automation-review').skills).toContain('areviewfile')
  })

  it('its catalog entries need only the taskmetrics source and use the lane dimensions (plus pipeline, platform version and attempt)', () => {
    expect(catalogEntry('cost.per-run:areviewfile')).toMatchObject({ kind: 'ratio', stage: 2, requiredSources: ['taskmetrics'], optionalSources: [] })
    expect(catalogEntry('cost.per-run:areviewfile').dims).not.toContain('layer')
  })

  // T43B: the elapsed figure is the wall time (wallMs); the records carry no step AI time, so AI time is not reported.
  it('cost.per-run and the wall time of time.active-per-run sum the file attempts per run', () => {
    expect(run('cost.per-run:areviewfile', sessions)).toMatchObject({ state: 'ok', value: 0.5, runs: 2 })
    expect(run('time.active-per-run:areviewfile', sessions)).toMatchObject({ state: 'unavailable', reason: 'TIME_NOT_REPORTED', wallMs: 80000, runs: 2 })
  })

  it('the per-success measures and coverage read unavailable NO_SUCCESS_METRIC, never 0', () => {
    ;['cost.per-success', 'tokens.per-success', 'time.active-per-success', 'cost.coverage'].forEach((m) =>
      expect(run(`${m}:areviewfile`, sessions)).toMatchObject({ state: 'unavailable', reason: 'NO_SUCCESS_METRIC', value: null }))
  })
})
