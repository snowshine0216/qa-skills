// Mirrored leaf test for scripts/lib/spawn/maxAttemptsGuardrail.mjs.
// resolveMaxAttemptsCeiling and OrchestratorMaxAttemptsError already have
// solid coverage via the runPhase.mjs facade in scripts/test/runPhase.test.mjs
// — this file adds a thin confirming pass at the mirrored path plus the one
// export with no direct unit coverage anywhere: isCachedOutputResume, the
// I/O primitive that decides whether a --resume attempt is "free" (cached
// output already on disk) or consumes the guardrail's attempt budget.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  OrchestratorMaxAttemptsError,
  countDispatchedReviewRounds,
  resolveMaxAttemptsCeiling,
  isCachedOutputResume,
} from '../../lib/spawn/maxAttemptsGuardrail.mjs'

describe('resolveMaxAttemptsCeiling (confirming pass at the mirrored path)', () => {
  it('defaults to 5 when FQPO_PHASE_MAX_ATTEMPTS is unset', () => {
    expect(resolveMaxAttemptsCeiling({})).toBe(5)
  })
  it('0 disables the guard', () => {
    expect(resolveMaxAttemptsCeiling({ FQPO_PHASE_MAX_ATTEMPTS: '0' })).toBe(0)
  })
})

describe('OrchestratorMaxAttemptsError (confirming pass at the mirrored path)', () => {
  it('carries phaseId/ceiling/featureId and is a real Error', () => {
    const err = new OrchestratorMaxAttemptsError('phase6', 3, 'TEST-1')
    expect(err).toBeInstanceOf(Error)
    expect(err.phaseId).toBe('phase6')
    expect(err.ceiling).toBe(3)
    expect(err.featureId).toBe('TEST-1')
  })
})

async function withEnvOverride(overrides, fn) {
  const previous = {}
  for (const [k, v] of Object.entries(overrides)) {
    previous[k] = process.env[k]
    if (v === undefined) delete process.env[k]
    else process.env[k] = String(v)
  }
  try {
    await fn()
  } finally {
    for (const [k, v] of Object.entries(previous)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
}

describe('isCachedOutputResume', () => {
  let dir
  afterEach(() => {
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  // This used to also assert "always false under a non-orchestrator dispatch
  // mode". There is only one dispatch mode now (CLAUDE.md "Spawn Bridge"), so a
  // fully-written output file IS a cached resume regardless of environment.
  it('is true when every expected output file is already fully written', async () => {
    dir = mkdtempSync(join(tmpdir(), 'cached-resume-'))
    writeFileSync(join(dir, 'phase1_jira_output.md'), 'real content')
    await expect(isCachedOutputResume('phase1', 'FEAT-1', dir, { requested_source_families: ['jira'] })).resolves.toBe(true)
  })

  it('is false under the orchestrator bridge when the expected output file does not exist', async () => {
    dir = mkdtempSync(join(tmpdir(), 'cached-resume-'))
    await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
      await expect(isCachedOutputResume('phase1', 'FEAT-1', dir, { requested_source_families: ['jira'] })).resolves.toBe(false)
    })
  })

  it('is false under the orchestrator bridge when the expected output file exists but is empty', async () => {
    dir = mkdtempSync(join(tmpdir(), 'cached-resume-'))
    writeFileSync(join(dir, 'phase1_jira_output.md'), '   \n')
    await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
      await expect(isCachedOutputResume('phase1', 'FEAT-1', dir, { requested_source_families: ['jira'] })).resolves.toBe(false)
    })
  })

  it('is true under the orchestrator bridge when every expected output file exists with real content', async () => {
    dir = mkdtempSync(join(tmpdir(), 'cached-resume-'))
    writeFileSync(join(dir, 'phase1_jira_output.md'), 'dummy jira output')
    await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
      await expect(isCachedOutputResume('phase1', 'FEAT-1', dir, { requested_source_families: ['jira'] })).resolves.toBe(true)
    })
  })

  it('is false when a phase has NO resolvable output files at all (empty list -> nothing to be "cached")', async () => {
    dir = mkdtempSync(join(tmpdir(), 'cached-resume-'))
    await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
      // phase1 with no requested families and no supporting issues resolves to [] output files.
      await expect(isCachedOutputResume('phase1', 'FEAT-1', dir, { requested_source_families: [], supporting_issue_keys: [] })).resolves.toBe(false)
    })
  })

  it('does not consume a phase attempt while a refactor-only repair is pending', async () => {
    dir = mkdtempSync(join(tmpdir(), 'cached-repair-resume-'))
    mkdirSync(join(dir, 'eval'), { recursive: true })
    writeFileSync(join(dir, 'eval', 'phase5b_refactor_repairs_r2.json'), JSON.stringify({ status: 'pending' }))

    await expect(isCachedOutputResume('phase5b', 'FEAT-1', dir, { phase5b_round: 1 })).resolves.toBe(true)
  })

  it('does not consume another attempt when regenerating an undispatched manifest', async () => {
    dir = mkdtempSync(join(tmpdir(), 'undispatched-manifest-resume-'))
    const outputFile = join(dir, 'phase5b_review_output_r3.md')
    const receiptPath = `${outputFile}.dispatch-receipt.json`
    writeFileSync(join(dir, '.orch-phase5b-phase5b-manifest.json'), JSON.stringify({
      status: 'pending',
      requests: [{ openclaw: { args: { output_file: outputFile, dispatch_receipt_path: receiptPath } } }],
    }))

    await expect(isCachedOutputResume('phase5b', 'FEAT-1', dir, { phase5b_round: 2 }))
      .resolves.toBe(true)

    writeFileSync(receiptPath, '{}')
    await expect(isCachedOutputResume('phase5b', 'FEAT-1', dir, { phase5b_round: 2 }))
      .resolves.toBe(false)
  })
})

describe('countDispatchedReviewRounds', () => {
  it('counts reviewer receipts but excludes refactors and repairs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'review-attempt-count-'))
    try {
      for (const name of [
        'phase5b_review_output_r1.md.dispatch-receipt.json',
        'phase5b_review_output_r2.md.dispatch-receipt.json',
        'phase5b_refactor_output_r2.md.dispatch-receipt.json',
        'phase5b_refactor_output_r2_repair_a1.md.dispatch-receipt.json',
      ]) writeFileSync(join(dir, name), '{}')

      await expect(countDispatchedReviewRounds(dir, 'phase5b')).resolves.toBe(2)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
