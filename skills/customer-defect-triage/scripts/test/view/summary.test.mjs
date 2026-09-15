import { describe, expect, it } from 'vitest'
import { buildSummaryViewModel } from '../../lib/view/summary.mjs'
import { dayWindow, primaryWindow, quarterWindow } from '../../lib/view/window.mjs'
import {
  PCHEN, TITLE, XUYIN, YAOLLI, completeEmptyRow, movement, nonTriageProcessed,
  processor, projection, sourceRow, unresolvedRow,
} from './fixtures.mjs'

const accepted = (issueKey, proposed, processed, generation = 1, origin = `prop-${issueKey}`) => ({
  ...sourceRow({
    issueKey,
    disposition: 'accepted',
    proposedQePOC: { accountId: proposed, displayName: proposed },
    proposalConfidence: 0.93,
    processedBy: processed,
    processingEvidenceStatus: processed.length ? 'complete' : 'complete',
    lastMeaningfulProgressAt: '2026-08-13T04:00:00.000Z',
  }),
  lifecycleGeneration: generation,
  originProposalDecisionId: origin,
  decision: { disposition: 'accepted', proposedQePOC: { accountId: proposed } },
})

const model = (input) => buildSummaryViewModel({
  projection: projection(input.rows, {
    movements: input.movements ?? [],
    unsummarizedActions: input.unsummarizedActions ?? [],
    journal: input.journal ?? [],
    health: { status: 'ok', freshness: '2026-08-14T03:50:00.000Z', runs: { ok: 3, failed: 0 } },
    roster: input.roster,
  }),
  now: input.now ?? '2026-08-13T10:00:00.000Z',
  date: input.date,
  quarter: input.quarter,
})

