import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { githubPackage, githubSearch, pullDetail, pullDetailError, pullRequest } from './fixtures/github-package.mjs'
import { FIRST_CAPTURE, SECOND_CAPTURE, collectRequest, workspace } from './fixtures/workspace.mjs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { suggestPullRequests, suggestionFacts, suggestionRecordId } from '../../lib/pr/suggest.mjs'
import { lastGoodOf } from '../../lib/status/pull-requests.mjs'

// T13-01 (spec (a)/(b), amendment R1): collect reads each in-scope merged PR once through GET pulls/{n},
// stores a pr-suggestion record, and re-reads only when the PR changed or its last read was unavailable.
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = workspace(); spaces.push(space); return space }
const PR_SOURCES = [{ sourceId: 'automation-prs' }]
const THIRD_CAPTURE = '2026-10-15T10:00:00+08:00'
const BODY_SENTINEL = 'SYNTHETIC-BODY-SENTINEL-7f3a'
const BLOCK = '```ai-qa\n{"schema":"ai-qa/v1","kind":"ai-fix","tcsFixed":["TC00001_01","TC00002_02"],' +
  '"tcsNotFixed":[{"id":"TC00003_03","reason":"product defect QAC-0002"}]}\n```'

const merged = (id, number, title, mergedAt, updatedAt = mergedAt) =>
  pullRequest(id, number, title, { state: 'closed', mergedAt, updatedAt })
const PRS = {
  fixed: merged(7201, 201, 'QAC-569; stabilize export oracles', '2026-10-09T02:00:00Z'),
  failing: merged(7202, 202, 'QAC-0001: WDIO coverage for grid', '2026-10-10T02:00:00Z'),
  open: pullRequest(7203, 203, 'QAC-569; open work', {}),
  unmerged: pullRequest(7204, 204, 'QAC-569; superseded', { state: 'closed' }),
  draft: pullRequest(7207, 207, 'QAC-569; draft work', { draft: true }),
  // Merged 2026-09-30 15:59:59Z = 09-30 23:59:59 (UTC+8): one second before scope.
  early: merged(7205, 205, 'QAC-569; before scope', '2026-09-30T15:59:59Z'),
  // Merged exactly at 2026-10-01 00:00 (UTC+8): in scope.
  boundary: merged(7206, 206, 'Update helpers', '2026-09-30T16:00:00Z'),
}
const search = (...items) => githubSearch([items])
const DETAILS = {
  fixed: pullDetail(201, { headRef: 'fix/export-oracles-20261009', additions: 230, deletions: 39, changedFiles: 13,
    mergedAt: '2026-10-09T02:00:00Z', body: `${BODY_SENTINEL}\n\n${BLOCK}\n` }),
  failing: pullDetail(202, { headRef: 'qa/QAC-0001-grid', additions: 849, deletions: 0, changedFiles: 7,
    mergedAt: '2026-10-10T02:00:00Z', body: `${BODY_SENTINEL} no block` }),
  boundary: pullDetail(206, { headRef: 'docs/helpers', additions: 1, deletions: 1, mergedAt: '2026-09-30T16:00:00Z', body: '' }),
}
const ALL = search(...Object.values(PRS))

const storeBytes = space => Object.fromEntries(readdirSync(space.store).sort()
  .map(name => [name, readFileSync(join(space.store, name), 'utf8')]))
const prTags = async (space, asOf) => (await space.status({ sources: PR_SOURCES, asOf, views: ['pr-tags'] }))['pr-tags']
const tagOf = (view, number) => view.pullRequests.find(item => item.number === number)
const collect = (space, now, github, pulls) => space.collect(collectRequest(now, { sources: PR_SOURCES }), githubPackage(github, pulls))

