import { afterEach, expect, it } from 'vitest'
import { readFile, readdir, unlink } from 'node:fs/promises'
import { withNamedLockGate } from '../../lib/unit-commit/namedLockGate.mjs'
import { cleanup, dead, deferred, delay, expectEmpty, fixture, options } from './namedLockGateNative.fixtures.mjs'
import { childAt, killChild } from './namedLockGateCrashStages.fixtures.mjs'

const roots = []
afterEach(() => cleanup(roots))
// Two sequential bounded Node children: 2 * NODE_TIMEOUT_MS + the shared 5s headroom.
const CRASH_TEST_BUDGET_MS = 45000
it.each(['proof-write', 'proof-ready', 'published', 'detached', 'retired'])(
  'recovers in a fresh process after SIGKILL at %s', async (stage) => {
    const { dir, lock, gate } = await fixture(roots, stage === 'detached' ? dead : undefined)
    const crashing = childAt(stage, lock)
    let recovery
    try {
      await crashing.line('STAGE')
      // Keep the parent behind the checkpoint long enough to expose premature child exit.
      await delay(100)
      expect(crashing.child.exitCode).toBe(null)
      expect(crashing.child.signalCode).toBe(null)
      const names = await readdir(dir)
      if (stage === 'proof-write' || stage === 'proof-ready') {
        expect(names.some((name) => name.includes('.claim-'))).toBe(true)
        expect(names).not.toContain('commit.lock.reclaim')
      }
      if (stage === 'published') expect(JSON.parse(await readFile(gate, 'utf8')).protocol_version).toBe(1)
      if (stage === 'detached') expect(names.some((name) => name.includes('.detached-'))).toBe(true)
      if (stage === 'retired') expect(names).toEqual(['commit.lock.reclaim'])
      expect(await killChild(crashing)).toMatchObject({ signal: 'SIGKILL' })
      recovery = childAt('recover', lock)
      await recovery.line('COMPLETE')
      expect(await recovery.exit).toEqual({ code: 0, signal: null })
      expect(recovery.state.output.match(/ENTERED/g)).toHaveLength(1)
      await expectEmpty(dir)
    } finally { await killChild(crashing); if (recovery) await killChild(recovery) }
  }, CRASH_TEST_BUDGET_MS,
)

it('a killed mover cannot erase the active holder whose canonical gate it displaced', async () => {
  const { dir, lock, gate } = await fixture(roots, dead)
  const mover = childAt('displaced', lock)
  const entered = deferred(), release = deferred()
  let owner, contender
  try {
    await mover.line('OBSERVED')
    await unlink(gate)
    owner = withNamedLockGate(lock, async () => { entered.resolve(); await release.promise }, options)
    await entered.promise
    mover.child.stdin.write('CONTINUE')
    await mover.line('STAGE')
    await killChild(mover)
    let calls = 0
    contender = withNamedLockGate(lock, () => { calls += 1 }, options)
    await delay(25)
    expect(calls).toBe(0)
    release.resolve()
    await Promise.all([owner, contender])
    expect(calls).toBe(1)
    await expectEmpty(dir)
  } finally {
    release.resolve()
    await killChild(mover)
    await Promise.allSettled([owner, contender])
  }
}, CRASH_TEST_BUDGET_MS)
