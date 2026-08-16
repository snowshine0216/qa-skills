import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createJourneyJournal } from '../lib/journeyJournal.mjs'
import { createReviewReservationStore } from '../lib/reviewReservationStore.mjs'
import { createReviewTransitionService } from '../lib/reviewTransitionService.mjs'

const roots = []
const artifact = Object.freeze({ artifact_id: 'proposal:one', digest: 'sha256:one', status: 'needs-review', kind: 'staging-proposal', governable: true, version: 2, title: 'One', path: 'staging/one.json' })
const request = Object.freeze({ action: 'approve', comment: 'Verified source.', actor: 'qa', expected_digest: artifact.digest, expected_status: artifact.status, expected_version: artifact.version, request_id: 'review-1' })
const deferred = () => {
  let resolve
  const promise = new Promise(value => { resolve = value })
  return { promise, resolve }
}
const omitDeduplicated = ({ deduplicated, ...result }) => result
const harness = ({ journal: journalOverride, projection = async () => {}, hooks = {} } = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'review-transition-'))
  roots.push(root)
  const journal = journalOverride ?? createJourneyJournal(join(root, 'journal'), { now: () => '2026-08-07T00:00:00.000Z' })
  const reservations = createReviewReservationStore({ root: join(root, 'reservations'), now: () => '2026-08-07T00:00:00.000Z' })
  const service = createReviewTransitionService({ artifactReader: { inventoryPreview: async () => artifact }, journal, projection, reservations, hooks })
  return { journal, reservations, service }
}

afterEach(() => roots.splice(0).forEach(path => rmSync(path, { recursive: true, force: true })))

