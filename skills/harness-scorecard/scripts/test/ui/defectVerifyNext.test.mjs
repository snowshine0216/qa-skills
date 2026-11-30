// Defect verify: each defect's next step and the verdict mix (SPEC defect-verify-verdicts V1.2, V1.3). Pure.
import { describe, expect, it } from 'vitest'
import { nextStepOf, verdictMixOf } from '../../lib/ui/defectVerifyNext.mjs'

const settle = (outcome, result = 'pass') => ({ result, labelName: null, verified: null, outcome, status: null })

describe('nextStepOf', () => {
  it.each([
    ['FIXED awaiting its owner', { latestVerdict: 'FIXED', jiraSettle: settle('awaiting-owner') }, 'owner to close'],
    ['FIXED the owner moved back', { latestVerdict: 'FIXED', jiraSettle: settle('owner-rejected') }, 're-verify on next fix'],
    ['FIXED and reopened', { latestVerdict: 'FIXED', jiraSettle: settle('reopened') }, 're-verify on next fix'],
    ['NOT_FIXED', { latestVerdict: 'NOT_FIXED', jiraSettle: settle('still-reproduces', 'fail') }, 're-verify on next fix'],
    ['BLOCKED', { latestVerdict: 'BLOCKED', jiraSettle: null }, 'unblock'],
    ['BLOCKED with its reason', { latestVerdict: 'BLOCKED', jiraSettle: null, blockedReason: 'no QA_ENV_PQ2SM credentials' }, 'unblock: no QA_ENV_PQ2SM credentials'],
    ['SKIPPED with its env', { latestVerdict: 'SKIPPED', jiraSettle: null, env: 'tec-l-1' }, 're-check when tec-l-1 upgrades'],
    ['SKIPPED with no env', { latestVerdict: 'SKIPPED', jiraSettle: null, env: null }, 're-check when the env upgrades'],
    ['NO_ENV', { latestVerdict: 'NO_ENV', jiraSettle: null }, 'configure the env slot'],
    ['NO_ENV with its slots', { latestVerdict: 'NO_ENV', jiraSettle: null, noEnvSlots: 'PQ2SM;TEC_L_9' }, 'configure the env slot: PQ2SM;TEC_L_9'],
  ])('%s → %s', (_, defect, step) => {
    expect(nextStepOf(defect)).toBe(step)
  })

  it.each([
    ['FIXED held', { latestVerdict: 'FIXED', jiraSettle: settle('held') }],
    ['FIXED in its window', { latestVerdict: 'FIXED', jiraSettle: settle('window-open') }],
    ['FIXED not settled yet', { latestVerdict: 'FIXED', jiraSettle: null }],
    ['NOT_TESTABLE', { latestVerdict: 'NOT_TESTABLE', jiraSettle: settle('not-testable', 'not-testable') }],
    ['a pilot verdict', { latestVerdict: 'testable', jiraSettle: null }],
    ['no verdict', { latestVerdict: null, jiraSettle: null }],
  ])('%s → none (null)', (_, defect) => {
    expect(nextStepOf(defect)).toBeNull()
  })
})

describe('verdictMixOf', () => {
  it('counts the latest verdicts, Awaiting owner on its own, every bucket present', () => {
    const defects = [
      { latestVerdict: 'FIXED', jiraSettle: settle('awaiting-owner') }, { latestVerdict: 'FIXED', jiraSettle: settle('held') },
      { latestVerdict: 'NOT_FIXED', jiraSettle: null }, { latestVerdict: 'SKIPPED', jiraSettle: null }, { latestVerdict: 'SKIPPED', jiraSettle: null }, { latestVerdict: 'NO_ENV', jiraSettle: null },
      { latestVerdict: 'testable', jiraSettle: null }, { latestVerdict: null, jiraSettle: null },
    ]
    expect(verdictMixOf(defects)).toEqual({ FIXED: 1, awaitingOwner: 1, NOT_FIXED: 1, BLOCKED: 0, NOT_TESTABLE: 0, SKIPPED: 2, NO_ENV: 1, other: 2 })
  })
})
