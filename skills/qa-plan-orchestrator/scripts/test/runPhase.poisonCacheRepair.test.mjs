// Item 003 fix round 2, finding 1 (P1 — poison-cache wedge): every hard error thrown from
// spawnPhase4cAgents/spawnPhase4aShards over CACHED spawn results (PHASE_4C_AGENT_FAILED,
// PHASE_4C_INVALID_DISPOSITION, membership errors, HALT_PHASE4A_SHARD_COLLISION,
// HALT_PHASE4C_SURVIVOR_NOT_FOUND) previously bypassed the repair protocol entirely:
// isCachedOutputResume was true, so no attempt was consumed; the throw happened BEFORE
// runValidations, so archiveFailedRoundOutputs never ran and no round feedback was written.
// Every --resume re-read the same poison file and threw identically, forever.
//
// The fix: when one of these errors is thrown over cached results, the orchestrator archives
// the offending cached output file(s), increments the attempt counter (bounded by
// FQPO_PHASE_MAX_ATTEMPTS), and writes round feedback — so the NEXT resume re-dispatches.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

// Two near-identical scenarios -> one compress group (g0) at COMPRESS_GROUP_THRESHOLD 0.8.
const CANDIDATE_DRAFT = [
  '- Sorting', '    - Ascending',
  '        - <P1> sort ascending — currency',
  '            - Applies to: Library-Report/grid',
  '            - Iterates: metric-data-type-rows = currency',
  '            - open and sort',
  '        - <P1> sort ascending — date',
  '            - Applies to: Library-Report/grid',
  '            - Iterates: metric-data-type-rows = date',
  '            - open and sort',
  '',
].join('\n')

function setupPoisonFixture(featureId) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase4c-poison-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), CANDIDATE_DRAFT)
  writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), '# Coverage Ledger\n\n## Scenario Mapping Table\n- none\n')
  // The POISON: a cached qa-compress output that is not valid JSON. With compress_groups
  // persisted, isCachedOutputResume sees this file and reports "cached" forever.
  writeFileSync(join(runDir, 'compress_group_g0_r1.json'), 'this is not json')
  const task = {
    feature_id: featureId,
    current_phase: 'phase_4a_subcategory_draft',
    overall_status: 'in_progress',
    drafting_mode: 'exhaustive',
    compress_groups: [{ gid: 'g0', members: ['<P1> sort ascending — currency', '<P1> sort ascending — date'] }],
    phase4c_attempts: 0,
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ updated_at: new Date().toISOString() }, null, 2))
  return runDir
}

function runPhase4c(runDir, featureId) {
  return spawnSync(
    process.execPath,
    ['scripts/lib/runPhase.mjs', 'phase4c', featureId, runDir],
    { cwd: SKILL_ROOT, timeout: 20_000, env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_EXHAUSTIVE_DRAFT: '1' } }
  )
}

describe('poison-cache repair: a hard error over cached 4c results archives + increments + re-dispatches', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('first resume archives the poison file, consumes an attempt, and writes round feedback; second resume re-dispatches', () => {
    const featureId = 'TEST-4C-POISON-1'
    runDir = setupPoisonFixture(featureId)

    // First resume: throws the named error, but now REPAIRS instead of wedging.
    const first = runPhase4c(runDir, featureId)
    expect(first.status, `stdout:\n${first.stdout}\nstderr:\n${first.stderr}`).not.toBe(0)
    expect(String(first.stderr)).toContain('PHASE_4C_INVALID_DISPOSITION')

    // The poison file was archived (original gone, .rejected-* sibling present).
    expect(existsSync(join(runDir, 'compress_group_g0_r1.json'))).toBe(false)
    const archived = readdirSync(runDir).filter((n) => n.startsWith('compress_group_g0_r1.json.rejected-'))
    expect(archived.length).toBe(1)

    // An attempt was consumed (bounded by FQPO_PHASE_MAX_ATTEMPTS).
    const taskAfterFirst = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(taskAfterFirst.phase4c_attempts).toBe(1)

    // Round feedback was written so the re-dispatched agent sees the failure.
    const feedbackPath = join(runDir, 'context', 'phase4c_round_feedback.md')
    expect(existsSync(feedbackPath)).toBe(true)
    expect(readFileSync(feedbackPath, 'utf8')).toContain('PHASE_4C_INVALID_DISPOSITION')

    // Second resume: NOT an identical re-throw — the archived cache forces a re-dispatch
    // (SPAWN_MANIFEST under the orchestrator bridge, exit 0).
    const second = runPhase4c(runDir, featureId)
    expect(second.status, `stdout:\n${second.stdout}\nstderr:\n${second.stderr}`).toBe(0)
    expect(String(second.stdout)).toContain('SPAWN_MANIFEST:')
    expect(String(second.stderr)).not.toContain('PHASE_4C_INVALID_DISPOSITION')

    // Item 003 fix round 3 (finding 2): the re-dispatched compress-group prompt must carry the
    // round feedback — a blind retry risks exhausting the attempts ceiling on a structural
    // failure the agent was never told about. Mirrors the legacy prependRoundFeedback preamble.
    const redispatchedPrompt = readFileSync(join(runDir, 'compress_group_g0_r1.json.prompt.txt'), 'utf8')
    expect(redispatchedPrompt).toContain('PRIOR ROUND FEEDBACK — FIX THESE FIRST')
    expect(redispatchedPrompt).toContain('PHASE_4C_INVALID_DISPOSITION')
  }, 45000)

  it('the repair loop is bounded: attempts past the ceiling throw OrchestratorMaxAttemptsError, not the poison error forever', () => {
    const featureId = 'TEST-4C-POISON-2'
    runDir = setupPoisonFixture(featureId)
    // Pre-load the counter to the ceiling so the NEXT poison repair trips the bound.
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    task.phase4c_attempts = 5
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))

    const result = runPhase4c(runDir, featureId)
    expect(result.status).not.toBe(0)
    expect(String(result.stderr)).toContain('max attempts')
  })
})
