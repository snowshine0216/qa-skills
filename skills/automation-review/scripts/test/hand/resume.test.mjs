// hand-resume hardening (Checkpoint D): secrets removed on every exit but the wait, a verified
// manifest (sha256 recorded at hand), paths rebuilt from the caseId, and the stored hand date.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readdirSync, utimesSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { outcomesPath } from '../../lib/outcomes/events.mjs'
import { PROD, PROD_SLUG, createHandRun, readJson, readText } from './handRun.mjs'

let t
beforeEach(async () => { t = await createHandRun() })
afterEach(() => t.cleanup())

const editManifest = (edit) => writeFileSync(t.manifestPath, JSON.stringify(edit(readJson(t.manifestPath)), null, 2))

describe('hand-resume: secrets on every exit path', () => {
  it('removes the secrets when the manifest is missing or not a HandManifest (INVALID_RUN_FILES)', async () => {
    await t.hand()
    writeFileSync(t.manifestPath, '{"kind":"Other"}')
    expect(await t.resume()).toMatchObject({ exitCode: 1, error: 'INVALID_RUN_FILES' })
    expect(existsSync(t.secretsDir)).toBe(false)
  })
})

describe('hand-resume: manifest tampering', () => {
  it('hand records the sha256 of hand/manifest.json in run.json', async () => {
    await t.hand()
    const sha = createHash('sha256').update(readText(t.manifestPath)).digest('hex')
    expect(t.runJson().hand.manifestSha256).toBe(sha)
  })

  it('refuses a manifest whose sha differs (exit 1 INVALID_RUN_FILES) and removes the secrets', async () => {
    await t.hand()
    editManifest((m) => ({ ...m, requests: m.requests.map((r) => ({ ...r, audit: { ...r.audit, allowedActions: ['anything'] } })) }))
    t.writeOutput()
    const out = await t.resume()
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_RUN_FILES' })
    expect(out.errors.join(' ')).toMatch(/sha256/)
    expect(existsSync(t.secretsDir)).toBe(false)
    expect(t.runJson().state).toBe('awaiting-hand')
    expect(t.handEvents()).toEqual([])
  })

  it('refuses a request whose caseId was not selected, even with a matching sha', async () => {
    await t.hand()
    editManifest((m) => ({ ...m, requests: m.requests.map((r) => ({ ...r, caseId: `${PROD}X` })) }))
    const run = t.runJson()
    writeFileSync(join(t.dir, 'run.json'), JSON.stringify({ ...run, hand: { ...run.hand, manifestSha256: createHash('sha256').update(readText(t.manifestPath)).digest('hex') } }))
    const out = await t.resume()
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_RUN_FILES' })
    expect(out.errors.join(' ')).toMatch(/not selected/)
    expect(existsSync(t.secretsDir)).toBe(false)
  })

  it('rebuilds output paths from the caseId, ignoring a request.output pointing elsewhere', async () => {
    await t.hand()
    editManifest((m) => ({ ...m, requests: m.requests.map((r) => ({ ...r, output: '../../escape.json', slug: '../../escape' })) }))
    const run = t.runJson()
    writeFileSync(join(t.dir, 'run.json'), JSON.stringify({ ...run, hand: { ...run.hand, manifestSha256: createHash('sha256').update(readText(t.manifestPath)).digest('hex') } }))
    t.writeOutput()
    expect(await t.resume()).toMatchObject({ exitCode: 0, state: 're-rendered' })
    expect(readJson(join(t.dir, 'hand', `${PROD_SLUG}.json`))).toMatchObject({ kind: 'HandResult', verdict: 'PASS' })
    expect(existsSync(join(t.dir, '..', '..', 'escape.json'))).toBe(false)
  })
})

describe('hand-resume: the stored hand date', () => {
  it('a --finalize after midnight dates the no-output verdict with run.hand.when, not today', async () => {
    await t.hand()
    expect((await t.resume(['--finalize'], { now: () => new Date('2026-11-20T18:00:00Z') })).state).toBe('awaiting-hand') // the one re-dispatch (F1)
    const out = await t.resume(['--finalize'], { now: () => new Date('2026-11-20T18:00:00Z') })
    expect(out.state).toBe('re-rendered')
    expect(t.handEvents().map((e) => e.value.when)).toEqual(['2026-11-19', '2026-11-19'])
  })
})

