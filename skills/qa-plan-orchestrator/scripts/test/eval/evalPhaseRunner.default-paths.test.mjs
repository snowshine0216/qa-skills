import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const mocks = vi.hoisted(() => ({
  spawnSync: vi.fn(),
}))

vi.mock('node:child_process', () => ({
  spawnSync: mocks.spawnSync,
}))

import { runEvalPhase } from '../../lib/eval/evalPhaseRunner.mjs'

const tempDirs = []

function makeTempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

describe('runEvalPhase default execution paths', () => {
  beforeEach(() => {
    mocks.spawnSync.mockReset()
  })

  afterEach(() => {
    while (tempDirs.length > 0) {
      rmSync(tempDirs.pop(), { recursive: true, force: true })
    }
  })

  it('retries after a SPAWN_MANIFEST once the output file exists', async () => {
    const runDir = makeTempDir('eval-phase-default-run-')
    const manifestDir = makeTempDir('eval-phase-default-manifest-')
    const manifestPath = join(manifestDir, 'spawn-manifest.json')
    const outputFile = join(manifestDir, 'agent-output.json')
    writeFileSync(manifestPath, JSON.stringify({
      requests: [{ openclaw: { args: { output_file: outputFile } } }],
    }, null, 2), 'utf8')
    writeFileSync(outputFile, '{"ok":true}\n', 'utf8')

    mocks.spawnSync
      .mockReturnValueOnce({
        stdout: `SPAWN_MANIFEST: ${manifestPath}\n`,
        stderr: '',
        status: 0,
      })
      .mockReturnValueOnce({
        stdout: '',
        stderr: '',
        status: 0,
      })

    const result = await runEvalPhase({
      phaseId: 'phase6',
      featureId: 'BCFR-3801',
      runDir,
    })

    expect(mocks.spawnSync).toHaveBeenCalledTimes(2)
    expect(result.ok).toBe(true)
    expect(result.error).toBeNull()
    expect(result.durationMs).toBeGreaterThanOrEqual(0)
  })

  it('returns a structured failure when the spawn manifest does not contain an output file', async () => {
    const runDir = makeTempDir('eval-phase-default-run-')
    const manifestDir = makeTempDir('eval-phase-default-manifest-')
    const manifestPath = join(manifestDir, 'spawn-manifest.json')
    writeFileSync(manifestPath, JSON.stringify({
      requests: [{ openclaw: { args: {} } }],
    }, null, 2), 'utf8')

    mocks.spawnSync.mockReturnValueOnce({
      stdout: `SPAWN_MANIFEST: ${manifestPath}\n`,
      stderr: '',
      status: 0,
    })

    const result = await runEvalPhase({
      phaseId: 'phase6',
      featureId: 'BCFR-3801',
      runDir,
    })

    expect(mocks.spawnSync).toHaveBeenCalledTimes(1)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('Cannot read output_file from manifest')
  })
})
