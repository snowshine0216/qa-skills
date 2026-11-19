// scheduledEntry.mjs (pilot 2026-11-19, TCC): the LaunchAgent wrapper execs node on it; it runs
// scheduled.sh with the same arguments, inherits stdio and exits with its code. Subprocess smoke test.
import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUN = { cwd: SKILL_ROOT, encoding: 'utf8', timeout: 20_000 } // both exit at scheduled.sh's argument check

describe('scheduledEntry.mjs', () => {
  it('runs scheduled.sh with the arguments and passes its exit code and output through', () => {
    const r = spawnSync(process.execPath, ['scripts/scheduledEntry.mjs'], { ...RUN, timeout: 20_000 })
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('usage: scheduled.sh <profile> [--force]')
    const bad = spawnSync(process.execPath, ['scripts/scheduledEntry.mjs', 'no-such-profile'], { ...RUN, timeout: 20_000 })
    expect(bad.status).toBe(1)
    expect(bad.stderr).toContain('unknown profile no-such-profile')
  }, 45_000) // two bounded spawns of 20 s each
})
