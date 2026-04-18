import { describe, it, expect } from 'vitest'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = fileURLToPath(new URL('..', import.meta.url))

describe('run.sh cost tracker wiring (smoke)', () => {
  it('references costTrackerHook start/end/aggregate invocations in run.sh', async () => {
    // Use --status which short-circuits the full pipeline but still exercises run.sh.
    // We only verify grep presence of `costTrackerHook.mjs` in run.sh; deeper behavior
    // is covered by costTrackerHook.test.mjs.
    const raw = await readFile(join(SKILL_ROOT, 'run.sh'), 'utf8')
    expect(raw).toMatch(/costTrackerHook\.mjs["']?\s+start/)
    expect(raw).toMatch(/costTrackerHook\.mjs["']?\s+end/)
    expect(raw).toMatch(/costTrackerHook\.mjs["']?\s+aggregate/)
  })
})
