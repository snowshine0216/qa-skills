import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createDraftPromotion } from '../lib/draftPromotion.mjs'
import { createJourneyJournal } from '../lib/journeyJournal.mjs'
import { createReviewReservationStore } from '../lib/reviewReservationStore.mjs'

const roots = []
const digest = value => `sha256:${createHash('sha256').update(value).digest('hex')}`
const deferred = () => {
  let resolve
  const promise = new Promise(value => { resolve = value })
  return { promise, resolve }
}
const omitDeduplicated = ({ deduplicated, ...result }) => result
const draft = '---\ntitle: Example\nstatus: draft\n---\nBody\n'
const published = draft.replace('status: draft', 'status: published')
const request = Object.freeze({ request_id: 'promote-1', comment: 'Ready to publish.', actor: 'qa', expected_digest: digest(draft), expected_version: 1 })
const harness = ({ hooks = {}, durableHooks = {}, projection = async () => {}, initialBytes = draft } = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'promotion-'))
  roots.push(root)
  const path = join(root, 'article.md')
  writeFileSync(path, initialBytes)
  let artifact = { artifact_id: 'draft:one', title: 'Example', path: 'article.md', status: 'draft', digest: digest(initialBytes), version: 1 }
  const reservations = createReviewReservationStore({ root: join(root, 'reservations'), now: () => '2026-08-07T00:00:00.000Z' })
  const journal = createJourneyJournal(join(root, 'journal'), { now: () => '2026-08-07T00:00:00.000Z' })
  const promotion = createDraftPromotion({
    roots: { knowledgeRoot: root }, journal, reservations, hooks, durableHooks, projection, now: () => '2026-08-07T00:00:00.000Z',
    artifactReader: { inventoryPreview: async () => artifact },
  })
  return { root, path, journal, promotion, reservations, setArtifact: value => { artifact = { ...artifact, ...value } } }
}

afterEach(() => roots.splice(0).forEach(path => rmSync(path, { recursive: true, force: true })))