describe('buildSummaryViewModel', () => {
  it('defaults the end-of-day view to the current Shanghai quarter through now', () => {
    const view = model({ rows: [sourceRow()] })
    expect(view.title).toBe(TITLE)
    expect(view.view).toBe('End-of-day summary')
    expect(view.window).toMatchObject({
      timezone: 'Asia/Shanghai',
      kind: 'quarter',
      label: '2026 Q3 · Jul 1 → now',
      quarter: '2026-Q3',
      start: '2026-06-30T16:00:00.000Z',
      end: '2026-08-13T10:00:00.000Z',
    })
    expect(view.carriedForward.label).toBe('Carried forward since prior summary')
  })

  it('reconciles assigned tickets separately from assignment actions', () => {
    const view = model({
      rows: [accepted('BCDA-22', XUYIN, [{ accountId: PCHEN }])],
      movements: [
        movement({ issueKey: 'BCDA-22', commandId: 'cmd-22', at: '2026-08-13T02:00:00.000Z' }),
        movement({
          issueKey: 'BCDA-22', commandId: 'cmd-22b', movementType: 'reassignment',
          source: 'Human reassigned', at: '2026-08-13T08:00:00.000Z',
        }),
      ],
    })
    expect(view.cards.ticketsAssigned).toMatchObject({ tickets: 1, actions: 2, issueKeys: ['BCDA-22'] })
    expect(view.movements).toHaveLength(2)
  })

  it('includes quarter-window movements by default and only that Shanghai day when dated', () => {
    const input = {
      rows: [accepted('BCDA-9', XUYIN, [{ accountId: XUYIN }])],
      movements: [
        movement({ issueKey: 'BCDA-9', commandId: 'cmd-today', at: '2026-08-13T06:00:00.000Z' }),
        movement({ issueKey: 'BCDA-8', commandId: 'cmd-yesterday', at: '2026-08-12T06:00:00.000Z' }),
        movement({ issueKey: 'BCDA-7', commandId: 'cmd-june', at: '2026-06-20T06:00:00.000Z' }),
      ],
    }
    expect(model(input).movements.map((item) => item.commandId)).toEqual(['cmd-today', 'cmd-yesterday'])
    expect(model({ ...input, date: '2026-08-13' }).movements.map((item) => item.commandId))
      .toEqual(['cmd-today'])
  })

  it('counts moved-out tickets and their QE processing once', () => {
    const view = model({
      rows: [
        accepted('BCDA-10857', XUYIN, [{ accountId: XUYIN }]),
        {
          ...accepted('AHSC-3452', PCHEN, [{ accountId: PCHEN }]),
          originIssueKey: 'BCED-6813',
          currentIssueKey: 'AHSC-3452',
          movedOutOfScope: true,
        },
      ],
    })
    expect(view.cards.movedOut).toEqual({
      count: 1, issueKeys: ['BCED-6813 → AHSC-3452'],
    })
    expect(view.cards.movedProcessed).toEqual({
      count: 1, issueKeys: ['BCED-6813 → AHSC-3452'],
    })
    expect(view.cards.qeProcessing.processed).toBe(2)
  })

  it('counts processed issues once overall and once per distinct QE including non-triage', () => {
    const view = model({
      rows: [
        accepted('BCDA-1', XUYIN, [{ accountId: XUYIN }]),
        nonTriageProcessed(),
        completeEmptyRow(),
        unresolvedRow(),
      ],
    })
    expect(view.cards.humanProcessed.count).toBe(2)
    expect(view.cards.qeProcessing).toEqual({ processed: 2, unresolved: 1, multiQe: 1 })
    const xuyin = view.matrix.rows.find((row) => row.accountId === XUYIN)
    const pchen = view.matrix.rows.find((row) => row.accountId === PCHEN)
    expect(xuyin.humanProcessed).toBe(2)
    expect(pchen.humanProcessed).toBe(1)
    expect(view.matrix.multiQe).toBe(1)
    expect(view.matrix.unresolved).toBe(1)
    expect(view.matrix.pendingCorrectness).toBe(0)
  })

  it('labels matrix QE rows with identity display names', () => {
    const view = model({
      rows: [accepted('BCDA-10857', XUYIN, [{ accountId: XUYIN }], 1, 'prop-name')],
    })
    const named = model({
      rows: [{
        ...accepted('BCDA-10857', XUYIN, [{ accountId: XUYIN }], 1, 'prop-name'),
        identityNames: { [XUYIN]: 'xuyin' },
      }],
    })
    expect(view.matrix.rows.find((row) => row.accountId === XUYIN).displayName).toBe(XUYIN)
    expect(named.matrix.rows.find((row) => row.accountId === XUYIN).displayName).toBe('xuyin')
  })

  it('keys correctness by issue, lifecycle generation, and origin proposal', () => {
    const view = model({
      rows: [
        accepted('BCDA-1', XUYIN, [{ accountId: XUYIN }], 1, 'prop-a'),
        accepted('BCDA-1', XUYIN, [{ accountId: YAOLLI }], 2, 'prop-b'),
        accepted('BCDA-2', XUYIN, [], 1, 'prop-c'),
      ],
    })
    expect(view.cards.proposalCorrectness).toEqual({
      numerator: 1, denominator: 2, value: 0.5,
    })
    expect(view.matrix.pendingCorrectness).toBe(1)
    expect(view.matrix.total.correct).toBe(1)
    expect(view.matrix.total.incorrect).toBe(1)
    expect(view.matrix.total.decided).toBe(2)
  })

  it('renders zero-denominator correctness as null', () => {
    const view = model({ rows: [sourceRow()] })
    expect(view.cards.proposalCorrectness).toEqual({ numerator: 0, denominator: 0, value: null })
  })

  it('separates carried-forward movements from the primary window', () => {
    const view = model({
      rows: [accepted('BCDA-9', XUYIN, [{ accountId: XUYIN }])],
      movements: [
        movement({ issueKey: 'BCDA-9', commandId: 'cmd-primary', at: '2026-08-13T06:00:00.000Z' }),
        movement({ issueKey: 'BCDA-8', commandId: 'cmd-late', at: '2026-08-12T11:00:00.000Z' }),
      ],
      unsummarizedActions: [{ actionId: 'cmd-late', at: '2026-08-12T11:00:00.000Z' }],
    })
    expect(view.cards.ticketsAssigned.tickets).toBe(2)
    expect(view.carriedForward.count).toBe(1)
    expect(view.carriedForward.actions.map((item) => item.commandId ?? item.actionId)).toContain('cmd-late')
  })

  it('keeps an in-window unsummarized command in primary, not carried', () => {
    const view = model({
      rows: [accepted('BCDA-9', XUYIN, [{ accountId: XUYIN }])],
      movements: [
        movement({ issueKey: 'BCDA-9', commandId: 'cmd-open', at: '2026-08-13T06:00:00.000Z' }),
      ],
      unsummarizedActions: [{ actionId: 'cmd-open', at: '2026-08-13T06:00:00.000Z' }],
    })
    const carriedIds = view.carriedForward.actions.map((item) => item.commandId ?? item.actionId)
    const primaryIds = view.movements
      .filter((item) => item.at >= view.window.start && item.at <= view.window.end)
      .map((item) => item.commandId)
    expect(view.cards.ticketsAssigned).toMatchObject({ tickets: 1, actions: 1, issueKeys: ['BCDA-9'] })
    expect(view.carriedForward.count).toBe(0)
    expect(carriedIds).not.toContain('cmd-open')
    expect(primaryIds.filter((id) => carriedIds.includes(id))).toEqual([])
  })

  it('does not carry yesterday\'s already-receipted assignment', () => {
    const view = model({
      rows: [accepted('BCDA-8', XUYIN, [{ accountId: XUYIN }])],
      movements: [
        movement({ issueKey: 'BCDA-8', commandId: 'cmd-receipted', at: '2026-08-12T06:00:00.000Z' }),
      ],
      unsummarizedActions: [{
        actionId: 'cmd-receipted', at: '2026-08-12T06:00:00.000Z', includedBy: ['teams', 'feishu'],
      }],
    })
    expect(view.cards.ticketsAssigned.tickets).toBe(1)
    expect(view.carriedForward.count).toBe(0)
    expect(view.carriedForward.actions.map((item) => item.commandId ?? item.actionId))
      .not.toContain('cmd-receipted')
  })

  it('carries a post-18:00 action that still lacks a receipt', () => {
    const view = model({
      rows: [accepted('BCDA-8', XUYIN, [{ accountId: XUYIN }])],
      now: '2026-08-13T12:00:00.000Z',
      movements: [
        movement({ issueKey: 'BCDA-9', commandId: 'cmd-primary', at: '2026-08-13T06:00:00.000Z' }),
        movement({ issueKey: 'BCDA-8', commandId: 'cmd-after', at: '2026-08-13T11:00:00.000Z' }),
      ],
      unsummarizedActions: [{ actionId: 'cmd-after', at: '2026-08-13T11:00:00.000Z' }],
    })
    const carriedIds = view.carriedForward.actions.map((item) => item.commandId ?? item.actionId)
    expect(view.cards.ticketsAssigned.issueKeys.toSorted()).toEqual(['BCDA-8', 'BCDA-9'])
    expect(view.carriedForward.count).toBe(1)
    expect(carriedIds).toEqual(['cmd-after'])
    expect(view.movements.map((item) => item.commandId)).toContain('cmd-after')
  })

  it('counts membership entries and exits inside the primary window', () => {
    const view = model({
      rows: [
        accepted('BCDA-1', XUYIN, [{ accountId: XUYIN }], 1, 'prop-a'),
        {
          ...accepted('BCDA-2', XUYIN, [{ accountId: XUYIN }], 1, 'prop-b'),
          enteredAt: '2026-08-13T02:00:00.000Z',
          exitedAt: null,
        },
        {
          ...accepted('BCDA-3', XUYIN, [{ accountId: PCHEN }], 1, 'prop-c'),
          enteredAt: '2026-06-12T02:00:00.000Z',
          exitedAt: '2026-08-13T03:00:00.000Z',
        },
        {
          ...accepted('BCDA-4', XUYIN, [{ accountId: PCHEN }], 1, 'prop-d'),
          enteredAt: '2026-06-11T02:00:00.000Z',
          exitedAt: '2026-06-12T03:00:00.000Z',
        },
      ],
    })
    expect(view.cards.membership).toEqual({ entered: 1, exited: 1 })
  })

  it('counts meaningful progress only when lastMeaningfulProgressAt is in the primary window', () => {
    const view = model({
      rows: [
        {
          ...accepted('BCDA-1', XUYIN, [{ accountId: XUYIN }], 1, 'prop-a'),
          lastMeaningfulProgressAt: '2026-08-13T04:00:00.000Z',
        },
        {
          ...accepted('BCDA-2', PCHEN, [{ accountId: PCHEN }], 1, 'prop-b'),
          lastMeaningfulProgressAt: '2026-06-12T04:00:00.000Z',
        },
        sourceRow({ issueKey: 'BCDA-5', lastMeaningfulProgressAt: '2026-06-01T00:00:00.000Z' }),
      ],
    })
    expect(view.cards.meaningfulProgress).toEqual({
      count: 1,
      issueKeys: ['BCDA-1'],
    })
  })

  it('reconciles matrix AI-proposed and progress columns to contributing rows', () => {
    const view = model({
      rows: [
        accepted('BCDA-1', XUYIN, [{ accountId: XUYIN }]),
        accepted('BCDA-2', PCHEN, [{ accountId: PCHEN }]),
      ],
    })
    expect(view.matrix.rows.find((row) => row.accountId === XUYIN)).toMatchObject({
      aiProposed: 1, decided: 1, correct: 1, incorrect: 0, humanProcessed: 1, progressUpdates: 1,
    })
    expect(view.matrix.total.aiProposed).toBe(2)
    expect(view.matrix.total.progressUpdates).toBe(2)
  })

  it('uses the current Shanghai quarter start when now is omitted', () => {
    const view = buildSummaryViewModel({ projection: projection([sourceRow()]) })
    const expected = quarterWindow()
    expect(view.window.start).toBe(expected.start)
    expect(view.window.quarter).toBe(expected.quarter)
  })

  it('keeps primaryWindow as 00:00–18:00 for the daily channel', () => {
    expect(primaryWindow('2026-08-13T12:00:00.000Z')).toMatchObject({
      timezone: 'Asia/Shanghai',
      label: '00:00–18:00 Asia/Shanghai',
      date: '2026-08-13',
      start: '2026-08-12T16:00:00.000Z',
      end: '2026-08-13T10:00:00.000Z',
    })
  })

  it('filters to one Shanghai calendar day when date is set', () => {
    const view = model({
      rows: [
        accepted('BCDA-5', XUYIN, [processor(XUYIN)], 1, 'prop-5'),
        accepted('BCDA-13', PCHEN, [processor(PCHEN, {
          firstProcessedAt: '2026-08-13T04:00:00.000Z',
          lastProcessedAt: '2026-08-13T05:00:00.000Z',
        })], 1, 'prop-13'),
      ],
      date: '2026-08-13',
    })
    expect(view.window).toMatchObject({
      kind: 'day',
      date: '2026-08-13',
      start: dayWindow('2026-08-13').start,
      end: dayWindow('2026-08-13').end,
    })
    expect(view.processingGrid.map((row) => row.issueKey)).toEqual(['BCDA-13'])
  })

  it('keeps an Aug 5 assignment out of an Aug 13 day filter and in the Q3 default', () => {
    const rows = [accepted('BCDA-5', XUYIN, [processor(XUYIN)], 1, 'prop-5')]
    const journal = [{
      eventId: 'journal:cmd-aug5',
      issueKey: 'BCDA-5',
      eventType: 'assignment',
      selectedAccountId: PCHEN,
      selected: { accountId: PCHEN, displayName: 'pchen' },
      assignmentNote: 'handoff on Aug 5',
      at: '2026-08-05T06:00:00.000Z',
      commandId: 'cmd-aug5',
    }]
    const day = model({ rows, journal, date: '2026-08-13' })
    const quarter = model({ rows, journal })
    expect(day.processingGrid.map((row) => row.issueKey)).not.toContain('BCDA-5')
    expect(quarter.processingGrid.some((row) => row.issueKey === 'BCDA-5')).toBe(true)
  })

  it('groups processing rows by processor displayName localeCompare with processor first', () => {
    const names = { [PCHEN]: 'pchen', [XUYIN]: 'xuyin' }
    const view = model({
      rows: [
        {
          ...accepted('BCDA-2', XUYIN, [processor(PCHEN)], 1, 'prop-2'),
          summary: 'Second',
          identityNames: names,
        },
        {
          ...accepted('BCDA-1', XUYIN, [
            processor(XUYIN),
            processor(PCHEN, { firstProcessedAt: '2026-08-05T05:20:00.000Z' }),
          ], 1, 'prop-1'),
          summary: 'First',
          identityNames: names,
        },
      ],
    })
    expect(view.grids).toEqual(['processing', 'proposal'])
    expect(Object.keys(view).indexOf('processingGrid'))
      .toBeLessThan(Object.keys(view).indexOf('proposalGrid'))
    expect(view.processingGrid.map((row) => [row.processor.displayName, row.issueKey])).toEqual([
      ['pchen', 'BCDA-1'],
      ['pchen', 'BCDA-2'],
      ['xuyin', 'BCDA-1'],
    ])
    expect(Object.keys(view.processingGrid[0])[0]).toBe('processor')
  })

  it('uses assignment note as short review else latest comment excerpt', () => {
    const withNote = model({
      rows: [{
        ...accepted('BCDA-1', XUYIN, [processor(XUYIN)], 1, 'prop-1'),
        assignmentCommand: { assignmentNote: 'Assign to Yin.', selectedAccountId: XUYIN },
        latestComment: { excerpt: 'ignored comment' },
      }],
    })
    const withComment = model({
      rows: [{
        ...accepted('BCDA-2', XUYIN, [processor(XUYIN)], 1, 'prop-2'),
        latestComment: { excerpt: 'reproduced on web' },
      }],
    })
    expect(withNote.processingGrid[0].shortReview).toBe('Assign to Yin.')
    expect(withComment.processingGrid[0].shortReview).toBe('reproduced on web')
  })

  it('renders a journal assignment in the window as a processing row', () => {
    const view = model({
      rows: [sourceRow({ issueKey: 'BCDA-9', summary: 'Assign me' })],
      journal: [{
        eventId: 'journal:cmd-j',
        issueKey: 'BCDA-9',
        eventType: 'assignment',
        selectedAccountId: PCHEN,
        selected: { accountId: PCHEN, displayName: 'pchen' },
        assignmentNote: 'capacity handoff',
        at: '2026-08-13T06:00:00.000Z',
        commandId: 'cmd-j',
      }],
    })
    expect(view.processingGrid).toEqual([expect.objectContaining({
      processor: { accountId: PCHEN, displayName: 'pchen' },
      issueKey: 'BCDA-9',
      summary: 'Assign me',
      shortReview: 'capacity handoff',
      firstProcessedAt: '2026-08-13T06:00:00.000Z',
      lastProcessedAt: '2026-08-13T06:00:00.000Z',
    })])
  })

  it('shows dashboard assignment movements as processing rows', () => {
    const view = model({
      rows: [sourceRow({ issueKey: 'BCDA-22', summary: 'Moved' })],
      movements: [movement({
        issueKey: 'BCDA-22',
        at: '2026-08-13T06:00:00.000Z',
        assignmentNote: 'dashboard assign',
      })],
    })
    expect(view.processingGrid).toEqual([expect.objectContaining({
      processor: { accountId: PCHEN, displayName: 'pchen' },
      issueKey: 'BCDA-22',
      shortReview: 'dashboard assign',
    })])
  })

  it('includes evening assignments in a full calendar day window', () => {
    const view = model({
      date: '2026-08-13',
      rows: [sourceRow({ issueKey: 'BCDA-22' })],
      journal: [{
        eventId: 'journal:cmd-eve',
        issueKey: 'BCDA-22',
        eventType: 'assignment',
        selectedAccountId: PCHEN,
        selected: { accountId: PCHEN, displayName: 'pchen' },
        assignmentNote: 'after six',
        at: '2026-08-13T12:30:00.000Z',
        commandId: 'cmd-eve',
      }],
    })
    expect(view.processingGrid).toHaveLength(1)
    expect(view.processingGrid[0].issueKey).toBe('BCDA-22')
  })

  it('excludes candidate-only rows from uniqueGenerations when operationalMember is false', () => {
    const view = model({
      rows: [
        accepted('BCDA-1', XUYIN, [{ accountId: XUYIN }]),
        {
          ...accepted('BCVE-9400', XUYIN, [{ accountId: XUYIN }]),
          operationalMember: false,
        },
      ],
    })
    expect(view.cards.humanProcessed.issueKeys).toEqual(['BCDA-1'])
  })

  it('builds a proposal grid with correctness vs processedBy and Assign-to', () => {
    const view = model({
      rows: [{
        ...accepted('BCDA-1', XUYIN, [{ accountId: XUYIN }], 1, 'prop-1'),
        proposalConfidence: 0.93,
        proposalWhy: { sentence: 'both · report' },
        assignmentCommand: { selectedAccountId: XUYIN, state: 'completed' },
        identityNames: { [XUYIN]: 'xuyin' },
      }, {
        ...sourceRow({
          issueKey: 'BCDA-2',
          disposition: 'human_review_required',
          proposedQePOC: { accountId: PCHEN, displayName: 'pchen' },
          proposalConfidence: 0.4,
          abstentionReason: 'css_only',
          proposalWhy: { sentence: 'css_only' },
          lastMeaningfulProgressAt: '2026-08-13T04:00:00.000Z',
        }),
        decision: { disposition: 'human_review_required', proposedQePOC: { accountId: PCHEN } },
      }],
    })
    expect(view.proposalGrid).toEqual([
      expect.objectContaining({
        issueKey: 'BCDA-1',
        proposed: expect.objectContaining({ accountId: XUYIN }),
        vsProcessedBy: 'correct',
        vsAssignTo: 'same',
        disposition: 'accepted',
        why: 'both · report',
      }),
      expect.objectContaining({
        issueKey: 'BCDA-2',
        disposition: 'human_review_required',
        vsProcessedBy: '—',
        vsAssignTo: '—',
        why: 'css_only',
      }),
    ])
  })
})
