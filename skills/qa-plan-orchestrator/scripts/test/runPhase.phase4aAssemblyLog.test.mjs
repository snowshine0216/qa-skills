// Item 003 fix round 1, finding 4: end-to-end wiring test for spawnPhase4aShards' cross-shard
// title-collision disambiguation — the CLI must assemble successfully (not crash with
// REFINE_APPLY_AMBIGUOUS_TITLE downstream at phase4c) when two shards independently author the
// SAME scenario title, and must record the rename to a phase4a assembly log artifact.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

const LEDGER = '# Coverage Ledger\n\n## Core\nrows\n\n## Errors\nrows\n'

const SHARD_CORE = [
  '- Sorting',
  '    - Ascending',
  '        - <P1> duplicate scenario title',
  '            - Applies to: Library-Report/grid',
  '            - step in core',
  '                - rows reorder ascending',
  '',
].join('\n')

const SHARD_ERRORS = [
  '- Recovery',
  '    - Retry',
  '        - <P1> duplicate scenario title',
  '            - Applies to: Library-Report/grid',
  '            - step in errors',
  '                - the retry succeeds',
  '',
].join('\n')

function setupFixture(featureId) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase4a-assembly-log-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), LEDGER)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_shard_core_r1.md'), SHARD_CORE)
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_shard_errors_r1.md'), SHARD_ERRORS)
  const task = {
    feature_id: featureId,
    current_phase: 'phase_3_coverage_mapping',
    overall_status: 'in_progress',
    drafting_mode: 'exhaustive',
    phase4a_shards: ['core', 'errors'],
    phase4a_attempts: 0,
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ updated_at: new Date().toISOString() }, null, 2))
  return runDir
}

describe('spawnPhase4aShards assembles cross-shard-colliding titles without crashing, and logs the rename', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('assembles successfully, disambiguates the later shard\'s title, and writes the assembly log', () => {
    const featureId = 'TEST-4A-XSHARD-1'
    runDir = setupFixture(featureId)
    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phase4a', featureId, runDir],
      { cwd: SKILL_ROOT, timeout: 20_000, env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } }
    )
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)

    const assembled = readFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), 'utf8')
    expect(assembled).toContain('duplicate scenario title\n')
    expect(assembled).toContain('duplicate scenario title — errors')

    const logPath = join(runDir, 'context', `phase4a_assembly_log_${featureId}_r1.json`)
    expect(existsSync(logPath)).toBe(true)
    const log = JSON.parse(readFileSync(logPath, 'utf8'))
    expect(log.renames).toEqual([{ from: 'duplicate scenario title', to: 'duplicate scenario title — errors', shard: 'errors' }])

    expect(String(result.stderr)).toContain('renamed cross-shard duplicate title')
  })
})

// Item 003 fix round 1, finding 9 (adversarial 6): a shard whose estimated candidate volume
// (ledger rows x sum of per-axis spine values) exceeds SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD
// must warn loudly and record telemetry — never truncate.
describe('spawnPhase4aShards warns + records telemetry when a shard\'s estimated candidate volume exceeds the ceiling', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('warns naming the shard + estimate, and records it in the assembly log (no truncation — the shard still assembles)', () => {
    const featureId = 'TEST-4A-CEILING-1'
    runDir = mkdtempSync(join(tmpdir(), 'phase4a-ceiling-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })

    // 25 candidate-shaped rows in ONE ledger shard.
    const bigLedgerSection = ['## Big', ...Array.from({ length: 25 }, (_, i) => `- row ${i} | cell`)].join('\n')
    writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), `# Coverage Ledger\n\n${bigLedgerSection}\n`)
    // 10 values on one axis -> 25 rows * 10 = 250 candidates estimated, over the 200 threshold.
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ dimensions: [{ id: 'd1', values: Array.from({ length: 10 }, (_, i) => `v${i}`) }] }))
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_shard_big_r1.md'), [
      '- Sorting',
      '    - Ascending',
      '        - <P1> a scenario',
      '            - Applies to: Library-Report/grid',
      '            - do the step',
      '                - the observable outcome',
      '',
    ].join('\n'))
    const task = {
      feature_id: featureId,
      current_phase: 'phase_3_coverage_mapping',
      overall_status: 'in_progress',
      drafting_mode: 'exhaustive',
      phase4a_shards: ['big'],
      phase4a_attempts: 0,
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ updated_at: new Date().toISOString() }, null, 2))

    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phase4a', featureId, runDir],
      { cwd: SKILL_ROOT, timeout: 20_000, env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } }
    )

    expect(String(result.stderr)).toContain('[phase4a-shard-ceiling] shard "big" estimates ~250 candidate scenarios (threshold 200)')

    const logPath = join(runDir, 'context', `phase4a_assembly_log_${featureId}_r1.json`)
    expect(existsSync(logPath)).toBe(true)
    const log = JSON.parse(readFileSync(logPath, 'utf8'))
    expect(log.warnings).toEqual(['shard "big" estimates ~250 candidate scenarios (threshold 200)'])

    // No truncation: the shard's full content still made it into the assembled draft.
    const assembled = readFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), 'utf8')
    expect(assembled).toContain('a scenario')
  })
})

