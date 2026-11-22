// A cost key with no success metric yet (SPEC-verify-areview-cost §4.4: areviewfile, the
// automation-review file stage). Per-run measures work; per-success ones and coverage say why not.
import { describe, expect, it } from 'vitest'
import { METRIC_FUNCTIONS } from '../../lib/metrics/index.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { COST_SKILLS } from '../../lib/metrics/costSkills.mjs'
import { FUNCTIONS } from '../../lib/metrics/functions.mjs'
import { COST_SOURCES, run1, sessionRow } from './costFixtures.mjs'

const ctx = { sources: COST_SOURCES, asOf: '2026-11-30' }
const run = (id, rows) => METRIC_FUNCTIONS[id](rows, ctx)
const RUN = 'automation-review/20261121T0100Z-lib'
const timed = (row, activeMs) => ({ ...row, facts: { ...row.facts, activeMs } })
const sessions = [
  timed(sessionRow('f1', [], { costUsd: 0.6, runs: run1('automation-review-file', RUN), date: '2026-11-21' }), 60000),
  timed(sessionRow('f2', [], { costUsd: 0.4, runs: run1('automation-review-file', `${RUN}b`), date: '2026-11-21' }), 20000),
]

describe('areviewfile: the automation-review file stage has cost but no success metric yet', () => {
  it('is a cost key with runSkill automation-review-file and success null, on the Automation review function', () => {
    expect(COST_SKILLS.find((s) => s.key === 'areviewfile')).toMatchObject({ runSkill: 'automation-review-file', success: null })
    expect(FUNCTIONS.find((f) => f.id === 'automation-review').skills).toContain('areviewfile')
  })

  it('its catalog entries need only the usage source and use the lane dimensions', () => {
    expect(catalogEntry('cost.per-run:areviewfile')).toMatchObject({ kind: 'ratio', stage: 2, requiredSources: ['usage'], optionalSources: [] })
    expect(catalogEntry('cost.per-run:areviewfile').dims).not.toContain('layer')
  })

  it('cost.per-run and time.active-per-run count its sessions per stamped run', () => {
    expect(run('cost.per-run:areviewfile', sessions)).toMatchObject({ state: 'ok', value: 0.5, runs: 2, sessions: 2 })
    expect(run('time.active-per-run:areviewfile', sessions)).toMatchObject({ state: 'ok', value: 40000, runs: 2 })
  })

  it('the per-success measures and coverage read unavailable NO_SUCCESS_METRIC, never 0', () => {
    ;['cost.per-success', 'tokens.per-success', 'time.active-per-success', 'cost.coverage'].forEach((m) =>
      expect(run(`${m}:areviewfile`, sessions)).toMatchObject({ state: 'unavailable', reason: 'NO_SUCCESS_METRIC', value: null }))
  })
})