describe('draft promotion', () => {
  it('changes only the draft frontmatter status and records both byte digests', async () => {
    const { path, promotion, reservations, journal } = harness()
    const result = await promotion.promote('draft:one', request)
    expect(readFileSync(path, 'utf8')).toBe(published)
    expect(result).toMatchObject({ status: 'published', reviewed_digest: digest(draft), resulting_digest: digest(published) })
    await expect(reservations.read('draft:one', request.request_id)).resolves.toMatchObject({
      state: 'completed', reviewed_digest: digest(draft), resulting_digest: digest(published),
    })
    expect(await journal.read()).toEqual([expect.objectContaining({
      event_id: 'journey:promotion:promote-1', type: 'review.promoted', actor: 'qa', reason: 'Ready to publish.',
      artifact_id: 'draft:one', artifact_digest: digest(draft), previous_status: 'draft', resulting_status: 'published',
      review_status: 'published', application_state: 'applied', source_path: 'article.md',
      reviewed_digest: digest(draft), resulting_digest: digest(published),
    })])
  })

  it.each([
    ['stale digest', {}, { expected_digest: digest(`${draft}stale`) }],
    ['wrong version', {}, { expected_version: 2 }],
    ['missing draft frontmatter', { initialBytes: '---\ntitle: Example\n---\nBody\n' }, {}],
  ])('projects %s as ineligible without writes, events, or reservations', async (_name, options, expected) => {
    const { path, promotion, journal, reservations } = harness(options)
    const before = readFileSync(path)
    const eligibility = await promotion.promotionEligibility('draft:one', {
      expected_digest: expected.expected_digest ?? digest(before),
      expected_version: expected.expected_version ?? 1,
      expected_status: 'draft',
    })

    expect(eligibility).toMatchObject({ eligible: false, artifact_id: 'draft:one', version: 1, status: 'draft' })
    expect(readFileSync(path)).toEqual(before)
    expect(await journal.read()).toEqual([])
    await expect(reservations.read('draft:one', request.request_id)).resolves.toBeNull()
  })

  it('projects an exact current Draft as eligible without claiming the promotion', async () => {
    const { path, promotion, journal, reservations } = harness()
    const before = readFileSync(path)

    const eligibility = await promotion.promotionEligibility('draft:one', {
      expected_digest: digest(before), expected_version: 1, expected_status: 'draft',
    })

    expect(eligibility).toEqual({
      eligible: true, artifact_id: 'draft:one', digest: digest(before), version: 1, status: 'draft',
    })
    expect(readFileSync(path)).toEqual(before)
    expect(await journal.read()).toEqual([])
    await expect(reservations.read('draft:one', request.request_id)).resolves.toBeNull()
  })

  it.each([
    ['before-write', 'beforeWrite'],
    ['after-write-before-event', 'afterWrite'],
    ['after-event-before-complete', 'afterEvent'],
    ['after-projection-before-complete', 'afterProjection'],
  ])('recovers exactly once after %s interruption', async (_name, hook) => {
    const hooks = { [hook]: async () => { throw new Error(`interrupt:${hook}`) } }
    const { path, promotion, journal, reservations } = harness({ hooks })
    await expect(promotion.promote('draft:one', request)).rejects.toThrow(`interrupt:${hook}`)
    const recovered = createDraftPromotion({
      roots: { knowledgeRoot: join(path, '..') }, journal, reservations,
      now: () => '2026-08-08T00:00:00.000Z',
      artifactReader: { inventoryPreview: async () => ({ artifact_id: 'draft:one', title: 'Example', path: 'article.md', status: 'draft', digest: digest(draft), version: 1 }) },
    })
    const result = await recovered.promote('draft:one', request)
    const replay = await recovered.promote('draft:one', request)
    const events = await journal.read({ artifact_id: 'draft:one' })
    const reservation = await reservations.read('draft:one', request.request_id)
    expect(readFileSync(path, 'utf8')).toBe(published)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ event_id: 'journey:promotion:promote-1', created_at: '2026-08-07T00:00:00.000Z', reviewed_digest: digest(draft), resulting_digest: digest(published) })
    expect(result).toMatchObject({ event: events[0], reviewed_digest: digest(draft), resulting_digest: digest(published), status: 'published' })
    expect(omitDeduplicated(replay)).toEqual(result)
    expect(reservation).toMatchObject({ state: 'completed', reviewed_digest: digest(draft), resulting_digest: digest(published) })
  })

  it('recovers a legacy promotion whose durable event used a later timestamp', async () => {
    const { path, journal, reservations } = harness()
    await reservations.run('draft:one', { ...request, action: 'promote' }, ({ save }) => save({
      reviewed_digest: digest(draft), resulting_digest: digest(published), path,
    }))
    writeFileSync(path, published)
    await journal.append({
      event_id: 'journey:promotion:promote-1', type: 'review.promoted', actor: 'qa', summary: 'Promoted Example',
      artifact_id: 'draft:one', artifact_digest: digest(draft), status: 'published', application_state: 'applied',
      reason: request.comment, evidence_refs: [], reviewed_digest: digest(draft), resulting_digest: digest(published),
      created_at: '2026-08-07T00:01:00.000Z', previous_status: 'draft', resulting_status: 'published', source_path: 'article.md',
    })
    const recovered = createDraftPromotion({
      roots: { knowledgeRoot: join(path, '..') }, journal, reservations,
      artifactReader: { inventoryPreview: async () => ({ artifact_id: 'draft:one', title: 'Example', path: 'article.md', status: 'draft', digest: digest(draft), version: 1 }) },
    })

    const result = await recovered.promote('draft:one', request)

    expect(result.event).toMatchObject({ event_id: 'journey:promotion:promote-1', created_at: '2026-08-07T00:01:00.000Z', deduplicated: true })
    expect(await journal.read()).toHaveLength(1)
    await expect(reservations.read('draft:one', request.request_id)).resolves.toMatchObject({ state: 'completed' })
  })

  it('fsyncs promoted bytes and their directory before rebuilding projection', async () => {
    const order = []
    const { promotion } = harness({
      durableHooks: {
        afterFileSync: async () => order.push('file-fsync'),
        afterDirectorySync: async () => order.push('directory-fsync'),
      },
      hooks: { afterWrite: async () => order.push('write-complete') },
      projection: async () => order.push('projection'),
    })

    await promotion.promote('draft:one', request)

    expect(order).toEqual(['file-fsync', 'directory-fsync', 'write-complete', 'projection'])
  })

  it('retains externally changed bytes when the compare-and-replace fence fails', async () => {
    const external = `${draft}External change\n`
    const { path, promotion, journal } = harness({ hooks: { beforeWrite: async () => writeFileSync(path, external) } })
    await expect(promotion.promote('draft:one', request)).rejects.toMatchObject({ code: 'REVIEW_PROMOTION_CONFLICT' })
    expect(readFileSync(path, 'utf8')).toBe(external)
    expect(await journal.read()).toEqual([])
  })

  it('terminates a post-claim conflict so a new request can proceed', async () => {
    let race = true
    const { path, promotion, reservations } = harness({ hooks: { afterClaim: async () => {
      if (race) { race = false; writeFileSync(path, `${draft}Concurrent edit.\n`) }
    } } })
    await expect(promotion.promote('draft:one', request)).rejects.toMatchObject({ code: 'REVIEW_PROMOTION_CONFLICT' })
    await expect(reservations.read('draft:one', request.request_id)).resolves.toMatchObject({ state: 'failed' })

    writeFileSync(path, draft)
    await expect(promotion.promote('draft:one', { ...request, request_id: 'promote-2' })).resolves.toMatchObject({ status: 'published' })
  })

  it('fails a claimed default-Draft artifact whose bytes lack draft frontmatter', async () => {
    const malformed = '---\ntitle: Example\n---\nBody\n'
    const { path, promotion, reservations, setArtifact } = harness({ initialBytes: malformed })
    const malformedRequest = { ...request, expected_digest: digest(malformed) }

    await expect(promotion.promote('draft:one', malformedRequest)).rejects.toMatchObject({
      code: 'REVIEW_PROMOTION_CONFLICT', message: expect.stringContaining('frontmatter'),
    })
    await expect(reservations.read('draft:one', request.request_id)).resolves.toMatchObject({
      state: 'failed', error: { code: 'REVIEW_PROMOTION_CONFLICT' },
    })

    writeFileSync(path, draft)
    setArtifact({ digest: digest(draft) })
    await expect(promotion.promote('draft:one', { ...request, request_id: 'promote-after-malformed' }))
      .resolves.toMatchObject({ status: 'published' })
  })

  it('serializes same-request callers through a deterministic write barrier', async () => {
    const entered = deferred()
    const release = deferred()
    const { path, promotion, journal } = harness({ hooks: { beforeWrite: async () => { entered.resolve(); await release.promise } } })
    const first = promotion.promote('draft:one', request)
    await entered.promise
    const second = promotion.promote('draft:one', request)
    release.resolve()
    const [result, replay] = await Promise.all([first, second])
    expect(readFileSync(path, 'utf8')).toBe(published)
    expect(await journal.read({ artifact_id: 'draft:one' })).toHaveLength(1)
    expect(omitDeduplicated(replay)).toEqual(result)
  })
})
