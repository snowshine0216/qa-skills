// readPending (#1268): the manifest awaiting outputs and each request's status, over real run folders.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { readPending } from '../../lib/dispatch/pendingIo.mjs'
import { buildJudgeManifest } from '../../lib/judgment/manifest.mjs'
import { buildRepairManifest, previousPath } from '../../lib/judgment/repair.mjs'
import { buildSynthManifest } from '../../lib/judgment/synth.mjs'
import { buildSynthRepairManifest } from '../../lib/judgment/synthRepair.mjs'
import { retryManifest } from '../../lib/hand/retry.mjs'

const RUN_ID = 'reporteditor:2026-11-24'
const AT = '2026-11-24T10:00:00Z'
const AT_MS = Date.parse(AT)
const BEFORE = new Date(AT_MS - 60_000)
const AFTER = new Date(AT_MS + 60_000)

let runDir
beforeEach(() => { runDir = realpathSync(mkdtempSync(join(tmpdir(), 'ar-pending-'))) })
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

const write = (rel, text, mtime) => {
  const path = join(runDir, rel)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
  if (mtime) utimesSync(path, mtime, mtime)
  return path
}
const writeJson = (rel, value, mtime) => write(rel, `${JSON.stringify(value, null, 2)}\n`, mtime)

const CLUSTERS = [
  { id: 'A_WDIO#1:none:aaaa1111', slug: 'A_1', cases: 2, images: 2 },
  { id: 'B_WDIO#2:none:bbbb2222', slug: 'B_2', cases: 1, images: 0 },
  { id: 'C_WDIO#3:none:cccc3333', slug: 'C_3', cases: 1, images: 1 },
]
const inputText = (images) => `${JSON.stringify({ kind: 'JudgeInput', cases: [], images: images.map((p) => ({ path: p })) }, null, 2)}\n`

describe('judge manifest (awaiting-judgment)', () => {
  it('per request: missing, written-since-dispatch or stale against run.json judgment.preparedAt; missing and stale name the input size and images', async () => {
    writeJson('judgment/manifest.json', buildJudgeManifest({ runId: RUN_ID, runDir, clusters: CLUSTERS }), BEFORE)
    const aInput = inputText(['shots/a1.png', 'shots/a2.png'])
    write('judgment/in/A_1.json', aInput)
    write('judgment/in/B_2.json', inputText([]))
    write('judgment/in/C_3.json', inputText(['shots/c.png']))
    writeJson('judgment/out/B_2.json', { results: [] }, AFTER)
    writeJson('judgment/out/C_3.json', { results: [] }, BEFORE)

    const out = await readPending(runDir, { state: 'awaiting-judgment', judgment: { preparedAt: AT } })

    expect(out).toMatchObject({ stage: 'judge', manifest: join(runDir, 'judgment/manifest.json'), dispatchedAt: AT, dispatchedAtSource: 'run.json judgment.preparedAt' })
    expect(out.requests).toEqual([
      { label: 'judge:A_1', cluster: CLUSTERS[0].id, output_file: join(runDir, 'judgment/out/A_1.json'), status: 'missing', input: { file: 'judgment/in/A_1.json', bytes: Buffer.byteLength(aInput), images: 2 } },
      { label: 'judge:B_2', cluster: CLUSTERS[1].id, output_file: join(runDir, 'judgment/out/B_2.json'), status: 'written-since-dispatch', writtenAt: AFTER.toISOString() },
      expect.objectContaining({ label: 'judge:C_3', status: 'stale', writtenAt: BEFORE.toISOString(), input: expect.objectContaining({ file: 'judgment/in/C_3.json', images: 1 }) }),
    ])
    expect(out.summary).toEqual({ total: 3, missing: 1, written: 1, stale: 1, ready: false })
  })

  it('a missing frozen input is reported as unknown size, never a throw', async () => {
    writeJson('judgment/manifest.json', buildJudgeManifest({ runId: RUN_ID, runDir, clusters: CLUSTERS.slice(0, 1) }))
    const out = await readPending(runDir, { state: 'awaiting-judgment', judgment: { preparedAt: AT } })
    expect(out.requests[0].input).toEqual({ file: 'judgment/in/A_1.json', bytes: null, images: null })
  })
})

