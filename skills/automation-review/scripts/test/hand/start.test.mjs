// hand hardening (Checkpoint D): the secrets never outlive a failed `hand`.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { outcomesPath } from '../../lib/outcomes/events.mjs'
import { stageRecordsOf, traceFile } from '../../lib/runstate/measure.mjs'
import { OPEN, PROD, createHandRun, readText } from './handRun.mjs'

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

describe('hand: measurement', () => {
  it('the hand phase trace gets a fail record when hand throws', async () => {
    await expect(t.hand(crashAt('awaiting-hand'))).rejects.toThrow()
    const hand = stageRecordsOf(readText(traceFile(t.dir))).filter((r) => r.stage === 'hand')
    expect(hand.map((r) => r.lifecycle)).toEqual(['open', 'fail'])
    expect(hand[1].reason).toContain('crash at awaiting-hand')
  })
})
