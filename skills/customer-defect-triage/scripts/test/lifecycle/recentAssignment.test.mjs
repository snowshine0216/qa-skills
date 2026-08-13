import { describe, expect, it } from 'vitest'
import { reduceLifecycle } from '../../lib/lifecycle/generation.mjs'
import { deriveRecentAssignment } from '../../lib/lifecycle/recentAssignment.mjs'
import { deriveTriageSummaries } from '../../lib/lifecycle/summaries.mjs'

const ISSUE_KEY = 'BCDA-10700'
const ENTERED_AT = Date.parse('2026-08-01T00:00:00.000Z')
const HOUR_24 = 24 * 60 * 60 * 1000
const NOW = ENTERED_AT + 3 * 60 * 60 * 1000

const unscheduled = (overrides = {}) => ({
  issueKey: ISSUE_KEY,
  escalated: false,
  unscheduled: true,
  supportOnly: true,
  inTriage: true,
  processedBy: [],
  ...overrides,
})

const command = (overrides = {}) => ({
  commandId: 'cmd-1',
  actionKind: 'assign',
  state: 'partial',
  unresolved: true,
  remoteWrites: { assignee: false, serviceComment: false },
  completedAt: null,
  ...overrides,
})

const receipts = (commandId = 'cmd-1') => Object.freeze([
  Object.freeze({ channel: 'teams', status: 'success', kind: 'inclusion', commandId }),
  Object.freeze({ channel: 'feishu', status: 'success', kind: 'inclusion', commandId }),
])

const overlay = ({ row, ...rest }) => deriveRecentAssignment({
  row, command: rest.command, receipts: rest.receipts ?? [], now: rest.now ?? NOW,
})
const EXITED_AT = ENTERED_AT + 3 * 24 * 60 * 60 * 1000
const completedAssign = (overrides = {}) => command({
  state: 'completed', unresolved: false,
  remoteWrites: { assignee: true, serviceComment: true },
  completedAt: EXITED_AT, ...overrides,
})
const reentry = (reenteredAt) => {
  const closedHistory = [
    { issueKey: ISSUE_KEY, enteredAt: ENTERED_AT, createdAt: ENTERED_AT, inTriage: true },
    { at: EXITED_AT, inTriage: false },
  ]
  const sourceHistory = [...closedHistory, { at: reenteredAt, inTriage: true }]
  return {
    first: reduceLifecycle({ sourceHistory: closedHistory, now: EXITED_AT }),
    reentered: reduceLifecycle({ sourceHistory, now: reenteredAt }),
    sourceHistory,
  }
}

