// hand-resume hardening (Checkpoint D): secrets removed on every exit but the wait, a verified
// manifest (sha256 recorded at hand), paths rebuilt from the caseId, and the stored hand date.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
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
