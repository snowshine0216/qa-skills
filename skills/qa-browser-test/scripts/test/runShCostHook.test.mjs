import { describe, it, expect } from 'vitest'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = fileURLToPath(new URL('..', import.meta.url))

describe('run.sh cost tracker wiring (smoke)', () => {
  it('does not reference costTrackerHook invocations in run.sh (removed in strategy-test refactor)', async () => {
    // costTrackerHook was removed from run.sh as part of the strategy-test delegation refactor.
    // This test guards against accidental re-introduction.
    const raw = await readFile(join(SKILL_ROOT, 'run.sh'), 'utf8')
    expect(raw).not.toMatch(/costTrackerHook\.mjs/)
  })
})