describe('judge repair manifest (awaiting-repair)', () => {
  it('an invalid first output never moved aside is stale; a fresh one is written; dispatch time from judgment.repair.preparedAt', async () => {
    const [a, b] = buildJudgeManifest({ runId: RUN_ID, runDir, clusters: CLUSTERS.slice(0, 2) }).requests
    const failures = [{ request: a, errors: ['x'], previous: previousPath(a) }, { request: b, errors: ['output: missing'], previous: null }]
    writeJson('judgment/repair/manifest.json', buildRepairManifest({ runId: RUN_ID, runDir, failures }))
    write('judgment/in/A_1.json', inputText(['shots/a1.png']))
    writeJson('judgment/out/A_1.json', { results: 'bad' }, BEFORE)
    writeJson('judgment/out/B_2.json', { results: [] }, AFTER)

    const out = await readPending(runDir, { state: 'awaiting-repair', judgment: { preparedAt: '2026-11-24T09:00:00Z', repair: { preparedAt: AT } } })

    expect(out).toMatchObject({ stage: 'judge-repair', manifest: join(runDir, 'judgment/repair/manifest.json'), dispatchedAt: AT, dispatchedAtSource: 'run.json judgment.repair.preparedAt' })
    expect(out.requests.map((r) => [r.label, r.status])).toEqual([['judge-repair:A_1', 'stale'], ['judge-repair:B_2', 'written-since-dispatch']])
    expect(out.requests[0].input).toMatchObject({ file: 'judgment/in/A_1.json', images: 1 })
    expect(out.summary).toEqual({ total: 2, missing: 0, written: 1, stale: 1, ready: false })
  })
})

describe('synth manifests (awaiting-synthesis)', () => {
  it('the synth request: missing, dispatch time from synthesis.preparedAt, no judge input facts', async () => {
    writeJson('judgment/synth-manifest.json', buildSynthManifest({ runId: RUN_ID, runDir }))
    const out = await readPending(runDir, { state: 'awaiting-synthesis', synthesis: { preparedAt: AT } })
    expect(out).toMatchObject({ stage: 'synth', manifest: join(runDir, 'judgment/synth-manifest.json'), dispatchedAtSource: 'run.json synthesis.preparedAt' })
    expect(out.requests).toEqual([{ label: 'synth', output_file: join(runDir, 'judgment/out/_synth.json'), status: 'missing' }])
    expect(out.summary).toMatchObject({ total: 1, missing: 1, ready: false })
  })

  it('inside the repair round: the synth repair request, written since synthesis.repair.preparedAt', async () => {
    writeJson('judgment/repair/synth-manifest.json', buildSynthRepairManifest({ runId: RUN_ID, runDir, errors: ['x'], previous: null }))
    writeJson('judgment/out/_synth.json', { notes: [] }, AFTER)
    const out = await readPending(runDir, { state: 'awaiting-synthesis', synthesis: { preparedAt: 'x', repair: { preparedAt: AT } } })
    expect(out).toMatchObject({ stage: 'synth-repair', manifest: join(runDir, 'judgment/repair/synth-manifest.json'), dispatchedAtSource: 'run.json synthesis.repair.preparedAt' })
    expect(out.requests).toEqual([{ label: 'synth-repair', output_file: join(runDir, 'judgment/out/_synth.json'), status: 'written-since-dispatch', writtenAt: AFTER.toISOString() }])
    expect(out.summary).toEqual({ total: 1, missing: 0, written: 1, stale: 0, ready: true })
  })
})

const handRequest = (slug) => ({
  ...buildDispatchRequest({ agentName: 'automation-review-hand', args: { label: `hand:${slug}`, task: `check ${slug}`, output_file: join(runDir, `hand/${slug}.json`) } }),
  caseId: `${RUN_ID}:${slug}`, tcId: slug, slug, output: `hand/${slug}.json`,
})
const handManifest = (slugs, batch) => ({ apiVersion: 'automation-review/v1', kind: 'HandManifest', stage: 'hand', runDir, sequential: true, batch, requests: slugs.map(handRequest) })