test('T13-01 one detail 404 marks that PR unread and the receipt partial; open, unmerged and pre-scope PRs get no read', async () => {
  const space = open()
  const result = await collect(space, FIRST_CAPTURE, ALL, [DETAILS.fixed, pullDetailError(202, 404), DETAILS.boundary])
  expect(result).toMatchObject({ exitCode: 0, disposition: 'partial' })
  expect(result.gaps).toContainEqual({ sourceId: 'automation-prs', code: 'detail-unavailable', number: 202, httpStatus: 404 })
  const status = await space.status({ sources: PR_SOURCES, asOf: FIRST_CAPTURE, views: ['pr-tags'] })
  const [prs] = status.inventories
  expect(prs.receipt).toMatchObject({ status: 'partial', definition: { parameterVersion: 'automation-prs-query/v2' } })
  expect(prs.receipt.definition.fieldsRequested).toContain('updated_at')
  expect(prs.receipt.details).toEqual({ inScope: 3, ok: 2, unavailable: [{ number: 202, httpStatus: 404 }] })
  const view = status['pr-tags']
  expect(view.pullRequests.map(item => item.number)).toEqual([206, 202, 201])
  expect(tagOf(view, 201)).toMatchObject({ title: 'QAC-569; stabilize export oracles', headRef: 'fix/export-oracles-20261009',
    detail: { state: 'ok' }, resultsBlock: { state: 'valid' }, confirmation: { state: 'none' }, revisions: 1,
    suggested: { kind: 'ai-fix', kindBasis: 'results-block', humanAssisted: false, tcsFixed: ['TC00001_01', 'TC00002_02'],
      tcsNotFixed: [{ id: 'TC00003_03', reason: 'product defect QAC-0002' }], tcsFixedCount: 2, tcsNotFixedCount: 1, loc: 269 },
    additions: 230, deletions: 39, changedFiles: 13 })
  expect(tagOf(view, 202)).toEqual({ number: 202, title: 'QAC-0001: WDIO coverage for grid', state: 'merged',
    mergedAt: '2026-10-10T02:00:00Z', updatedAt: '2026-10-10T02:00:00Z', headRef: null, additions: null, deletions: null,
    changedFiles: null, detail: { state: 'unavailable', httpStatus: 404 }, bodyDigest: null, resultsBlock: null, suggested: null,
    confirmation: { state: 'none' }, revisions: 1, fetchedAt: FIRST_CAPTURE, lastGood: null })
  expect(tagOf(view, 206).suggested).toMatchObject({ kind: 'unknown', kindBasis: 'no-match', tcsFixed: null, tcsNotFixed: null,
    tcsFixedCount: null, tcsNotFixedCount: null, loc: 2 })
  expect(tagOf(view, 206).resultsBlock).toEqual({ state: 'absent' })
  expect(tagOf(view, 201)).toMatchObject({ lastGood: null, factsDigest: expect.stringMatching(/^[0-9a-f]{64}$/) })
  expect(view).toMatchObject({ open: 2, closedUnmerged: [204], unread: 1, stale: 0 })
  expect(view.lines).toEqual([
    '#206 docs/helpers · unknown (no-match) · assisted: no · fixed – / not fixed – · LOC 2 (+1/−1) · confirmation: none',
    '#202 · unread (detail unavailable, HTTP 404) · confirmation: none',
    '#201 fix/export-oracles-20261009 · ai-fix (results-block) · assisted: no · fixed 2 / not fixed 1 · LOC 269 (+230/−39) · confirmation: none',
    'open: 2, asked after merge'])
})

test('T13-01 the PR body is never stored; only its digest is kept', async () => {
  const space = open()
  await collect(space, FIRST_CAPTURE, ALL, [DETAILS.fixed, DETAILS.failing, DETAILS.boundary])
  const bytes = Object.values(storeBytes(space)).join('\n')
  expect(bytes).not.toContain(BODY_SENTINEL)
  expect(bytes).not.toContain('product defect QAC-0002\\n')
  const view = await prTags(space, FIRST_CAPTURE)
  expect(tagOf(view, 201).bodyDigest).toMatch(/^[0-9a-f]{64}$/)
  expect(tagOf(view, 201).bodyDigest).not.toBe(tagOf(view, 202).bodyDigest)
  expect(Object.keys(tagOf(view, 201))).not.toContain('body')
})

