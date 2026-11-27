// The thinking effort of the records a function or a skill counts (SPEC-nft-tab-layout L5). Pure.
import { describe, expect, it } from 'vitest'
import { effortSummary, functionEffort, skillEffort } from '../../lib/ui/thinkingEfforts.mjs'
import { attempt, tm } from '../metrics/taskMetricFixtures.mjs'

const withEffort = (a, effort) => ({ ...a, thinking_effort: effort })
const plan = (key, attempts, date = '2026-11-26') => tm(key, { skill: 'qa-test-plan', type: 'plan_round', date, attempts })
const run = (key, attempts) => tm(key, { skill: 'qa-test-run', type: 'test_run', attempts })

describe('effortSummary', () => {
  it('known: the distinct levels of every attempt, low to high, and k of n records carrying one', () => {
    const rows = [plan('a', [withEffort(attempt(1, 'session', 1), 'xhigh')]), plan('b', [withEffort(attempt(1, 'session', 1), 'high/xhigh')])]
    expect(effortSummary(rows)).toEqual({ levels: ['high', 'xhigh'], k: 2, n: 2 })
  })

  it('mixed: a record with no effort counts in n only; a level outside the known scale sorts after it', () => {
    const rows = [
      plan('a', [withEffort(attempt(1, 'session', 1), 'max'), attempt(2, 'session', 1)]),
      plan('b', [attempt(1, 'session', 1)]),
      plan('c', [withEffort(attempt(1, 'session', 1), 'turbo/low')]),
    ]
    expect(effortSummary(rows)).toEqual({ levels: ['low', 'max', 'turbo'], k: 2, n: 3 })
  })

  it('unknown: no record carries an effort, or there is no record', () => {
    expect(effortSummary([plan('a', [attempt(1, 'session', 1)])])).toEqual({ levels: [], k: 0, n: 1 })
    expect(effortSummary([])).toEqual({ levels: [], k: 0, n: 0 })
  })
})

describe('functionEffort and skillEffort', () => {
  const rows = [
    plan('p1', [withEffort(attempt(1, 'session', 1), 'high')]),
    plan('p-old', [withEffort(attempt(1, 'session', 1), 'low')], '2026-10-01'),
    run('r1', [attempt(1, 'session', 1)]),
    tm('dv', { skill: 'defect-verify', type: 'defect_verification', attempts: [withEffort(attempt(1, 'verify', 1), 'medium')] }),
  ]
  const filter = { from: '2026-11-01', to: '2026-11-30' }

  it('a function reads the records its Spend counts, inside the filter', () => {
    expect(functionEffort({ id: 'new-feature-test' }, rows, { filter })).toEqual({ levels: ['high'], k: 1, n: 2 })
    expect(functionEffort({ id: 'new-feature-test' }, rows, { filter: {} })).toEqual({ levels: ['low', 'high'], k: 2, n: 3 })
  })

  it('a skill reads the records of its cost key; a function with no task source has none', () => {
    expect(skillEffort('plan', rows, { filter })).toEqual({ levels: ['high'], k: 1, n: 1 })
    expect(skillEffort('run', rows, { filter })).toEqual({ levels: [], k: 0, n: 1 })
    expect(functionEffort({ id: 'formal-verification' }, rows, { filter })).toEqual({ levels: [], k: 0, n: 0 })
  })

  it('an automation-review skill counts only the attempts that pay it', () => {
    const review = tm('rv', { attempts: [withEffort(attempt(1, 'judge', 1), 'low'), withEffort(attempt(2, 'hand', 1), 'high')] })
    expect(skillEffort('areviewhand', [review], { filter: {} })).toEqual({ levels: ['high'], k: 1, n: 1 })
    expect(skillEffort('areview', [review], { filter: {} })).toEqual({ levels: ['low'], k: 1, n: 1 })
  })
})