describe('hand-resume: a short password (under 4 characters)', () => {
  it('is scrubbed as a whole token from the kept output, the final record, HAND-REPORT, outcomes and run.json', async () => {
    t.editCase(PROD, (k) => ({ ...k, account: { ...k.account, password: { ...k.account.password, value: 'q7z' } } }))
    await t.hand()
    t.writeOutput({ notes: 'Logged in with q7z; Close is listed every time.', attempts: t.agentOutput().attempts.map((a) => ({ ...a, observation: 'typed q7z, menu fine' })) })
    expect(await t.resume()).toMatchObject({ exitCode: 0, state: 're-rendered' })
    const handFiles = readdirSync(join(t.dir, 'hand'), { recursive: true }).filter((n) => /\.(json|md)$/.test(n)).map((n) => join(t.dir, 'hand', n))
    const leaks = [...handFiles, outcomesPath(t.root), join(t.dir, 'run.json')].filter((f) => /(^|[^A-Za-z0-9])q7z([^A-Za-z0-9]|$)/.test(readText(f)))
    expect(leaks).toEqual([])
  })
})

describe('hand-resume: one automatic re-dispatch (SPEC-hand-check F1)', () => {
  const recordOf = () => readJson(join(t.dir, 'hand', `${PROD_SLUG}.json`))

  it('an invalid output is dispatched once more: retry manifest, secrets kept, the first files moved to dispatch-1/', async () => {
    await t.hand()
    t.writeOutput({}, { evidence: false })
    const out = await t.resume()
    expect(out).toMatchObject({ exitCode: 0, state: 'awaiting-hand', spawnManifest: join(t.dir, 'hand', 'manifest-retry.json'), retry: { caseIds: [PROD] } })
    expect(existsSync(t.secretsDir)).toBe(true)
    expect(existsSync(join(t.dir, 'hand', PROD_SLUG, 'dispatch-1', 'output.json'))).toBe(true)
    expect(existsSync(join(t.dir, 'hand', PROD_SLUG, 'dispatch-1', 'attempt-1.png'))).toBe(true)
    expect(existsSync(join(t.dir, 'hand', `${PROD_SLUG}.json`))).toBe(false)
    expect(t.runJson().hand.retry).toMatchObject({ manifest: 'hand/manifest-retry.json', caseIds: [PROD], first: [{ caseId: PROD, verdict: 'INCONCLUSIVE (invalid output: missing evidence)' }] })
    expect(readJson(join(t.dir, 'hand', 'manifest-retry.json')).requests.map((r) => [r.caseId, r.retryOf])).toEqual([[PROD, `hand:${PROD_SLUG}`]])
    expect(t.handEvents()).toEqual([])
  })

  // #1267: any other top-level file of the first dispatch would date the retry's startedAt(1) (attemptTimes.mjs).
  it('moves every top-level file of the first dispatch to dispatch-1/; setup.json, setup.log.json and folders stay', async () => {
    await t.hand()
    t.writeOutput({}, { evidence: false })
    const at = join(t.dir, 'hand', PROD_SLUG)
    for (const name of ['step-3.png', 'notes.txt', 'setup.json', 'setup.log.json']) writeFileSync(join(at, name), 'x')
    mkdirSync(join(at, 'extra'))
    expect(await t.resume()).toMatchObject({ exitCode: 0, state: 'awaiting-hand' })
    expect(readdirSync(at).toSorted()).toEqual(['dispatch-1', 'extra', 'setup.json', 'setup.log.json'])
    expect(readdirSync(join(at, 'dispatch-1')).toSorted()).toEqual(['attempt-1.png', 'attempt-2.png', 'attempt-3.png', 'notes.txt', 'output.json', 'step-3.png'])
  })

  it('the second result stands and carries retryOf', async () => {
    await t.hand()
    t.writeOutput({}, { evidence: false })
    await t.resume()
    t.writeOutput()
    expect(await t.resume()).toMatchObject({ exitCode: 0, state: 're-rendered' })
    expect(recordOf()).toMatchObject({ verdict: 'PASS', retryOf: `hand:${PROD_SLUG}`, firstVerdict: 'INCONCLUSIVE (invalid output: missing evidence)' })
    expect(t.handEvents().filter((e) => e.settles === PROD).map((e) => e.value.verdict)).toEqual(['PASS'])
    expect(existsSync(t.secretsDir)).toBe(false)
    expect(readText(join(t.dir, 'hand', 'HAND-REPORT.md'))).toContain('Second dispatch')
  })

  it('a second invalid output is final: no third dispatch', async () => {
    await t.hand()
    t.writeOutput({}, { evidence: false })
    await t.resume()
    t.writeOutput({}, { evidence: false })
    expect(await t.resume()).toMatchObject({ exitCode: 0, state: 're-rendered' })
    expect(recordOf().verdict).toBe('INCONCLUSIVE (invalid output: missing evidence)')
  })

  it('an environment reason is not retried', async () => {
    await t.hand()
    t.writeOutput({ verdict: 'INCONCLUSIVE (login rejected)', attempts: [{ n: 1, outcome: 'blocked', observation: 'login error shown', screenshot: join(t.dir, 'hand', PROD_SLUG, 'attempt-1.png') }], actionsPerformed: [] })
    expect(await t.resume()).toMatchObject({ exitCode: 0, state: 're-rendered' })
    expect(recordOf().verdict).toBe('INCONCLUSIVE (login rejected)')
  })

  it('refuses a retry manifest whose sha differs (INVALID_RUN_FILES), secrets removed', async () => {
    await t.hand()
    t.writeOutput({}, { evidence: false })
    await t.resume()
    const retryPath = join(t.dir, 'hand', 'manifest-retry.json')
    writeFileSync(retryPath, readText(retryPath).replace('Second dispatch', 'Tampered dispatch'))
    t.writeOutput()
    expect(await t.resume()).toMatchObject({ exitCode: 1, error: 'INVALID_RUN_FILES' })
    expect(existsSync(t.secretsDir)).toBe(false)
  })
})