test('T13-01 R1: an unavailable PR is re-read every run; unchanged PRs that read fine are not; the receipt is complete once all read', async () => {
  const space = open()
  await collect(space, FIRST_CAPTURE, ALL, [DETAILS.fixed, pullDetailError(202, 502), DETAILS.boundary])
  // Still failing: re-read (same status, same facts, no new revision) and the receipt stays partial.
  // Only 202 is retained: any read of 201 or 206 would be refused and change their records.
  const still = await collect(space, SECOND_CAPTURE, ALL, [pullDetailError(202, 502)])
  expect(still).toMatchObject({ disposition: 'partial' })
  let status = await space.status({ sources: PR_SOURCES, asOf: SECOND_CAPTURE, views: ['pr-tags'] })
  expect(status.inventories[0].receipt.details).toEqual({ inScope: 3, ok: 2, unavailable: [{ number: 202, httpStatus: 502 }] })
  expect(tagOf(status['pr-tags'], 202)).toMatchObject({ detail: { state: 'unavailable', httpStatus: 502 }, revisions: 1 })
  // Recovered: a new revision with the facts, and the receipt is complete.
  const recovered = await collect(space, THIRD_CAPTURE, ALL, [DETAILS.failing])
  expect(recovered).toMatchObject({ disposition: 'complete', gaps: [] })
  status = await space.status({ sources: PR_SOURCES, asOf: THIRD_CAPTURE, views: ['pr-tags'] })
  expect(status.inventories[0].receipt).toMatchObject({ status: 'complete', details: { inScope: 3, ok: 3, unavailable: [] } })
  const view = status['pr-tags']
  expect(tagOf(view, 202)).toMatchObject({ revisions: 2, detail: { state: 'ok' }, headRef: 'qa/QAC-0001-grid',
    suggested: { kind: 'new-automation', kindBasis: 'branch', loc: 849 }, fetchedAt: THIRD_CAPTURE })
  expect(tagOf(view, 201)).toMatchObject({ revisions: 1, detail: { state: 'ok' }, fetchedAt: FIRST_CAPTURE })
  expect(view.unread).toBe(0)
})

test('T13-01 a rerun with unchanged updated_at makes no detail read and is a no-op', async () => {
  const space = open()
  const pulls = [DETAILS.fixed, DETAILS.failing, DETAILS.boundary]
  const first = await collect(space, FIRST_CAPTURE, ALL, pulls)
  expect(first).toMatchObject({ disposition: 'complete' })
  const before = storeBytes(space)
  const replay = await collect(space, FIRST_CAPTURE, ALL, pulls)
  expect(replay).toMatchObject({ disposition: 'complete', runId: first.runId })
  expect(storeBytes(space)).toEqual(before)
  // A later run with no detail pages at all: nothing is read, so nothing fails and no suggestion changes.
  const later = await collect(space, SECOND_CAPTURE, ALL, [])
  expect(later).toMatchObject({ disposition: 'complete' })
  const status = await space.status({ sources: PR_SOURCES, asOf: SECOND_CAPTURE, views: ['pr-tags'] })
  expect(status.inventories[0].receipt.details).toEqual({ inScope: 3, ok: 3, unavailable: [] })
  expect(status['pr-tags'].pullRequests.map(item => [item.number, item.revisions, item.fetchedAt]))
    .toEqual([[206, 1, FIRST_CAPTURE], [202, 1, FIRST_CAPTURE], [201, 1, FIRST_CAPTURE]])
})

