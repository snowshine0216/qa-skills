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
import { frozenRuntimeDigest } from '../lib/frozenEvidence/runtime.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

// Item 005 fix: shards are now row-ranges of the ledger's Scenario Units floor (never an
// arbitrary `## ` heading like "Core"/"Errors"). Two Scenario Units rows -> computeShardCount
// clamps to the 3-shard minimum, but chunkEvenly drops empty chunks, so exactly 2 non-empty
// row-range shards result — "Scenario Units (part 1 of 2)" / "(part 2 of 2)", slugs
// scenario-units-part-1-of-2 / scenario-units-part-2-of-2.
const LEDGER = [
  '# Coverage Ledger', '',
  '## Scenario Units', '',
  '| id | parent_capability | trigger | outcome | priority | source |',
  '| --- | --- | --- | --- | --- | --- |',
  '| S1 | Cap A | trigger A | outcome A | P1 | src |',
  '| S2 | Cap B | trigger B | outcome B | P1 | src |',
  '',
].join('\n')
const SHARD_1_SLUG = 'scenario-units-part-1-of-2'
const SHARD_2_SLUG = 'scenario-units-part-2-of-2'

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
  writeFileSync(join(runDir, 'drafts', `qa_plan_phase4a_shard_${SHARD_1_SLUG}_r1.md`), SHARD_CORE)
  writeFileSync(join(runDir, 'drafts', `qa_plan_phase4a_shard_${SHARD_2_SLUG}_r1.md`), SHARD_ERRORS)
  const task = {
    feature_id: featureId,
    current_phase: 'phase_3_coverage_mapping',
    overall_status: 'in_progress',
    drafting_mode: 'exhaustive',
    phase4a_shards: [SHARD_1_SLUG, SHARD_2_SLUG],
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
    expect(assembled).toContain(`duplicate scenario title — ${SHARD_2_SLUG}`)

    const logPath = join(runDir, 'context', `phase4a_assembly_log_${featureId}_r1.json`)
    expect(existsSync(logPath)).toBe(true)
    const log = JSON.parse(readFileSync(logPath, 'utf8'))
    expect(log.renames).toEqual([{ from: 'duplicate scenario title', to: `duplicate scenario title — ${SHARD_2_SLUG}`, shard: SHARD_2_SLUG }])

    expect(String(result.stderr)).toContain('renamed cross-shard duplicate title')
  })
})