// Item 003 fix round 3, finding 2 (pr-review latent bug): repairPoisonedCacheOnError writes
// context/phase4a_round_feedback.md, but the exhaustive-4a shard prompts never included it —
// re-dispatched shard agents retried blind, risking attempts-ceiling exhaustion on structural
// failures. The shard dispatch must mirror the legacy prependRoundFeedback pattern.
describe('re-dispatched shard prompts carry the round feedback (finding 2, fix round 3)', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('prepends PRIOR ROUND FEEDBACK to every shard prompt when the feedback artifact exists', () => {
    const featureId = 'TEST-4A-FEEDBACK-1'
    runDir = mkdtempSync(join(tmpdir(), 'phase4a-feedback-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), '# Coverage Ledger\n\n## Core\nrows\n')
    writeFileSync(join(runDir, 'context', 'phase4a_round_feedback.md'),
      '# Round feedback — phase4a\n\n## Failures\n\n- HALT_PHASE4A_SHARD_COLLISION: two shards declare "### CS-1" with different content\n')
    // NO shard outputs on disk -> fresh dispatch -> SPAWN_MANIFEST + prompt sidecars.
    const task = {
      feature_id: featureId,
      current_phase: 'phase_3_coverage_mapping',
      overall_status: 'in_progress',
      drafting_mode: 'exhaustive',
      phase4a_shards: ['core'],
      phase4a_attempts: 0,
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ updated_at: new Date().toISOString() }, null, 2))

    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phase4a', featureId, runDir],
      { cwd: SKILL_ROOT, timeout: 20_000, env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } }
    )
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(String(result.stdout)).toContain('SPAWN_MANIFEST:')

    const shardPrompt = readFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_shard_core_r1.md.prompt.txt'), 'utf8')
    expect(shardPrompt).toContain('PRIOR ROUND FEEDBACK — FIX THESE FIRST')
    expect(shardPrompt).toContain('HALT_PHASE4A_SHARD_COLLISION')
  })
})

// Item 003 fix round 2, finding 6: the assembly-log write must be ATOMIC (temp-file + rename)
// so a crash mid-write can never leave a truncated/half-written JSON artifact behind.
describe('writePhase4aAssemblyLog writes atomically (source pin)', () => {
  it('uses writeJsonAtomic, not the plain writeJson', () => {
    const source = readFileSync(join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs'), 'utf8')
    const fnStart = source.indexOf('async function writePhase4aAssemblyLog')
    expect(fnStart).toBeGreaterThan(-1)
    const fnBlock = source.slice(fnStart, source.indexOf('\n}', fnStart) + 2)
    expect(fnBlock).toContain('writeJsonAtomic(')
    expect(fnBlock).not.toMatch(/[^A-Za-z]writeJson\(/)
  })
})
