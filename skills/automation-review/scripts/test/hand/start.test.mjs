// hand hardening (Checkpoint D): the secrets never outlive a failed `hand`.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { outcomesPath } from '../../lib/outcomes/events.mjs'
import { stageRecordsOf, traceFile } from '../../lib/runstate/measure.mjs'
import { OPEN, PLANTED, PROD, PROD_SLUG, createHandRun, readJson, readText } from './handRun.mjs'

let t
beforeEach(async () => { t = await createHandRun() })
afterEach(() => t.cleanup())

const crashAt = (state) => ({ afterStateSaved: (run) => { if (run.state === state) throw new Error(`crash at ${state}`) } })

describe('hand: secrets on failure', () => {
  it('removes the secrets when saving run.json at awaiting-hand fails', async () => {
    await expect(t.hand(crashAt('awaiting-hand'))).rejects.toThrow('crash at awaiting-hand')
    expect(existsSync(t.secretsDir)).toBe(false)
  })
})

describe('hand: never stuck at awaiting-hand with nothing dispatched', () => {
  it('an invalid outcomes.jsonl stops hand before any state change (exit 1 INVALID_OUTCOMES)', async () => {
    mkdirSync(dirname(outcomesPath(t.root)), { recursive: true })
    writeFileSync(outcomesPath(t.root), 'not json\n')
    expect(await t.hand()).toMatchObject({ exitCode: 1, error: 'INVALID_OUTCOMES', state: 'handed-off' })
    expect(t.runJson().state).toBe('handed-off')
    expect(existsSync(t.secretsDir)).toBe(false)
    expect(existsSync(t.manifestPath)).toBe(false)
  })

  const crashWithNothingToDispatch = async () => {
    t.editCase(PROD, (k) => ({ ...k, account: { ...k.account, user: { unresolved: 'need the spec user' } } }))
    await expect(t.hand(crashAt('awaiting-hand'))).rejects.toThrow()
    expect(t.runJson()).toMatchObject({ state: 'awaiting-hand', hand: { manifest: null } })
  }

  it('hand-resume finishes a crashed nothing-to-dispatch hand from run.hand.selection', async () => {
    await crashWithNothingToDispatch()
    expect(await t.resume()).toMatchObject({ exitCode: 0, state: 're-rendered' })
    expect(t.handEvents().map((e) => [e.settles, e.value.verdict]).toSorted()).toEqual([[OPEN, 'BLOCKED (unresolved account)'], [PROD, 'BLOCKED (unresolved account)']])
    expect(existsSync(join(t.dir, 'hand', 'HAND-REPORT.md'))).toBe(true)
  })

  it('hand also finishes it instead of answering HAND_PENDING', async () => {
    await crashWithNothingToDispatch()
    expect(await t.hand()).toMatchObject({ exitCode: 0, state: 're-rendered' })
  })
})

