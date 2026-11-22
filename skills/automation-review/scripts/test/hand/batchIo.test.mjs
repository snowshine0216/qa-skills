// Hand-check batches end to end (SPEC-hand-check "Clarified (2026-11-22): batches, not a cap"):
// a real handed-off run with two runnable checks (BCIN-152_01 given an account, then TC85654, in
// caseId order) and a hand batch size of 1, so `hand` dispatches batch 1 and hand-resume batch 2.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { OPEN, PROD, PROD_SLUG, createHandRun, profilesWithBatchSize, readJson, readText } from './handRun.mjs'

const OPEN_SLUG = slug(OPEN)
let t
let profilesDir
beforeEach(async () => {
  t = await createHandRun()
  profilesDir = profilesWithBatchSize(t.root, 1)
  t.editCase(OPEN, (k) => ({
    ...k, account: { user: { value: 'batch_user_2', source: 'constant:users.batch.username' }, password: { value: 'Batch-Pw-5521', source: 'constant:users.batch.password', secret: true } },
  }))
})
afterEach(() => t.cleanup())

const hand = (extra = {}) => t.hand({ profilesDir, ...extra })
const resume = (args = [], extra = {}) => t.resume(args, { profilesDir, ...extra })
const manifestAt = (name) => readJson(join(t.dir, 'hand', name))
const report = () => readText(join(t.dir, 'hand', 'HAND-REPORT.md'))

describe('hand: every runnable check, in batches of handCheck.maxCases', () => {
  it('dispatches batch 1 and writes a manifest per batch, the secrets of every check up front', async () => {
    const out = await hand()
    expect(out).toMatchObject({ exitCode: 0, state: 'awaiting-hand', selection: { selected: 2, blocked: 0, batches: 2 }, batch: { index: 1, of: 2 }, spawnManifest: t.manifestPath })
    expect(manifestAt('manifest.json')).toMatchObject({ batch: { index: 1, of: 2 } })
    expect(manifestAt('manifest.json').requests.map((r) => r.caseId)).toEqual([OPEN])
    expect(manifestAt('manifest-batch-2.json').requests.map((r) => r.caseId)).toEqual([PROD])
    expect(readdirSync(t.secretsDir).toSorted()).toEqual([`${OPEN_SLUG}.json`, `${PROD_SLUG}.json`].toSorted())
    expect(t.runJson().hand).toMatchObject({ batchSize: 1, batch: 1, manifest: 'hand/manifest.json', batches: [{ manifest: 'hand/manifest.json', caseIds: [OPEN] }, { manifest: 'hand/manifest-batch-2.json', caseIds: [PROD] }] })
    expect(JSON.stringify(t.runJson().hand)).not.toContain('cap')
  })
})