// Item 003 fix round 1, finding 9 (adversarial 6), RECALIBRATED item 005: a shard whose
// estimated candidate volume (row baseline + this shard's proportional share of total axis
// values — see estimateShardCandidateCount) exceeds SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD must
// warn loudly and record telemetry — never truncate. A single-row Scenario Units floor is 100%
// of the run's rows, so its estimate is the WHOLE-floor ceiling: rowCount (countShardCandidateRows
// counts the shard's 2-line table header PLUS its 1 data row = 2) + every declared axis value.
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

    // ONE Scenario Units row -> ONE shard (the whole drafting floor).
    const scenarioUnitsSection = [
      '## Scenario Units', '',
      '| id | parent_capability | trigger | outcome | priority | source |',
      '| --- | --- | --- | --- | --- | --- |',
      '| S1 | Cap | trigger | outcome | P1 | src |',
    ].join('\n')
    writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), `# Coverage Ledger\n\n${scenarioUnitsSection}\n`)
    // 250 values on one axis -> 2 (rowCount, header + data row) + 250 (100% share, single shard) = 252, over the 200 threshold.
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ dimensions: [{ id: 'd1', values: Array.from({ length: 250 }, (_, i) => `v${i}`) }] }))
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_shard_scenario-units_r1.md'), [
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
      phase4a_shards: ['scenario-units'],
      phase4a_attempts: 0,
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ updated_at: new Date().toISOString() }, null, 2))

    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phase4a', featureId, runDir],
      { cwd: SKILL_ROOT, timeout: 20_000, env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } }
    )

    expect(String(result.stderr)).toContain('[phase4a-shard-ceiling] shard "scenario-units" estimates ~252 candidate scenarios (threshold 200)')

    const logPath = join(runDir, 'context', `phase4a_assembly_log_${featureId}_r1.json`)
    expect(existsSync(logPath)).toBe(true)
    const log = JSON.parse(readFileSync(logPath, 'utf8'))
    expect(log.warnings).toEqual(['shard "scenario-units" estimates ~252 candidate scenarios (threshold 200)'])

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
    const scenarioUnitsLedger = [
      '# Coverage Ledger', '',
      '## Scenario Units', '',
      '| id | parent_capability | trigger | outcome | priority | source |',
      '| --- | --- | --- | --- | --- | --- |',
      '| S1 | Cap | trigger | outcome | P1 | src |',
      '',
    ].join('\n')
    writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), scenarioUnitsLedger)
    writeFileSync(join(runDir, 'context', 'phase4a_round_feedback.md'),
      '# Round feedback — phase4a\n\n## Failures\n\n- HALT_PHASE4A_SHARD_COLLISION: two shards declare "### CS-1" with different content\n')
    // NO shard outputs on disk -> fresh dispatch -> SPAWN_MANIFEST + prompt sidecars.
    const task = {
      feature_id: featureId,
      current_phase: 'phase_3_coverage_mapping',
      overall_status: 'in_progress',
      drafting_mode: 'exhaustive',
      phase4a_shards: ['scenario-units'],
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

    const shardPrompt = readFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_shard_scenario-units_r1.md.prompt.txt'), 'utf8')
    expect(shardPrompt).toContain('PRIOR ROUND FEEDBACK — FIX THESE FIRST')
    expect(shardPrompt).toContain('HALT_PHASE4A_SHARD_COLLISION')
    expect(shardPrompt).not.toContain('Frozen evidence mode:')
  })

  it('injects the frozen supplemental restriction and gap protocol into every exhaustive shard prompt', () => {
    const featureId = 'TEST-4A-FROZEN-SHARDS'
    runDir = mkdtempSync(join(tmpdir(), 'phase4a-frozen-shards-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'context', `coverage_ledger_${featureId}.md`), LEDGER)
    writeFileSync(join(runDir, 'context', 'prepared-one.md'), '# one\n')
    writeFileSync(join(runDir, 'context', 'prepared-two.md'), '# two\n')
    writeFileSync(join(runDir, 'context', 'unlisted-live-result.md'), '# forbidden\n')
    const runtime = {
      manifestPath: '/locked/frozen-evidence-manifest.json', manifestDigest: 'a'.repeat(64), featureId,
      lane: 'cutoff_clean', trial: 1, asOf: '2026-08-01T00:00:00.000Z',
      families: { supplemental_research: { status: 'frozen', files: [
        { target_path: 'context/prepared-one.md' }, { target_path: 'context/prepared-two.md' },
      ] } },
    }
    const binding = {
      manifest_path: runtime.manifestPath, manifest_digest: runtime.manifestDigest,
      runtime_digest: frozenRuntimeDigest(runtime), lane: runtime.lane, trial: runtime.trial,
    }
    const task = {
      feature_id: featureId, current_phase: 'phase_3_coverage_mapping', overall_status: 'in_progress',
      drafting_mode: 'exhaustive', phase4a_shards: [SHARD_1_SLUG, SHARD_2_SLUG], phase4a_attempts: 0,
      frozen_evidence: binding,
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ frozen_evidence: binding }, null, 2))
    writeFileSync(join(runDir, 'context', 'frozen_evidence_runtime.json'), JSON.stringify(runtime))

    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phase4a', featureId, runDir],
      { cwd: SKILL_ROOT, timeout: 20_000, env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } }
    )
    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(String(result.stdout)).toContain('SPAWN_MANIFEST:')

    const promptPaths = [SHARD_1_SLUG, SHARD_2_SLUG]
      .map((slug) => join(runDir, 'drafts', `qa_plan_phase4a_shard_${slug}_r1.md.prompt.txt`))
    for (const promptPath of promptPaths) {
      const prompt = readFileSync(promptPath, 'utf8')
      expect(prompt).toContain('Frozen evidence mode: do not invoke any live research skill.')
      expect(prompt).toContain(join(runDir, 'context', 'prepared-one.md'))
      expect(prompt).toContain(join(runDir, 'context', 'prepared-two.md'))
      expect(prompt).not.toContain('unlisted-live-result.md')
      expect(prompt).toContain(`frozen_evidence_gap_phase4a.json`)
      expect(prompt).toContain('"code":"FROZEN_EVIDENCE_GAP"')
    }
  })
})

// Item 003 fix round 2, finding 6: the assembly-log write must be ATOMIC (temp-file + rename)
// so a crash mid-write can never leave a truncated/half-written JSON artifact behind.
// writePhase4aAssemblyLog moved from lib/runPhase.mjs to lib/spawn/spawnPhase4a.mjs
// (batch-8, spawn/CLI domain seam) — repointed here in the same commit per
// docs/2026-07-19-qa-plan-orchestrator-module-decomposition/fragile-guards.md.
describe('writePhase4aAssemblyLog writes atomically (source pin)', () => {
  it('uses writeJsonAtomic, not the plain writeJson', () => {
    const source = readFileSync(join(SKILL_ROOT, 'scripts', 'lib', 'spawn', 'spawnPhase4a.mjs'), 'utf8')
    const fnStart = source.indexOf('async function writePhase4aAssemblyLog')
    expect(fnStart).toBeGreaterThan(-1)
    const fnBlock = source.slice(fnStart, source.indexOf('\n}', fnStart) + 2)
    expect(fnBlock).toContain('writeJsonAtomic(')
    expect(fnBlock).not.toMatch(/[^A-Za-z]writeJson\(/)
  })
})
