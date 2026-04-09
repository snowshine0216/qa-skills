import { spawnSync } from 'node:child_process'
import { mkdtempSync, existsSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

describe('runPhase.mjs CLI smoke test', () => {
  it('exits non-zero and writes nothing when given an unsupported phase — not silent 0', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runphase-smoke-'))
    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phaseXXX', 'TEST-1', runDir],
      { cwd: SKILL_ROOT, timeout: 10_000, env: { ...process.env } }
    )
    // A stub that exits 0 silently fails here
    expect(result.status).not.toBe(0)
    // task.json must NOT be created — error fires before saveState
    expect(existsSync(join(runDir, 'task.json'))).toBe(false)
  })

  it('exits non-zero when phase and feature args are omitted — main guard fires', () => {
    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs'],
      { cwd: SKILL_ROOT, timeout: 5_000, env: { ...process.env } }
    )
    // A stub with no main guard never calls runPhaseCli → exits 0 → this fails
    expect(result.status).toBe(1)
  })
})