describe('review transition service', () => {
  it('rejects whitespace comments before reserving or appending', async () => {
    const service = createReviewTransitionService({ artifactReader: { inventoryPreview: async () => artifact }, journal: { read: async () => [], append: async () => { throw new Error('must not append') } }, reservations: { run: async () => { throw new Error('must not reserve') } } })
    await expect(service.transition(artifact.artifact_id, { ...request, comment: '  ' })).rejects.toThrow(/comment/i)
  })

  it.each([
    ['digest', { expected_digest: 'sha256:stale' }],
    ['status', { expected_status: 'draft' }],
    ['version', { expected_version: 3 }],
  ])('returns REVIEW_STALE for an expected %s mismatch', async (_name, mismatch) => {
    const { service, reservations } = harness()
    await expect(service.transition(artifact.artifact_id, { ...request, ...mismatch })).rejects.toMatchObject({ code: 'REVIEW_STALE' })
    await expect(reservations.read(artifact.artifact_id, request.request_id)).resolves.toBeNull()
  })

  it.each(['afterClaim', 'afterAppend', 'beforeComplete'])('replays one stable event after a %s crash', async boundary => {
    let interrupted = true
    const { service, journal } = harness({ hooks: { [boundary]: async () => {
      if (interrupted) { interrupted = false; throw new Error(`crash:${boundary}`) }
    } } })
    await expect(service.transition(artifact.artifact_id, request)).rejects.toThrow(`crash:${boundary}`)
    await expect(service.transition(artifact.artifact_id, request)).resolves.toMatchObject({ event: { event_id: `journey:review:${request.request_id}` } })
    expect(await journal.read({ artifact_id: artifact.artifact_id })).toHaveLength(1)
  })

  it('retries projection after the event and reservation effect are durable', async () => {
    let calls = 0
    const { service, journal } = harness({ projection: async () => {
      calls += 1
      if (calls === 1) throw new Error('projection crash')
    } })
    await expect(service.transition(artifact.artifact_id, request)).rejects.toThrow('projection crash')
    await expect(service.transition(artifact.artifact_id, request)).resolves.toMatchObject({ event: { event_id: `journey:review:${request.request_id}` } })
    expect(calls).toBe(2)
    expect(await journal.read()).toHaveLength(1)
  })

  it('does not let a stale request strand a later valid request', async () => {
    const { service, reservations, journal } = harness()
    await expect(service.transition(artifact.artifact_id, { ...request, expected_digest: 'sha256:stale' })).rejects.toMatchObject({ code: 'REVIEW_STALE' })
    await expect(service.transition(artifact.artifact_id, { ...request, request_id: 'review-after-stale' })).resolves.toMatchObject({ status: 'needs-process' })
    await expect(reservations.read(artifact.artifact_id, request.request_id)).resolves.toBeNull()
    expect(await journal.read()).toHaveLength(1)
  })

  it('serializes concurrent identical requests to one append and a completed replay', async () => {
    const root = mkdtempSync(join(tmpdir(), 'review-transition-journal-'))
    roots.push(root)
    const realJournal = createJourneyJournal(join(root, 'journal'), { now: () => '2026-08-07T00:00:00.000Z' })
    const entered = deferred()
    const release = deferred()
    const journal = {
      read: realJournal.read,
      append: realJournal.append,
      transact: operation => realJournal.transact(transaction => operation({
        read: transaction.read,
        append: async event => { entered.resolve(); await release.promise; return transaction.append(event) },
      })),
    }
    const reservations = createReviewReservationStore({ root: join(root, 'reservations') })
    const service = createReviewTransitionService({ artifactReader: { inventoryPreview: async () => artifact }, journal, reservations })
    const first = service.transition(artifact.artifact_id, request)
    await entered.promise
    const second = service.transition(artifact.artifact_id, request)
    release.resolve()
    const [result, replay] = await Promise.all([first, second])
    expect(await realJournal.read({ artifact_id: artifact.artifact_id })).toHaveLength(1)
    expect(omitDeduplicated(replay)).toEqual(result)
    await expect(reservations.read(artifact.artifact_id, request.request_id)).resolves.toMatchObject({ state: 'completed', event: result })
  })

  it('persists the complete durable review audit record and never appends a duplicate replay', async () => {
    const { service, journal } = harness()
    const result = await service.transition(artifact.artifact_id, request)
    const replay = await service.transition(artifact.artifact_id, request)

    expect(result.event).toMatchObject({
      event_id: 'journey:review:review-1', type: 'review.approved', actor: 'qa', reason: 'Verified source.',
      artifact_id: 'proposal:one', artifact_digest: 'sha256:one', previous_status: 'needs-review',
      resulting_status: 'needs-process', review_status: 'needs-process', application_state: 'not-applied', source_path: 'staging/one.json',
    })
    expect(replay).toMatchObject({ deduplicated: true, event: result.event })
    expect(await journal.read({ artifact_id: artifact.artifact_id })).toEqual([result.event])
  })

  it('lets one same-version terminal action win and returns a typed stale conflict to the other', async () => {
    const entered = deferred()
    const release = deferred()
    const root = mkdtempSync(join(tmpdir(), 'review-transition-race-'))
    roots.push(root)
    const realJournal = createJourneyJournal(join(root, 'journal'))
    const journal = {
      read: realJournal.read,
      append: realJournal.append,
      transact: operation => realJournal.transact(transaction => operation({
        read: transaction.read,
        append: async event => { entered.resolve(); await release.promise; return transaction.append(event) },
      })),
    }
    const service = createReviewTransitionService({
      artifactReader: { inventoryPreview: async () => artifact }, journal,
      reservations: createReviewReservationStore({ root: join(root, 'reservations') }),
    })
    const approve = service.transition(artifact.artifact_id, request)
    await entered.promise
    const reject = service.transition(artifact.artifact_id, { ...request, action: 'reject', comment: 'Source is invalid.', request_id: 'review-2' })
    const rejected = expect(reject).rejects.toMatchObject({ code: 'REVIEW_STALE' })
    release.resolve()
    await expect(approve).resolves.toMatchObject({ status: 'needs-process', event: { type: 'review.approved' } })
    await rejected
    expect(await realJournal.read({ artifact_id: artifact.artifact_id })).toHaveLength(1)
  })

  it('keeps feedback status-neutral while emitting one canonical human event and projecting once', async () => {
    let projections = 0
    const { service, journal } = harness({ projection: async () => { projections += 1 } })
    const feedback = { ...request, action: 'feedback', comment: 'Add source context.', request_id: 'feedback-1' }
    const result = await service.transition(artifact.artifact_id, feedback)
    const replay = await service.transition(artifact.artifact_id, feedback)
    expect(result).toMatchObject({ status: artifact.status, event: { type: 'review.feedback', actor: 'qa', reason: 'Add source context.', review_status: artifact.status } })
    expect(omitDeduplicated(replay)).toEqual(result)
    expect(await journal.read({ artifact_id: artifact.artifact_id })).toHaveLength(1)
    expect(projections).toBe(1)
  })

  it('writes durable human-readable summaries for change requests and retractions', async () => {
    const { service } = harness()
    const requested = await service.transition(artifact.artifact_id, { ...request, action: 'request-changes', comment: 'Clarify the invariant.', request_id: 'request-changes-1' })
    const retracted = await service.transition(artifact.artifact_id, { ...request, action: 'retract-change-request', comment: 'The invariant is clear.', expected_status: 'changes-requested', request_id: 'retract-1' })

    expect(requested.event.summary).toBe('Requested changes to One: Clarify the invariant.')
    expect(retracted.event.summary).toBe('Retracted change request for One')
    expect(retracted.event.evidence_refs).toEqual([requested.event.event_id])
  })
})