describe('hand-resume: batch after batch until every check is recorded', () => {
  it('records batch 1, prints batch 2 (state awaiting-hand, secrets kept), then finishes re-rendered with no deferral', async () => {
    await hand()
    t.writeOutputOf(OPEN)
    const second = await resume()
    expect(second).toMatchObject({ exitCode: 0, state: 'awaiting-hand', batch: { index: 2, of: 2 }, spawnManifest: join(t.dir, 'hand', 'manifest-batch-2.json'), resume: expect.stringContaining('hand-resume') })
    expect(existsSync(t.secretsDir)).toBe(true)
    expect(readJson(join(t.dir, 'hand', `${OPEN_SLUG}.json`))).toMatchObject({ kind: 'HandResult', verdict: 'PASS' })
    expect(t.handEvents()).toEqual([])
    t.writeOutput()
    expect(await resume()).toMatchObject({ exitCode: 0, state: 're-rendered' })
    expect(t.handEvents().map((e) => e.settles).toSorted()).toEqual([OPEN, PROD].toSorted())
    expect(t.runJson().hand.results.map((r) => [r.caseId, r.verdict])).toEqual([[OPEN, 'PASS'], [PROD, 'PASS']])
    expect(t.runJson().hand).not.toHaveProperty('recorded')
    expect(report()).not.toContain('Deferred')
    expect(existsSync(t.secretsDir)).toBe(false)
  })

  it('waits for a missing output of batch 2 naming its manifest (OUTPUTS_MISSING)', async () => {
    await hand()
    t.writeOutputOf(OPEN)
    await resume()
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 1, error: 'OUTPUTS_MISSING', missing: [PROD] })
    expect(out.message).toContain('hand/manifest-batch-2.json')
    expect(existsSync(t.secretsDir)).toBe(true)
  })

  it('hand refuses a second start while batch 2 waits, naming its manifest', async () => {
    await hand()
    t.writeOutputOf(OPEN)
    await resume()
    const out = await hand()
    expect(out).toMatchObject({ exitCode: 1, error: 'HAND_PENDING' })
    expect(out.message).toContain('manifest-batch-2.json')
  })

  it('refuses a batch-2 manifest whose sha differs from the one recorded at hand (INVALID_RUN_FILES)', async () => {
    await hand()
    t.writeOutputOf(OPEN)
    await resume()
    const path = join(t.dir, 'hand', 'manifest-batch-2.json')
    writeFileSync(path, readText(path).replace('Hand-check one case', 'Hand-check two cases'))
    t.writeOutput()
    const out = await resume()
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_RUN_FILES' })
    expect(out.errors.join(' ')).toContain('hand/manifest-batch-2.json')
    expect(existsSync(t.secretsDir)).toBe(false)
  })

  it('keeps the one automatic re-dispatch per batch: batch 2 gets its own retry manifest', async () => {
    await hand()
    t.writeOutputOf(OPEN)
    await resume()
    writeFileSync(join(t.dir, 'hand', `${PROD_SLUG}.json`), 'not json')
    const retry = await resume()
    expect(retry).toMatchObject({ exitCode: 0, state: 'awaiting-hand', retry: { caseIds: [PROD] }, spawnManifest: join(t.dir, 'hand', 'manifest-batch-2-retry.json') })
    expect(manifestAt('manifest-batch-2-retry.json').requests.map((r) => [r.caseId, r.retryOf])).toEqual([[PROD, `hand:${PROD_SLUG}`]])
    t.writeOutput()
    expect(await resume()).toMatchObject({ exitCode: 0, state: 're-rendered' })
    expect(readJson(join(t.dir, 'hand', `${PROD_SLUG}.json`))).toMatchObject({ verdict: 'PASS', retryOf: `hand:${PROD_SLUG}` })
    expect(readJson(join(t.dir, 'hand', `${OPEN_SLUG}.json`))).not.toHaveProperty('retryOf')
  })
})

// Coordinator follow-up (2026-11-22): --finalize closes only the current batch; nothing is deferred.
describe('hand-resume --finalize: closes only the current batch', () => {
  it('a missing output of batch 1 becomes INCONCLUSIVE (no output) after its one re-dispatch, then batch 2 is printed', async () => {
    await hand()
    expect(await resume(['--finalize'])).toMatchObject({ state: 'awaiting-hand', spawnManifest: join(t.dir, 'hand', 'manifest-retry.json') })
    const next = await resume(['--finalize'])
    expect(next).toMatchObject({ exitCode: 0, state: 'awaiting-hand', batch: { index: 2, of: 2 }, spawnManifest: join(t.dir, 'hand', 'manifest-batch-2.json') })
    expect(readJson(join(t.dir, 'hand', `${OPEN_SLUG}.json`))).toMatchObject({ verdict: 'INCONCLUSIVE (no output)' })
    expect(existsSync(t.secretsDir)).toBe(true)
    t.writeOutput()
    expect(await resume()).toMatchObject({ exitCode: 0, state: 're-rendered' })
    expect(t.handEvents().map((e) => [e.settles, e.value.verdict]).toSorted()).toEqual([[OPEN, 'INCONCLUSIVE (no output)'], [PROD, 'PASS']].toSorted())
    expect(report()).not.toContain('Deferred')
  })

  it('with every output of batch 1 present, --finalize still advances to batch 2: no check is deferred', async () => {
    await hand()
    t.writeOutputOf(OPEN)
    expect(await resume(['--finalize'])).toMatchObject({ exitCode: 0, state: 'awaiting-hand', batch: { index: 2, of: 2 } })
    expect(t.handEvents()).toEqual([])
  })
})
