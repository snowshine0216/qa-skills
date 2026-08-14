import { describe, expect, it } from 'vitest'
import { scoreReplay } from '../../lib/delivery/score.mjs'

const emptySummary = Object.freeze({
  assignedTicketCount: 0,
  assignmentActionCount: 0,
  processedIssueCount: 0,
  multiQeProcessedCount: 0,
  unresolvedCount: 0,
  noProcessingObservedCount: 0,
  perQeProcessedCounts: Object.freeze({}),
})

const score = (overrides = {}) => scoreReplay({
  outbox: { items: [], unsummarizedActions: [], inclusionReceipts: [] },
  sent: [],
  fixture: { ticks: [], weekendDates: [], issues: [] },
  summary: emptySummary,
  ...overrides,
})

const hourlyItem = (overrides = {}) => ({
  kind: 'hourly',
  channel: 'teams',
  status: 'pending',
  actionIds: ['act-a'],
  retry: { eligible: false, history: [] },
  ...overrides,
})

const sentHourly = (item, receipt, items) => ({
  item, receipt, payload: { items },
})

describe('scoreReplay A6 hourly contracts', () => {
  it('fails duplicate action sends from two hourly items in one hour', () => {
    const items = [
      hourlyItem({ dedupeKey: 'hourly:teams:act-a', actionIds: ['act-a'] }),
      hourlyItem({ dedupeKey: 'hourly:teams:act-b', actionIds: ['act-b'] }),
    ]
    const both = [{ actionId: 'act-a' }, { actionId: 'act-b' }]
    const scored = score({
      sent: items.map((item) => sentHourly(item, { sent: true, status: 'success' }, both)),
    })
    expect(scored.duplicateLogicalDeliveryCount).toBeGreaterThan(0)
    expect(scored.residualFindingCount).toBeGreaterThan(0)
  })

  it('fails a skipped retry of a still-pending hourly item', () => {
    const scored = score({
      sent: [sentHourly(
        hourlyItem({ dedupeKey: 'hourly:teams:act-a', retry: { eligible: true, history: [] } }),
        { sent: false, status: 'skipped', reason: 'no_material_delta' },
        [],
      )],
    })
    expect(scored.residualFindingCount).toBeGreaterThan(0)
  })
})