// #1267 (owner decision A): the agent has no clock; hand-resume is the source of the attempt times.
describe('hand-resume: the CLI is the clock of a hand check', () => {
  const recordOf = () => readJson(join(t.dir, 'hand', `${PROD_SLUG}.json`))
  const folder = () => join(t.dir, 'hand', PROD_SLUG)
  const stamp = (name, iso) => utimesSync(join(folder(), name), new Date(iso), new Date(iso))
  const agentLogs = (times) => [1, 2, 3].forEach((n) => {
    writeFileSync(join(folder(), `attempt-${n}.json`), JSON.stringify({ n, ...times(n), outcome: 'expected', steps: [] }))
  })
  const stampAll = () => [1, 2, 3].forEach((n) => {
    stamp(`attempt-${n}.png`, `2026-11-24T06:3${n}:00Z`)
    stamp(`attempt-${n}.json`, `2026-11-24T06:3${n}:30Z`)
  })

  it.each([
    ['no times', () => ({})],
    ['guessed times', () => ({ startedAt: 'approximately 06:35', endedAt: 'rough placeholder' })],
  ])('step logs with %s are valid: no invalid output, no retry; the record and step logs carry the CLI times', async (_, times) => {
    await t.hand()
    t.writeOutput()
    agentLogs(times)
    stamp('REPRO.md', '2026-11-24T06:40:00Z')
    stampAll()
    expect(await t.resume()).toMatchObject({ exitCode: 0, state: 're-rendered' })
    expect(t.runJson().hand.retry).toBeUndefined()
    const record = recordOf()
    expect(record).toMatchObject({ verdict: 'PASS', status: 'checked', timesFrom: 'evidence-mtime' })
    expect(record.attempts.map((a) => [a.startedAt, a.endedAt])).toEqual([
      ['2026-11-24T06:31:00Z', '2026-11-24T06:31:30Z'],
      ['2026-11-24T06:31:30Z', '2026-11-24T06:32:30Z'],
      ['2026-11-24T06:32:30Z', '2026-11-24T06:33:30Z'],
    ])
    expect(readJson(join(folder(), 'attempt-2.json'))).toMatchObject({ n: 2, startedAt: '2026-11-24T06:31:30Z', endedAt: '2026-11-24T06:32:30Z', timesFrom: 'evidence-mtime' })
  })
})
