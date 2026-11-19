// hand hardening (Checkpoint D): the secrets never outlive a failed `hand`.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { createHandRun } from './handRun.mjs'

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