describe('hand manifests (awaiting-hand)', () => {
  it('batch 1: hand/manifest.json, dispatch time from hand.startedAt', async () => {
    writeJson('hand/manifest.json', handManifest(['t1', 't2'], { index: 1, of: 1 }))
    writeJson('hand/t1.json', { verdict: 'PASS' }, AFTER)
    const out = await readPending(runDir, { state: 'awaiting-hand', hand: { startedAt: AT, manifest: 'hand/manifest.json' } })
    expect(out).toMatchObject({ stage: 'hand', manifest: join(runDir, 'hand/manifest.json'), batch: { index: 1, of: 1 }, dispatchedAt: AT, dispatchedAtSource: 'run.json hand.startedAt' })
    expect(out.requests).toEqual([
      { label: 'hand:t1', caseId: `${RUN_ID}:t1`, output_file: join(runDir, 'hand/t1.json'), status: 'written-since-dispatch', writtenAt: AFTER.toISOString() },
      { label: 'hand:t2', caseId: `${RUN_ID}:t2`, output_file: join(runDir, 'hand/t2.json'), status: 'missing' },
    ])
  })

  it('batch n: hand/manifest-batch-<n>.json, dispatch time from its mtime (no recorded time)', async () => {
    writeJson('hand/manifest.json', handManifest(['t1'], { index: 1, of: 2 }), BEFORE)
    writeJson('hand/manifest-batch-2.json', handManifest(['t3', 't4'], { index: 2, of: 2 }), new Date(AT_MS))
    writeJson('hand/t3.json', { verdict: 'PASS' }, AFTER)
    const hand = { startedAt: '2026-11-24T08:00:00Z', batch: 2, batches: [{ manifest: 'hand/manifest.json' }, { manifest: 'hand/manifest-batch-2.json' }], manifest: 'hand/manifest-batch-2.json' }
    const out = await readPending(runDir, { state: 'awaiting-hand', hand })
    expect(out).toMatchObject({ stage: 'hand', manifest: join(runDir, 'hand/manifest-batch-2.json'), batch: { index: 2, of: 2 }, dispatchedAt: new Date(AT_MS).toISOString(), dispatchedAtSource: 'manifest mtime' })
    expect(out.requests.map((r) => [r.caseId, r.status])).toEqual([[`${RUN_ID}:t3`, 'written-since-dispatch'], [`${RUN_ID}:t4`, 'missing']])
    expect(out.summary).toEqual({ total: 2, missing: 1, written: 1, stale: 0, ready: false })
  })

  it('a retry round: the batch\'s retry manifest only; an output older than it is stale', async () => {
    const first = handManifest(['t1', 't2', 't3'], { index: 1, of: 1 })
    writeJson('hand/manifest.json', first, BEFORE)
    const retry = retryManifest({ manifest: first, retry: [{ caseId: `${RUN_ID}:t1`, verdict: 'INCONCLUSIVE (no output)' }, { caseId: `${RUN_ID}:t2`, verdict: 'INCONCLUSIVE (invalid output: x)' }] })
    writeJson('hand/manifest-retry.json', retry, new Date(AT_MS))
    writeJson('hand/t1.json', { verdict: 'PASS' }, BEFORE)
    writeJson('hand/t2.json', { verdict: 'PASS' }, AFTER)
    writeJson('hand/t3.json', { verdict: 'PASS' }, BEFORE)
    const out = await readPending(runDir, { state: 'awaiting-hand', hand: { startedAt: '2026-11-24T08:00:00Z', manifest: 'hand/manifest.json', retry: { manifest: 'hand/manifest-retry.json' } } })
    expect(out).toMatchObject({ stage: 'hand-retry', manifest: join(runDir, 'hand/manifest-retry.json'), dispatchedAtSource: 'manifest mtime' })
    expect(out.requests.map((r) => [r.label, r.status])).toEqual([['hand:t1:retry', 'stale'], ['hand:t2:retry', 'written-since-dispatch']])
    expect(out.summary).toEqual({ total: 2, missing: 0, written: 1, stale: 1, ready: false })
  })
})

describe('nothing to read', () => {
  it('a state with no manifest awaiting outputs: no manifest, no request, an empty summary', async () => {
    expect(await readPending(runDir, { state: 'handed-off' })).toEqual({
      stage: null, manifest: null, requests: [], summary: { total: 0, missing: 0, written: 0, stale: 0, ready: true },
    })
  })

  it('the awaited manifest is missing or not a manifest: an error naming the file', async () => {
    expect(await readPending(runDir, { state: 'awaiting-judgment', judgment: { preparedAt: AT } })).toEqual({ error: 'judgment/manifest.json is missing or not a manifest (no requests list)' })
    write('judgment/manifest.json', '{ not json')
    expect(await readPending(runDir, { state: 'awaiting-judgment', judgment: { preparedAt: AT } })).toEqual({ error: 'judgment/manifest.json is missing or not a manifest (no requests list)' })
  })
})
