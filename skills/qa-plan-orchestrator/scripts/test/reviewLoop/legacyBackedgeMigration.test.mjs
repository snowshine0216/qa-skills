import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LegacyBackedgeMigrationError, migrateLegacyReviewBackedge, migrateLegacyReviewBackedgeFromRunDir } from '../../lib/reviewLoop/legacyBackedgeMigration.mjs'
import { resolveNextReviewRound } from '../../lib/reviewLoop/reviewRoundPaths.mjs'

const validationPass = (phase, attempt) => ({
  phase,
  attempt,
  verdict: 'pass',
  validators: [{ name: `${phase}_contract`, ok: true, failures: [] }],
})

describe('migrateLegacyReviewBackedge', () => {
  it('normalizes the exact paused Phase 5b → Phase 5a canary shape once without consuming Phase 5a', () => {
    const task = {
      current_phase: 'phase_5b_checkpoint_refactor',
      return_to_phase: 'phase5a',
      phase5a_round: 5,
      phase5b_round: 1,
      latest_draft_phase: 'phase5b',
    }
    const migrated = migrateLegacyReviewBackedge({
      task,
      evidence: { phase5aAccepted: true, phase5bCheckpoint: true, lineageValid: true },
    })

    expect(migrated.applied).toBe(true)
    expect(migrated.task.phase5a_round).toBe(5)
    expect(migrated.task.return_to_phase).toBe('phase5a')
    expect(migrated.task.review_transition).toEqual({
      action: 'revalidate_current', currentPhase: 'phase5a', nextPhase: 'phase5a', reasonCode: 'legacy_review_backedge_migrated',
    })
  })

  it('fails closed for near matches', () => {
    expect(migrateLegacyReviewBackedge({
      task: { current_phase: 'phase_5b_checkpoint_refactor', return_to_phase: 'phase5a', phase5a_round: 4 },
      evidence: { phase5aAccepted: true, phase5bCheckpoint: true, lineageValid: true },
    })).toEqual({ applied: false, reasonCode: 'legacy_shape_not_recognized' })
  })

  it('revalidates durable source artifacts and only writes normalized state plus a trace event', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'legacy-review-migration-'))
    const taskPath = join(runDir, 'task.json')
    const runPath = join(runDir, 'run.json')
    const contextDir = join(runDir, 'context')
    const draftsDir = join(runDir, 'drafts')
    mkdirSync(contextDir)
    mkdirSync(draftsDir)
    const task = {
      feature_id: 'TEST-1', current_phase: 'phase_5b_checkpoint_refactor', return_to_phase: 'phase5a',
      phase5a_round: 5, phase5b_round: 1, latest_draft_phase: 'phase5b', latest_draft_path: 'drafts/qa_plan_phase5b_r1.md',
    }
    writeFileSync(taskPath, JSON.stringify(task))
    writeFileSync(runPath, JSON.stringify({ run_key: 'legacy-test', blocking_issues: [], advisories: [], bypass_audit_log: [], validation_history: [validationPass('phase5a', 5), validationPass('phase5b', 1)] }))
    const draftPath = join(draftsDir, 'qa_plan_phase5a_r5.md')
    const deltaPath = join(contextDir, 'review_delta_TEST-1_phase5a_r5.md')
    writeFileSync(draftPath, '# accepted draft\n')
    writeFileSync(deltaPath, '## Verdict After Refactor\n- accept\n')
    writeFileSync(join(draftsDir, 'qa_plan_phase5b_r1.md'), '# checkpoint draft\n')
    writeFileSync(join(contextDir, 'checkpoint_audit_TEST-1_phase5b_r1.md'), '## Checkpoint Summary\nready\n')
    writeFileSync(join(contextDir, 'checkpoint_delta_TEST-1_phase5b_r1.md'), '## Final Disposition\n- return phase5a\n')
    const sourceBytes = readFileSync(draftPath, 'utf8') + readFileSync(deltaPath, 'utf8')

    try {
      const state = { taskPath, runPath, task, run: JSON.parse(readFileSync(runPath, 'utf8')) }
      const failedValidatorState = {
        ...state,
        run: {
          ...state.run,
          validation_history: [
            validationPass('phase5a', 5),
            { ...validationPass('phase5b', 1), validators: [{ name: 'phase5b_contract', ok: false, failures: ['failed'] }] },
          ],
        },
      }
      await expect(migrateLegacyReviewBackedgeFromRunDir({ featureId: 'TEST-1', runDir, state: failedValidatorState }))
        .rejects.toMatchObject({ reasonCode: 'validation_lineage_missing' })
      const result = await migrateLegacyReviewBackedgeFromRunDir({ featureId: 'TEST-1', runDir, state })
      expect(result.applied).toBe(true)
      expect(state.task).toBe(task)
      expect(result.state.task.phase5a_round).toBe(5)
      expect(result.state.task.review_transition.action).toBe('revalidate_current')
      expect(result.state.task.legacy_review_backedge_migration).toMatchObject({ schema_version: 1, receipt_path: 'context/legacy_review_backedge_migration_v1.json', status: 'normalized' })
      const receipt = JSON.parse(readFileSync(join(contextDir, 'legacy_review_backedge_migration_v1.json'), 'utf8'))
      expect(result.state.task.legacy_review_backedge_migration.receipt_sha256).toBe(createHash('sha256').update(readFileSync(join(contextDir, 'legacy_review_backedge_migration_v1.json'))).digest('hex'))
      expect(receipt.sources.map(({ role }) => role)).toEqual(['phase5a_draft', 'phase5a_delta', 'phase5b_draft', 'phase5b_audit', 'phase5b_delta'])
      expect(readFileSync(draftPath, 'utf8') + readFileSync(deltaPath, 'utf8')).toBe(sourceBytes)
      expect(readFileSync(join(runDir, 'trace.jsonl'), 'utf8')).toContain('legacy_review_backedge_migrated')
      const retryState = { taskPath, runPath, task: JSON.parse(readFileSync(taskPath, 'utf8')), run: JSON.parse(readFileSync(runPath, 'utf8')) }
      await migrateLegacyReviewBackedgeFromRunDir({ featureId: 'TEST-1', runDir, state: retryState })
      const traceEvents = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      expect(traceEvents.filter(row => row.name === 'legacy_review_backedge_migrated')).toHaveLength(1)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('raises a typed integrity halt when the exact legacy shape has missing artifacts', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'legacy-review-migration-missing-'))
    try {
      await expect(migrateLegacyReviewBackedgeFromRunDir({
        featureId: 'TEST-1', runDir,
        state: { taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'), task: { current_phase: 'phase_5b_checkpoint_refactor', return_to_phase: 'phase5a', phase5a_round: 5, phase5b_round: 1 }, run: {} },
      })).rejects.toBeInstanceOf(LegacyBackedgeMigrationError)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('pins the migration boundary replay to accepted Phase 5a round 5', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'legacy-review-round-'))
    try {
      expect(await resolveNextReviewRound({ phaseId: 'phase5a', runDir, task: {
        phase5a_round: 5, phase5a_disk_round: 5,
        review_transition: { action: 'revalidate_current', currentPhase: 'phase5a', nextPhase: 'phase5a' },
      } })).toBe(5)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it.each(['afterReceipt', 'afterTaskSave', 'afterTrace'])('recovers after %s without changing receipt or sources', async (hook) => {
    const runDir = mkdtempSync(join(tmpdir(), 'legacy-review-crash-'))
    const context = join(runDir, 'context'); const drafts = join(runDir, 'drafts')
    mkdirSync(context); mkdirSync(drafts)
    const taskPath = join(runDir, 'task.json'); const runPath = join(runDir, 'run.json')
    const task = { feature_id: 'TEST-1', run_key: 'k', current_phase: 'phase_5b_checkpoint_refactor', return_to_phase: 'phase5a', phase5a_round: 5, phase5b_round: 1 }
    const run = { run_key: 'k', blocking_issues: [], advisories: [], bypass_audit_log: [], validation_history: [validationPass('phase5a', 5), validationPass('phase5b', 1)] }
    writeFileSync(taskPath, JSON.stringify(task)); writeFileSync(runPath, JSON.stringify(run))
    writeFileSync(join(drafts, 'qa_plan_phase5a_r5.md'), 'r5')
    writeFileSync(join(context, 'review_delta_TEST-1_phase5a_r5.md'), '## Verdict After Refactor\n- accept')
    writeFileSync(join(drafts, 'qa_plan_phase5b_r1.md'), 'b1')
    writeFileSync(join(context, 'checkpoint_audit_TEST-1_phase5b_r1.md'), 'audit')
    writeFileSync(join(context, 'checkpoint_delta_TEST-1_phase5b_r1.md'), '## Final Disposition\n- return phase5a')
    const source = readFileSync(join(drafts, 'qa_plan_phase5a_r5.md'), 'utf8')
    const state = { taskPath, runPath, task, run }
    try {
      await expect(migrateLegacyReviewBackedgeFromRunDir({ featureId: 'TEST-1', runDir, state, hooks: { [hook]: () => { throw new Error('crash') } } })).rejects.toThrow('crash')
      const retry = { taskPath, runPath, task: JSON.parse(readFileSync(taskPath, 'utf8')), run: JSON.parse(readFileSync(runPath, 'utf8')) }
      await migrateLegacyReviewBackedgeFromRunDir({ featureId: 'TEST-1', runDir, state: retry })
      expect(readFileSync(join(drafts, 'qa_plan_phase5a_r5.md'), 'utf8')).toBe(source)
      expect(readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse).filter(x => x.name === 'legacy_review_backedge_migrated')).toHaveLength(1)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })
})