describe('hand: the script\'s REST setup (SPEC-hand-check F1 shape (b))', () => {
  const SETUP = [{ recipe: 'custom-app.create', args: { body: { export: 'disableNewDossier', module: 'tests/wdio/constants/customApp/info.js' } }, source: 'spec:tests/wdio/specs/a.spec.js@7989aecb:L26' }]

  it('writes hand/<slug>/setup.json for a packet with setup steps; the task runs hand-setup.sh', async () => {
    const packetFile = join(t.dir, 'handoff', 'qa-test', `${PROD_SLUG}.json`)
    writeFileSync(packetFile, JSON.stringify({ ...readJson(packetFile), setup: SETUP }))
    t.editCase(PROD, (k) => ({ ...k, openUrl: { unresolved: 'need object.guid' } }))
    expect(await t.hand()).toMatchObject({ exitCode: 0, state: 'awaiting-hand' })
    const file = readJson(join(t.dir, 'hand', PROD_SLUG, 'setup.json'))
    expect(file).toMatchObject({ kind: 'HandSetup', caseId: PROD, setup: SETUP, cleanup: [], specFiles: 'evidence/_spec/7989aecb' })
    expect(JSON.stringify(file)).not.toContain(PLANTED)
    const request = readJson(t.manifestPath).requests.find((r) => r.caseId === PROD)
    expect(request.setup).toBe(`hand/${PROD_SLUG}/setup.json`)
    expect(request.dispatch.args.task).toContain('hand-setup.sh')
  })

  // Security audit H1: the setup file sits in the agent's writable hand/ folder; its sha256 and the fields
  // hand-setup trusts are pinned in the 0600 secrets file when `hand` writes it.
  it('pins the setup file in the secrets file: the sha256 of its bytes and the trusted fields', async () => {
    const packetFile = join(t.dir, 'handoff', 'qa-test', `${PROD_SLUG}.json`)
    writeFileSync(packetFile, JSON.stringify({ ...readJson(packetFile), setup: SETUP }))
    t.editCase(PROD, (k) => ({ ...k, openUrl: { unresolved: 'need object.guid' } }))
    await t.hand()
    const text = readText(join(t.dir, 'hand', PROD_SLUG, 'setup.json'))
    const file = JSON.parse(text)
    expect(readJson(join(t.secretsDir, `${PROD_SLUG}.json`)).setupFile).toEqual({
      sha256: createHash('sha256').update(text).digest('hex'),
      baseUrl: file.baseUrl, proxy: file.proxy, specFiles: file.specFiles, testRepo: file.testRepo,
    })
  })

  // F1d: the account the script passes to its setup call reaches the secrets file and nowhere else.
  it('writes the setup account only into the 0600 secrets file; hand-resume scrubs and deletes it', async () => {
    const SETUP_USER = 'setup_user_91'
    const SETUP_PW = 'Setup-Pw-6612'
    const packetFile = join(t.dir, 'handoff', 'qa-test', `${PROD_SLUG}.json`)
    writeFileSync(packetFile, JSON.stringify({ ...readJson(packetFile), setup: SETUP }))
    t.editCase(PROD, (k) => ({
      ...k, openUrl: { unresolved: 'need object.guid' },
      setupAccount: { user: { value: SETUP_USER, source: 'constant:info.mstrUser.credentials.username' }, password: { value: SETUP_PW, source: 'constant:info.mstrUser.credentials.password', secret: true } },
    }))
    await t.hand()
    expect(readJson(join(t.secretsDir, `${PROD_SLUG}.json`)).setupAccount).toEqual({ user: SETUP_USER, password: SETUP_PW })
    const leaks = (files) => files.map(readText).filter((s) => s.includes(SETUP_USER) || s.includes(SETUP_PW))
    const publicFiles = () => [
      ...readdirSync(join(t.dir, 'hand'), { recursive: true }).filter((n) => /\.(json|md)$/.test(n) && !n.startsWith('secrets')).map((n) => join(t.dir, 'hand', n)),
      ...readdirSync(join(t.dir, 'handoff'), { recursive: true }).filter((n) => /\.(json|md)$/.test(n)).map((n) => join(t.dir, 'handoff', n)),
      join(t.dir, 'run.json'),
    ]
    expect(leaks(publicFiles())).toEqual([])
    t.writeOutput({ notes: `Setup ran with ${SETUP_PW}.` })
    expect(await t.resume()).toMatchObject({ exitCode: 0, state: 're-rendered' })
    expect(existsSync(t.secretsDir)).toBe(false)
    expect(leaks([...publicFiles(), outcomesPath(t.root), join(t.dir, 'review-summary.json')])).toEqual([])
  })
})

describe('hand: measurement', () => {
  it('the hand phase trace gets a fail record when hand throws', async () => {
    await expect(t.hand(crashAt('awaiting-hand'))).rejects.toThrow()
    const hand = stageRecordsOf(readText(traceFile(t.dir))).filter((r) => r.stage === 'hand')
    expect(hand.map((r) => r.lifecycle)).toEqual(['open', 'fail'])
    expect(hand[1].reason).toContain('crash at awaiting-hand')
  })
})