test('T13-01 a changed updated_at gives a detail read and a new suggestion revision; history is kept', async () => {
  const space = open()
  await collect(space, FIRST_CAPTURE, ALL, [DETAILS.fixed, DETAILS.failing, DETAILS.boundary])
  const edited = { ...PRS.fixed, title: 'QAC-569; stabilize export oracles (edited)', updated_at: '2026-10-12T02:00:00Z' }
  const changedDetail = pullDetail(201, { headRef: 'fix/export-oracles-20261009', additions: 231, deletions: 39, changedFiles: 13,
    mergedAt: '2026-10-09T02:00:00Z', body: 'edited body' })
  await collect(space, SECOND_CAPTURE, search(edited, PRS.failing, PRS.open, PRS.unmerged, PRS.early, PRS.boundary), [changedDetail])
  const view = await prTags(space, SECOND_CAPTURE)
  expect(tagOf(view, 201)).toMatchObject({ revisions: 2, title: 'QAC-569; stabilize export oracles (edited)',
    updatedAt: '2026-10-12T02:00:00Z', resultsBlock: { state: 'absent' },
    suggested: { kind: 'ai-fix', kindBasis: 'branch', tcsFixed: null, tcsFixedCount: null, loc: 270 }, fetchedAt: SECOND_CAPTURE })
  expect(tagOf(view, 202).revisions).toBe(1)
})

test('T13-01 a changed updated_at with identical detail facts is still a new revision (updatedAt is a fact)', async () => {
  const space = open()
  await collect(space, FIRST_CAPTURE, ALL, [DETAILS.fixed, DETAILS.failing, DETAILS.boundary])
  const factsDigest = tagOf(await prTags(space, FIRST_CAPTURE), 206).factsDigest
  const touched = { ...PRS.boundary, updated_at: '2026-10-12T02:00:00Z' }
  await collect(space, SECOND_CAPTURE, search(PRS.fixed, PRS.failing, PRS.open, PRS.unmerged, PRS.early, touched), [DETAILS.boundary])
  // The facts digest (title, branch, LOC, results block) is stable: updatedAt and fetchedAt are not in it.
  expect(tagOf(await prTags(space, SECOND_CAPTURE), 206)).toMatchObject({ revisions: 2, updatedAt: '2026-10-12T02:00:00Z', factsDigest })
})

test('T13-01 facts that return to an earlier revision append a new revision, never a source conflict', async () => {
  const space = open()
  const at = hour => `2026-10-14T${hour}:00:00+08:00`
  const withFailing = updatedAt => search(PRS.fixed, { ...PRS.failing, updated_at: updatedAt }, PRS.open, PRS.unmerged, PRS.early, PRS.boundary)
  const others = [DETAILS.fixed, DETAILS.boundary]
  await collect(space, at('08'), withFailing('2026-10-10T02:00:00Z'), [...others, pullDetailError(202, 404)])
  await collect(space, at('09'), withFailing('2026-10-10T02:00:00Z'), [DETAILS.failing])
  await collect(space, at('10'), withFailing('2026-10-12T02:00:00Z'), [pullDetailError(202, 404)])
  // updated_at back to the first value and the read fails again: the same facts as revision 1.
  const back = await collect(space, at('11'), withFailing('2026-10-10T02:00:00Z'), [pullDetailError(202, 404)])
  expect(back).toMatchObject({ exitCode: 0, disposition: 'partial', events: { conflicts: [] } })
  const view = await prTags(space, at('11'))
  expect(tagOf(view, 202)).toMatchObject({ revisions: 4, updatedAt: '2026-10-10T02:00:00Z',
    detail: { state: 'unavailable', httpStatus: 404 }, fetchedAt: at('11') })
})

test('T13-01 an invalid results block is shown with its reason and leaves the TC counts blank', async () => {
  const space = open()
  const twoBlocks = pullDetail(201, { headRef: 'fix/export-oracles-20261009', additions: 230, deletions: 39,
    mergedAt: '2026-10-09T02:00:00Z', body: `${BLOCK}\n\n${BLOCK}` })
  await collect(space, FIRST_CAPTURE, ALL, [twoBlocks, DETAILS.failing, DETAILS.boundary])
  const view = await prTags(space, FIRST_CAPTURE)
  expect(tagOf(view, 201)).toMatchObject({ resultsBlock: { state: 'invalid', reason: 'multiple-blocks' },
    suggested: { kind: 'ai-fix', kindBasis: 'branch', tcsFixed: null, tcsNotFixed: null, tcsFixedCount: null, tcsNotFixedCount: null, loc: 269 } })
  expect(view.lines).toContain('#201 fix/export-oracles-20261009 · ai-fix (branch) · assisted: no · fixed – / not fixed – · ' +
    'LOC 269 (+230/−39) · results block invalid (multiple-blocks) · confirmation: none')
})