describe('deriveRecentAssignment', () => {
  it('unscheduled partial-write precedence', () => {
    const row = unscheduled()
    const assigneeOnly = overlay({
      row, command: command({ remoteWrites: { assignee: true, serviceComment: false } }),
    })
    const commentOnly = overlay({
      row, command: command({ remoteWrites: { assignee: false, serviceComment: true } }),
    })
    const bothWrites = overlay({ row, command: completedAssign({ completedAt: NOW }) })
    const reassigned = overlay({
      row, command: completedAssign({ actionKind: 'reassign', completedAt: NOW }),
    })
    const neitherWrite = overlay({ row, command: command() })

    expect(assigneeOnly).toMatchObject({
      presentation: 'Assignment reconciliation', visible: true, excludeFromActiveSummaries: true,
    })
    expect(commentOnly).toMatchObject({
      presentation: 'Assignment reconciliation', visible: true, excludeFromActiveSummaries: true,
    })
    expect(bothWrites.presentation).toBe('Recently human assigned')
    expect(reassigned.presentation).toBe('Recently human reassigned')
    expect(neitherWrite).toMatchObject({
      presentation: null, visible: false, excludeFromActiveSummaries: false,
    })
  })

  it('active-summary exclusion after either write', () => {
    const row = unscheduled({
      disposition: 'accepted',
      proposedQePOC: { accountId: 'qe-1' },
      noProgress14Days: true,
      command: command({ remoteWrites: { assignee: false, serviceComment: true } }),
      receipts: [],
      now: NOW,
    })
    const recent = overlay({ row, command: row.command, now: NOW })
    const summaries = deriveTriageSummaries([row])

    expect(recent.excludeFromActiveSummaries).toBe(true)
    expect(summaries['Unscheduled · AI proposed'].count).toBe(0)
    expect(summaries['No progress ≥14 days'].count).toBe(0)
    expect(Object.values(summaries).every((bucket) => bucket.count === 0)).toBe(true)
  })

  it('unresolved visibility', () => {
    const aged = NOW + 10 * 24 * 60 * 60 * 1000
    const recent = overlay({
      row: unscheduled({ inTriage: false, supportOnly: false }),
      command: command({
        state: 'unresolved', causesPredicateExit: true,
        remoteWrites: { assignee: false, serviceComment: false },
      }),
      now: aged,
    })

    expect(recent.presentation).toBe('Assignment reconciliation')
    expect(recent.visible).toBe(true)
    expect(recent.excludeFromActiveSummaries).toBe(true)
  })

  it('escalated persistence', () => {
    const row = {
      issueKey: 'BCDA-E', escalated: true, unscheduled: true, inTriage: true, processedBy: [],
      noProgress14Days: true,
      command: command({ remoteWrites: { assignee: true, serviceComment: false } }),
      receipts: [],
      now: NOW,
    }
    const recent = overlay({ row, command: row.command })
    const summaries = deriveTriageSummaries([row])

    expect(recent.excludeFromActiveSummaries).toBe(false)
    expect(recent.presentation).toBeNull()
    expect(summaries.Escalated.issueKeys).toEqual(['BCDA-E'])
    expect(summaries.Escalated.rows[0].disposition).toBe('qe_poc_not_applicable_policy_exception')
    expect(summaries['No progress ≥14 days'].issueKeys).toEqual(['BCDA-E'])
  })

  it('24-hour plus both-channel receipt exit', () => {
    const completedAt = NOW
    const done = completedAssign({ completedAt })
    const row = unscheduled({ inTriage: false, supportOnly: false })
    const both = receipts()
    const visible = { presentation: 'Recently human assigned', visible: true, excludeFromActiveSummaries: true }

    expect(overlay({ row, command: done, receipts: both, now: completedAt + HOUR_24 - 1 }))
      .toMatchObject(visible)
    expect(overlay({ row, command: done, receipts: [both[0]], now: completedAt + HOUR_24 }))
      .toMatchObject(visible)
    expect(overlay({ row, command: done, receipts: [both[1]], now: completedAt + HOUR_24 }))
      .toMatchObject(visible)
    expect(overlay({ row, command: done, receipts: both, now: completedAt + HOUR_24 }))
      .toMatchObject({ presentation: null, visible: false, excludeFromActiveSummaries: false })
  })

  it('re-entry only as a new generation', () => {
    const reenteredAt = EXITED_AT + HOUR_24 + 60 * 60 * 1000
    const { first, reentered, sourceHistory } = reentry(reenteredAt)
    const done = completedAssign({ generationId: first.generationId })
    const both = receipts()
    const afterExit = overlay({
      row: unscheduled({ ...first, inTriage: false, supportOnly: false }),
      command: done, receipts: both, now: EXITED_AT + HOUR_24,
    })
    const recent = overlay({
      row: unscheduled({ ...reentered, sourceHistory, now: reenteredAt }),
      command: done, receipts: both, now: reenteredAt,
    })

    expect(afterExit.visible).toBe(false)
    expect(reentered.lifecycleGeneration).toBe(2)
    expect(reentered.generationId).not.toBe(first.generationId)
    expect(recent).toMatchObject({
      presentation: null, visible: false, generationId: reentered.generationId,
    })
    expect(recent.generationId).not.toBe(done.generationId)
  })

  it('re-enter within the 24h/receipt window without stamping generationId on the old command; the new generation must be active (not excluded from summaries)', () => {
    const reenteredAt = EXITED_AT + 2 * 60 * 60 * 1000
    const { first, reentered, sourceHistory } = reentry(reenteredAt)
    const done = completedAssign()
    const row = unscheduled({
      ...reentered, sourceHistory, now: reenteredAt,
      disposition: 'accepted', proposedQePOC: { accountId: 'qe-1' },
      command: done, receipts: receipts(),
    })
    const recent = overlay({ row, command: done, receipts: receipts(), now: reenteredAt })

    expect(done.generationId).toBeUndefined()
    expect(reenteredAt).toBeLessThan(EXITED_AT + HOUR_24)
    expect(reentered.lifecycleGeneration).toBe(2)
    expect(reentered.generationId).not.toBe(first.generationId)
    expect(recent).toMatchObject({
      presentation: null, visible: false, excludeFromActiveSummaries: false,
      generationId: reentered.generationId,
    })
    expect(deriveTriageSummaries([row])['Unscheduled · AI proposed'].issueKeys).toEqual([ISSUE_KEY])
  })
})
