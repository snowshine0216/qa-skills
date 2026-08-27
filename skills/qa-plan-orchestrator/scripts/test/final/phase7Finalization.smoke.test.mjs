// Batch-8: subprocess smoke test for the runPhase7 extraction
// (final/phase7Finalization.mjs + final/phase7PlanPromotion.mjs). The
// existing scripts/test/capability/parityMapPersist.test.mjs "runPhase7
// wiring" test already drives runPhase7 end to end via the real CLI
// entrypoint and stays green through this extraction (facade re-export);
// this file adds a second, independent path — direct (non-facade) import of
// selectPromotionSource from its physical home — since runPhase.test.mjs's
// existing coverage of it goes through the runPhase.mjs facade.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { selectPromotionSource } from '../../lib/final/phase7PlanPromotion.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(TEST_DIR, '..', '..', '..')

describe('selectPromotionSource (imported directly from its physical home)', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('throws when no draft artifact exists anywhere', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'phase7-promo-'))
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    await expect(selectPromotionSource(runDir, null)).rejects.toThrow('No draft artifact available for promotion.')
  })

  it('prefers task.latest_draft_path when it resolves to an existing file', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'phase7-promo-'))
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '# draft\n')
    const source = await selectPromotionSource(runDir, { latest_draft_path: 'drafts/qa_plan_phase6_r1.md' })
    expect(source).toBe(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'))
  })

  it('falls back to the newest-phase-first scan when task is null', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'phase7-promo-'))
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), '# 4b draft\n')
    const source = await selectPromotionSource(runDir, null)
    expect(source).toBe(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'))
  })
})

describe('runPhase7 CLI subprocess smoke test (via the runPhase.mjs dispatcher)', () => {
  it('exits non-zero and writes no qa_plan_final.md when the request-fulfillment artifact is missing', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'phase7-smoke-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '# draft\n')
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'PHASE7-SMOKE-1', run_key: 'smoke', overall_status: 'in_progress',
        current_phase: 'phase_6_quality_refactor', report_state: 'CONTEXT_ONLY',
      }))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_key: 'smoke' }))

      const result = spawnSync(
        process.execPath,
        ['scripts/lib/runPhase.mjs', 'phase7', 'PHASE7-SMOKE-1', runDir, '--dry-run'],
        { cwd: SKILL_ROOT, timeout: NODE_TIMEOUT_MS, encoding: 'utf8', env: { ...process.env, EVAL_FIXTURES_DIR: '1' } }
      )
      expect(result.status).not.toBe(0)
      expect(result.stderr).toContain('Missing request fulfillment artifact')
      expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
      expect(existsSync(join(runDir, 'halt_phase7.md'))).toBe(true)
      expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))).toMatchObject({
        current_phase: 'phase_7_finalization', overall_status: 'blocked',
      })
      expect(JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).blocking_issues).toHaveLength(1)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('persists terminal halt state when promotion refuses because no draft exists', () => {
    const featureId = 'PHASE7-SMOKE-2'
    const runDir = mkdtempSync(join(tmpdir(), 'phase7-smoke-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'context', `request_fulfillment_${featureId}.json`), JSON.stringify({ requirements: [] }))
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        feature_id: featureId, run_key: 'smoke', overall_status: 'in_progress',
        current_phase: 'phase_6_quality_refactor', report_state: 'CONTEXT_ONLY',
      }))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_key: 'smoke' }))

      const result = spawnSync(
        process.execPath,
        ['scripts/lib/runPhase.mjs', 'phase7', featureId, runDir, '--dry-run'],
        { cwd: SKILL_ROOT, timeout: NODE_TIMEOUT_MS, encoding: 'utf8', env: { ...process.env, EVAL_FIXTURES_DIR: '1' } },
      )
      expect(result.status).not.toBe(0)
      expect(result.stderr).toContain('No draft artifact available for promotion')
      expect(readFileSync(join(runDir, 'halt_phase7.md'), 'utf8')).toContain('No draft artifact available for promotion')
      expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))).toMatchObject({
        current_phase: 'phase_7_finalization', overall_status: 'blocked',
      })
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
