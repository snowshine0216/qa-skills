// New coverage (batch-7, step 9: CLI translation) for
// lib/refine/classifyRefineCliError.mjs — the main-guard error classification
// previously inlined in refine.mjs's `if (isMainModule(...))` block, with no
// direct unit test (only indirect exercise via the subprocess suites —
// cliMatrix.refine.test.mjs's SPAWN_MANIFEST/exit-1 marker-order traces,
// unchanged and re-verified green after this extraction).
import { describe, it, expect } from 'vitest'
import { classifyRefineCliError } from '../../lib/refine/classifyRefineCliError.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'

describe('classifyRefineCliError', () => {
  it('an OrchestratorSpawnSignal classifies as a spawn relay, carrying the manifest path', () => {
    const signal = new OrchestratorSpawnSignal('/run/.orch-refine-manifest.json')
    expect(classifyRefineCliError(signal)).toEqual({ kind: 'spawn', manifestPath: '/run/.orch-refine-manifest.json' })
  })

  it('a plain Error with no .code classifies as a generic error, defaulting to exit 1', () => {
    const err = new Error('REFINE_DISPOSITIONS_INVALID: boom')
    expect(classifyRefineCliError(err)).toEqual({ kind: 'error', message: 'REFINE_DISPOSITIONS_INVALID: boom', exitCode: 1 })
  })

  it('an Error carrying a finite .code preserves it as the exit code (e.g. code 6, REFINE_SPINE_INVALID)', () => {
    const err = new Error('REFINE_SPINE_INVALID: boom')
    err.code = 6
    expect(classifyRefineCliError(err)).toEqual({ kind: 'error', message: 'REFINE_SPINE_INVALID: boom', exitCode: 6 })
  })

  it('a non-finite .code (NaN, string) falls back to exit 1, not NaN or the string', () => {
    const err = new Error('boom')
    err.code = 'ENOENT'
    expect(classifyRefineCliError(err).exitCode).toBe(1)
  })
})