// Review B1/N8: suggestPullRequests called directly over the same temp store, with one store call made to fail.
const progressStore = space => createEvidenceStore({ fixtureRoot: space.store, collection: 'progress' })
const readPullOf = details => async number => details.find(detail => detail.number === number).response
const suggestDirect = (store, items, details) => suggestPullRequests({ items, store, readPull: readPullOf(details),
  envelope: { actor: 'qa-progress-collector', recordedAt: FIRST_CAPTURE }, now: FIRST_CAPTURE })

test('T13-01 B1: a run interrupted after a suggestion append still lists that PR once a later run completes', async () => {
  const space = open()
  const store = progressStore(space)
  let suggestionAppends = 0
  const failingSecondAppend = { ...store, append: async record => {
    if (record.kind === 'qa-progress-pr-suggestion' && ++suggestionAppends === 2) throw new Error('EIO: simulated disk error')
    return store.append(record)
  } }
  await expect(suggestDirect(failingSecondAppend, [PRS.fixed, PRS.failing], [DETAILS.fixed, DETAILS.failing]))
    .rejects.toThrow('EIO: simulated disk error')
  expect((await store.read(suggestionRecordId(201)))?.history).toHaveLength(1)
  // The rerun skips 201 (updated_at unchanged, last read ok) but must still index it.
  const rerun = await collect(space, SECOND_CAPTURE, search(PRS.fixed, PRS.failing), [DETAILS.failing])
  expect(rerun).toMatchObject({ exitCode: 0, disposition: 'complete' })
  const status = await space.status({ sources: PR_SOURCES, asOf: SECOND_CAPTURE, views: ['pr-tags'] })
  expect(status.inventories[0].receipt.details).toEqual({ inScope: 2, ok: 2, unavailable: [] })
  expect(status['pr-tags'].pullRequests.map(item => [item.number, item.revisions])).toEqual([[202, 1], [201, 1]])
  // Replaying the completed run changes no byte.
  const before = storeBytes(space)
  await collect(space, SECOND_CAPTURE, search(PRS.fixed, PRS.failing), [DETAILS.failing])
  expect(storeBytes(space)).toEqual(before)
})

test('T13-01 review N11: a run whose index write fails lists every PR once a later run completes', async () => {
  const space = open()
  const store = progressStore(space)
  const failingIndex = { ...store, append: async record => {
    if (record.kind === 'qa-progress-index') throw new Error('EIO: simulated index write error')
    return store.append(record)
  } }
  await expect(suggestDirect(failingIndex, [PRS.fixed, PRS.failing], [DETAILS.fixed, DETAILS.failing]))
    .rejects.toThrow('EIO: simulated index write error')
  expect(await store.read('qp-index-pr-suggestions')).toBeNull()
  // The rerun reads nothing (both PRs unchanged and read fine) but must index both.
  const rerun = await collect(space, SECOND_CAPTURE, search(PRS.fixed, PRS.failing), [])
  expect(rerun).toMatchObject({ exitCode: 0, disposition: 'complete' })
  const view = await prTags(space, SECOND_CAPTURE)
  expect(view.pullRequests.map(item => [item.number, item.revisions])).toEqual([[202, 1], [201, 1]])
  const before = storeBytes(space)
  await collect(space, SECOND_CAPTURE, search(PRS.fixed, PRS.failing), [])
  expect(storeBytes(space)).toEqual(before)
})

test('T13-01 N8: a suggestion append is read back; a mismatched read-back fails the run before the index is written', async () => {
  const space = open()
  const store = progressStore(space)
  const badReadback = { ...store, read: async (id, options) => {
    const record = await store.read(id, options)
    return options?.revision && id === suggestionRecordId(201) ? { ...record, digest: 'f'.repeat(64) } : record
  } }
  await expect(suggestDirect(badReadback, [PRS.fixed], [DETAILS.fixed])).rejects.toThrow('READBACK_FAILURE')
  expect(await store.read('qp-index-pr-suggestions')).toBeNull()
})

