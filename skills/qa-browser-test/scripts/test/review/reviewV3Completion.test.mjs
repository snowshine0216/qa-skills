// Unit tests for review/reviewV3Completion.mjs — the enforced-coverage-contract-v3
// short-circuit extracted from review/reviewStage.mjs's runReview.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isEnforcedV3Manifest, completeV3ReviewIfEnforced } from '../../lib/review/reviewV3Completion.mjs'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'

const dirs = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

function runDirWith(manifest) {
  const runDir = mkdtempSync(join(tmpdir(), 'reviewV3Completion-test-'))
  dirs.push(runDir)
  if (manifest !== undefined) {
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
  }
  return runDir
}

describe('isEnforcedV3Manifest', () => {
  it('is true for a manifest declaring coverage_contract_version 3', () => {
    expect(isEnforcedV3Manifest({ coverage_contract_version: 3 })).toBe(true)
  })

  it('is false for v1 (no manifest at all) and for v2', () => {
    expect(isEnforcedV3Manifest(null)).toBe(false)
    expect(isEnforcedV3Manifest(undefined)).toBe(false)
    expect(isEnforcedV3Manifest({ coverage_contract_version: 2 })).toBe(false)
  })

  it('is an exact match on 3, so an unknown future version does not inherit the skip', () => {
    // A `>= 3` test would silently give v4 v3's "never dispatch the reviewer"
    // behavior. Whoever adds v4 has to decide that on purpose.
    expect(isEnforcedV3Manifest({ coverage_contract_version: 4 })).toBe(false)
    expect(isEnforcedV3Manifest({ coverage_contract_version: 3.5 })).toBe(false)
  })

  it('is an exact match on the NUMBER 3, not its string spelling', () => {
    expect(isEnforcedV3Manifest({ coverage_contract_version: '3' })).toBe(false)
  })

  it('is false for a manifest that declares no version at all', () => {
    expect(isEnforcedV3Manifest({})).toBe(false)
  })
})

describe('completeV3ReviewIfEnforced', () => {
  const state = { task: { stages: { review: { status: 'pending' } } }, run: {} }

  it('returns null for a v1 run (no manifest file on disk) — the caller carries on', async () => {
    expect(await completeV3ReviewIfEnforced(state, { runDir: runDirWith(undefined) })).toBeNull()
  })

  it('returns null for a v2 run — the qualitative review loop still applies', async () => {
    const runDir = runDirWith({ coverage_contract_version: 2 })
    expect(await completeV3ReviewIfEnforced(state, { runDir })).toBeNull()
  })

  it('propagates a corrupt manifest file instead of silently reading it as v1', async () => {
    // readJson's fallback is ENOENT-only, deliberately: a run whose manifest is
    // on disk but unparseable is broken, and answering "no manifest" here would
    // route it into the v1 qualitative loop with no coverage contract at all.
    const runDir = mkdtempSync(join(tmpdir(), 'reviewV3Completion-test-'))
    dirs.push(runDir)
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), '{ not json')
    await expect(completeV3ReviewIfEnforced(state, { runDir })).rejects.toThrow(SyntaxError)
  })

  it('checks the rollout mode BEFORE the manifest integrity check, for a v3 run', async () => {
    // Order matters: a run whose v3 rollback is active must fail on the rollback,
    // not on whatever the integrity check says about a manifest it should not be
    // reading. The fixture manifest is deliberately integrity-INVALID (no
    // execution_units/checks/content_hash), so whichever guard runs first is the
    // one named in the error.
    const runDir = runDirWith({ coverage_contract_version: 3 })
    const prior = process.env.QA_EXECUTION_CONTRACT_MODE
    process.env.QA_EXECUTION_CONTRACT_MODE = 'off'
    try {
      await expect(completeV3ReviewIfEnforced(state, { runDir })).rejects.toThrow(/rollout mode/)
      const rows = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      expect(rows.find((row) => row.kind === 'gate')).toMatchObject({
        stage: 'review', gate: 'v3_rollout_mode', verdict: 'fail',
      })
    } finally {
      if (prior === undefined) delete process.env.QA_EXECUTION_CONTRACT_MODE
      else process.env.QA_EXECUTION_CONTRACT_MODE = prior
    }
  })

  it('records a complete deterministic integrity-review envelope with no expected LLM call', async () => {
    const manifest = freezeManifest({
      coverage_contract_version: 3,
      campaigns: [],
      execution_units: [],
      checks: [],
      expected_counts: { campaigns: 0, units: 0, checks: 0 },
    })
    const runDir = runDirWith(manifest)

    const result = await completeV3ReviewIfEnforced(state, { runDir })

    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.filter((event) => event.stage === 'review').map((event) => event.kind)).toEqual(['start', 'end'])
    expect(result.task.stages.review).toMatchObject({
      execution_mode: 'deterministic_integrity_review',
      expected_llm_calls: 0,
      execution_steps: [
        { name: 'rollout_mode_gate' },
        { name: 'frozen_manifest_integrity_gate' },
      ],
    })
    expect(result.task.stages.review.execution_mode_reason).toBeTruthy()
  })
})
