import { describe, expect, it } from 'vitest'
import { reserveProposalBudget } from '../../lib/proposal/budget.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { createProposalBundle, emptyLedger, FINGERPRINT, NOW, productionRequest } from './fixtures.mjs'

const BUNDLE = createProposalBundle()
const OTHER_BUNDLE = createProposalBundle({ reducerVersion: 'proposal-reducer-v2' })

const seedSlots = (count, runId = 'run-1') => Array.from({ length: count }, (_, index) => ({
  reservationId: `slot-${index}`,
  issueFingerprint: sha256(`other-fingerprint-${index}`),
  versionBundleId: BUNDLE.versionBundleId,
  launchKind: 'production',
  runId,
  now: NOW,
  status: 'completed',
  classificationSlot: true,
  dispatched: true,
  decisionId: `decision-${index}`,
}))

const reserve = (request, ledger) => reserveProposalBudget({
  request: productionRequest({ versionBundle: BUNDLE, ...request }),
  ledger,
})

describe('proposal classification slots', () => {
  it('does not create a second initial slot for the same fingerprint and bundle', () => {
    const first = reserve({ reservationId: 'res-1' }, emptyLedger())
    const second = reserve({ reservationId: 'res-2' }, {
      reservations: [first.reservation], decisions: [], attempts: [],
    })

    expect(first.status).toBe('reserved')
    expect(second).toMatchObject({
      status: 'reused', reservation: { reservationId: 'res-1', classificationSlot: true },
    })
    expect(second.reservation.reservationId).not.toBe('res-2')
  })

  it('rejects an orphan retry against an existing family instead of opening a slot', () => {
    const first = reserve({ reservationId: 'res-1' }, emptyLedger())
    const orphan = reserve({
      reservationId: 'orphan', attemptKind: 'retry', retryOfReservationId: 'missing-initial',
    }, { reservations: [first.reservation], decisions: [], attempts: [] })

    expect(orphan).toMatchObject({ status: 'rejected', reason: 'invalid_retry' })
    expect(orphan.reservation).toBeNull()
  })

  it('does not let a retry label skip caps unless it belongs to the in-family initial', () => {
    const full = { reservations: seedSlots(25), decisions: [], attempts: [] }
    const orphan = reserve({
      reservationId: 'orphan-retry', attemptKind: 'retry', retryOfReservationId: 'missing-initial',
    }, full)
    const newBundle = reserveProposalBudget({
      request: productionRequest({
        versionBundle: OTHER_BUNDLE, reservationId: 'new-bundle-retry',
        attemptKind: 'retry', retryOfReservationId: 'res-1',
      }),
      ledger: full,
    })
    const genuine = reserve({
      reservationId: 'res-retry', attemptKind: 'retry', retryOfReservationId: 'res-1',
    }, {
      reservations: [...seedSlots(24), {
        reservationId: 'res-1', issueFingerprint: FINGERPRINT, versionBundleId: BUNDLE.versionBundleId,
        launchKind: 'production', runId: 'run-1', now: NOW, status: 'dispatched',
        classificationSlot: true, dispatched: true, decisionId: null,
      }],
      decisions: [],
      attempts: [{ reservationId: 'res-1', attemptId: 'attempt-1', elapsedMs: 1000, status: 'transient_failure' }],
    })
    const newBundleSlot = reserveProposalBudget({
      request: productionRequest({
        versionBundle: OTHER_BUNDLE, reservationId: 'new-bundle-initial-shaped',
        attemptKind: 'retry', retryOfReservationId: 'res-1', runId: 'run-2',
      }),
      ledger: { reservations: seedSlots(1), decisions: [], attempts: [] },
    })

    expect(orphan).toMatchObject({ status: 'rejected', reason: 'run_budget_exhaustion' })
    expect(newBundle).toMatchObject({ status: 'rejected', reason: 'run_budget_exhaustion' })
    expect(genuine).toMatchObject({ status: 'reserved', reservation: { classificationSlot: false } })
    expect(newBundleSlot).toMatchObject({ status: 'reserved', reservation: { classificationSlot: true } })
  })

  it('rejects a reservation missing launch kind or now', () => {
    expect(reserve({ launchKind: undefined }, emptyLedger()))
      .toMatchObject({ status: 'rejected', reason: 'invalid_request' })
    expect(reserve({ now: '' }, emptyLedger()))
      .toMatchObject({ status: 'rejected', reason: 'invalid_request' })
  })
})