// Amendment R2, refined G3: a failed read never hides the last good suggestion; 'unread' means never read.
test('T13-01 R2 a failed re-read keeps the last good suggestion reachable, shown as a stale read', async () => {
  const space = open()
  await collect(space, FIRST_CAPTURE, ALL, [DETAILS.fixed, DETAILS.failing, DETAILS.boundary])
  const good = tagOf(await prTags(space, FIRST_CAPTURE), 202)
  const touched = { ...PRS.failing, updated_at: '2026-10-12T02:00:00Z' }
  const failed = await collect(space, SECOND_CAPTURE, search(PRS.fixed, touched, PRS.boundary), [pullDetailError(202, 502)])
  expect(failed).toMatchObject({ disposition: 'partial' })
  let view = await prTags(space, SECOND_CAPTURE)
  expect(tagOf(view, 202)).toMatchObject({ revisions: 2, detail: { state: 'unavailable', httpStatus: 502 }, suggested: null,
    updatedAt: '2026-10-12T02:00:00Z', fetchedAt: SECOND_CAPTURE,
    lastGood: { revision: 1, fetchedAt: FIRST_CAPTURE, factsDigest: good.factsDigest, title: good.title, headRef: 'qa/QAC-0001-grid',
      additions: 849, deletions: 0, resultsBlock: { state: 'absent' }, suggested: good.suggested } })
  expect(view).toMatchObject({ unread: 0, stale: 1 })
  // Review N13: T13-02 derives the same last good read from the record.
  expect(lastGoodOf(await progressStore(space).read(suggestionRecordId(202)))).toEqual(tagOf(view, 202).lastGood)
  expect(view.lines).toContain('#202 qa/QAC-0001-grid · new-automation (branch) · assisted: no · fixed – / not fixed – · ' +
    'LOC 849 (+849/−0) · stale read (detail unavailable, HTTP 502; last good read 2026-10-13T10:00:00+08:00) · confirmation: none')
  // Still failing: the same stale view, no new revision. Recovered: the fresh read replaces it.
  await collect(space, THIRD_CAPTURE, search(PRS.fixed, touched, PRS.boundary), [pullDetailError(202, 502)])
  expect(tagOf(await prTags(space, THIRD_CAPTURE), 202)).toMatchObject({ revisions: 2, lastGood: { revision: 1 } })
  await collect(space, '2026-10-16T10:00:00+08:00', search(PRS.fixed, touched, PRS.boundary), [DETAILS.failing])
  view = await prTags(space, '2026-10-16T10:00:00+08:00')
  expect(tagOf(view, 202)).toMatchObject({ revisions: 3, detail: { state: 'ok' }, lastGood: null, factsDigest: good.factsDigest })
  expect(view).toMatchObject({ unread: 0, stale: 0 })
})

test('T13-01 R2 the stale view points at the latest good revision, not the first', async () => {
  const space = open()
  const at = day => `2026-10-${day}T10:00:00+08:00`
  const withFailing = updatedAt => search(PRS.fixed, { ...PRS.failing, updated_at: updatedAt }, PRS.boundary)
  await collect(space, at('13'), withFailing('2026-10-10T02:00:00Z'), [DETAILS.fixed, DETAILS.failing, DETAILS.boundary])
  const edited = pullDetail(202, { headRef: 'qa/QAC-0001-grid-v2', additions: 900, deletions: 1, mergedAt: '2026-10-10T02:00:00Z', body: '' })
  await collect(space, at('14'), withFailing('2026-10-11T02:00:00Z'), [edited])
  await collect(space, at('15'), withFailing('2026-10-12T02:00:00Z'), [pullDetailError(202, 404)])
  expect(tagOf(await prTags(space, at('15')), 202)).toMatchObject({ revisions: 3,
    lastGood: { revision: 2, headRef: 'qa/QAC-0001-grid-v2', fetchedAt: at('14'), suggested: { loc: 901 } } })
})

test('T13-01 R2 the facts digest changes with the title, branch, LOC or results block', async () => {
  const space = open()
  await collect(space, FIRST_CAPTURE, search(PRS.fixed), [DETAILS.fixed])
  const digests = [tagOf(await prTags(space, FIRST_CAPTURE), 201).factsDigest]
  const variants = [
    [{ title: 'QAC-569; retitled' }, {}],
    [{}, { headRef: 'fix/other-branch' }],
    [{}, { additions: 231 }],
    [{}, { body: 'no block any more' }],
  ]
  for (const [index, [search_, detail]] of variants.entries()) {
    const day = `2026-10-${20 + index}T10:00:00+08:00`
    const item = { ...PRS.fixed, ...search_, updated_at: `2026-10-${20 + index}T02:00:00Z` }
    const pull = pullDetail(201, { headRef: 'fix/export-oracles-20261009', additions: 230, deletions: 39, changedFiles: 13,
      mergedAt: '2026-10-09T02:00:00Z', body: `${BLOCK}\n`, ...detail })
    await collect(space, day, search(item), [pull])
    digests.push(tagOf(await prTags(space, day), 201).factsDigest)
  }
  expect(new Set(digests).size).toBe(digests.length)
})

// Amendment R4: the digest normalises what an owner would not call a change: TC order and duplicates,
// and whitespace around or inside the title. A real change to a TC id or the title still changes it.
const digestOf = ({ title = 'QAC-569; stabilize export oracles', tcsFixed = ['TC00001_01', 'TC00002_02'],
  tcsNotFixed = [{ id: 'TC00003_03', reason: 'product defect QAC-0002' }, { id: 'TC00004_04', reason: 'flaky grid' }] } = {}) => {
  const body = `\`\`\`ai-qa\n${JSON.stringify({ schema: 'ai-qa/v1', kind: 'ai-fix', tcsFixed, tcsNotFixed })}\n\`\`\``
  const { response } = pullDetail(201, { headRef: 'fix/export-oracles-20261009', additions: 230, deletions: 39,
    mergedAt: '2026-10-09T02:00:00Z', body })
  return suggestionFacts({ ...PRS.fixed, title }, { state: 'ok', pull: response }).factsDigest
}
const NOT_FIXED = [{ id: 'TC00003_03', reason: 'product defect QAC-0002' }, { id: 'TC00004_04', reason: 'flaky grid' }]

test.each([
  ['reordered fixed TCs', { tcsFixed: ['TC00002_02', 'TC00001_01'] }],
  ['reordered not-fixed TCs', { tcsNotFixed: [...NOT_FIXED].reverse() }],
  ['duplicated fixed TCs', { tcsFixed: ['TC00001_01', 'TC00002_02', 'TC00001_01'] }],
  ['duplicated not-fixed TCs', { tcsNotFixed: [...NOT_FIXED, NOT_FIXED[0]] }],
  ['a title with trailing whitespace', { title: 'QAC-569; stabilize export oracles \t' }],
  ['a title with leading whitespace', { title: '  QAC-569; stabilize export oracles' }],
  ['a title with doubled internal spaces', { title: 'QAC-569;  stabilize export\t oracles' }],
])('T13-01 R4 %s give the same facts digest', (_name, variant) => {
  expect(digestOf(variant)).toBe(digestOf())
})

test.each([
  ['a changed fixed TC id', { tcsFixed: ['TC00001_01', 'TC00002_03'] }],
  ['a changed not-fixed TC id', { tcsNotFixed: [NOT_FIXED[0], { ...NOT_FIXED[1], id: 'TC00004_05' }] }],
  ['a TC moved between lists', { tcsFixed: ['TC00001_01'], tcsNotFixed: [...NOT_FIXED, { id: 'TC00002_02', reason: 'r' }] }],
  ['a changed title word', { title: 'QAC-569; stabilize import oracles' }],
  ['a title space removed', { title: 'QAC-569;stabilize export oracles' }],
  ['a title case change', { title: 'qac-569; stabilize export oracles' }],
])('T13-01 R4 %s still changes the facts digest', (_name, variant) => {
  expect(digestOf(variant)).not.toBe(digestOf())
})
